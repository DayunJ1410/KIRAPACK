/**
 * KIRAPACK - DragDropManager
 * Xử lý tương tác 3D trên mặt bàn (y = 0) khi ở APP_STATES.PACKING bằng THREE.Raycaster:
 * - Chuột trái (kéo): Di chuyển gói hàng / vật phẩm rời trong phạm vi deskBounds (tự khóa CameraController)
 * - Chuột phải (kéo): Xoay tự do 360° gói hàng để xem mặt trước / mặt sau
 * - Double-click: Lật mượt 180°
 * - Thả Sleeve / Toploader gần Photocard: Tự động kích hoạt hoạt ảnh trượt lồng trục Y
 * - Thả Sticker lên gói hàng: Dán bám lên đúng lớp bề mặt ngoài cùng
 *
 * HƯỚNG DẪN TINH CHỈNH NHANH:
 * Chỉnh các thông số đánh dấu `// [TUNABLE]` trong `DRAG_DROP_CONFIG` ngay bên dưới.
 */

import * as THREE from 'three';
import {
  APP_STATES,
  CARD_DIMENSIONS,
  EVENTS,
  ITEM_TYPES
} from '../core/Constants.js';
import eventBus from '../core/EventBus.js';
import MerchPackage, {
  PACKAGE_CONFIG,
  createSleeveGroup,
  createStickerMesh,
  createToploaderGroup,
  disposeObject3D
} from '../models/MerchPackage.js';

// =============================================================================
// BẢNG THÔNG SỐ CÓ THỂ TỰ TINH CHỈNH (TUNABLE CONFIG)
// =============================================================================
export const DRAG_DROP_CONFIG = Object.freeze({
  // [TUNABLE] Độ cao nhấc vật phẩm lên khỏi mặt bàn khi đang kéo chuột trái (phù hợp PACKAGE_SCALE = 0.45)
  DRAG_LIFT_Y: 0.03,
  // [TUNABLE] Tốc độ mượt vật phẩm bám theo con trỏ chuột (10 = trễ mềm, 25 = dính sát)
  DRAG_LERP_SPEED: 20,

  // [TUNABLE] Bán kính tự động hút lồng Sleeve / Toploader khi thả gần tâm Photocard (tỷ lệ theo PACKAGE_SCALE = 0.45)
  SNAP_DISTANCE: 0.28,
  // [TUNABLE] Tỷ lệ phóng nhẹ phản hồi khi kéo Sleeve / Toploader vào vùng hút (1.02 -> 1.08)
  SNAP_HOVER_SCALE: 1.04,

  // [TUNABLE] Lề an toàn cách mép bàn khi kéo-thả để vật phẩm kéo sát mép bàn tự nhiên
  DESK_BOUND_PADDING_X: 0.04,
  DESK_BOUND_PADDING_Z: 0.04,
  // [TUNABLE] Phạm vi mặt bàn dự phòng khi deskBounds từ GLB chưa tải xong
  FALLBACK_DESK_BOUNDS: Object.freeze({
    minX: -1.45,
    maxX: 1.45,
    minZ: -0.65,
    maxZ: 0.65
  }),

  // [TUNABLE] Độ cao đặt Sticker rời trên mặt bàn sau khi thu nhỏ tỷ lệ
  LOOSE_ITEM_REST_Y: 0.004,
  // [TUNABLE] Biên dự phòng khi thả Sticker ngay gần mép gói hàng
  STICKER_DROP_MARGIN: 0.025,

  // [TUNABLE] Biên độ lệch ngẫu nhiên (local, trước scale) khi dán Sticker chọn từ ngăn kéo
  DRAWER_STICKER_JITTER: 0.14,
  // [TUNABLE] Vị trí spawn Sleeve rời dự phòng khi không lồng được (đã có Toploader)
  DRAWER_FALLBACK_LOOSE_POS: Object.freeze({ x: 0.78, z: -0.05 }),
  // [TUNABLE] Vị trí mặc định khi tạo Photocard từ ngăn kéo lúc bàn đang trống
  DRAWER_DEFAULT_CARD_POS: Object.freeze({ x: 0, z: 0 })
});

const INTERACTION_MODES = Object.freeze({
  NONE: null,
  DRAG_PACKAGE: 'drag_package',
  DRAG_LOOSE: 'drag_loose',
  ROTATE_PACKAGE: 'rotate_package'
});

const DESK_PLANE_NORMAL = new THREE.Vector3(0, 1, 0);

export class DragDropManager {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.Camera} camera
   * @param {HTMLElement} domElement
   * @param {import('./CameraController.js').CameraController} cameraController
   */
  constructor(scene, camera, domElement, cameraController) {
    this.scene = scene;
    this.camera = camera;
    this.domElement = domElement;
    this.cameraController = cameraController;

    this.raycaster = new THREE.Raycaster();
    this.deskPlane = new THREE.Plane(DESK_PLANE_NORMAL, 0);
    this.pointerNDC = new THREE.Vector2();

    // Scratch vectors tái sử dụng để hạn chế GC
    this._hitPoint = new THREE.Vector3();
    this._dragOffset = new THREE.Vector3();
    this._normalMatrix = new THREE.Matrix3();
    this._localNormal = new THREE.Vector3();
    this._localPoint = new THREE.Vector3();
    this._scaleVec = new THREE.Vector3();

    this.currentState = APP_STATES.LOADING;
    this.deskBounds = null;
    this._defaultCardData = null;

    /** @type {MerchPackage|null} */
    this.activePackage = null;
    /** @type {THREE.Group[]} */
    this.looseItems = [];

    // Trạng thái thao tác chuột hiện tại
    this.mode = INTERACTION_MODES.NONE;
    this.draggedItem = null;
    this.lastPointer = { x: 0, y: 0 };
    this.cameraLockedByDrag = false;
    this.isNearPackage = false;

    this.unsubscribers = [
      eventBus.on(EVENTS.ASSETS_LOADED, (payload) => {
        if (payload?.deskBounds) {
          this.deskBounds = payload.deskBounds;
        }
      }),
      eventBus.on(EVENTS.STATE_CHANGED, (payload) => {
        this._handleStateChange(payload?.state);
      }),
      eventBus.on(EVENTS.DRAWER_ITEM_SELECTED, (payload) => {
        this.applyDrawerItem(payload);
      })
    ];

    this._onPointerDown = (event) => this._handlePointerDown(event);
    this._onPointerMove = (event) => this._handlePointerMove(event);
    this._onPointerUp = (event) => this._handlePointerUp(event);
    this._onDoubleClick = (event) => this._handleDoubleClick(event);

    if (this.domElement) {
      this.domElement.addEventListener('pointerdown', this._onPointerDown);
      this.domElement.addEventListener('pointermove', this._onPointerMove);
      this.domElement.addEventListener('pointerup', this._onPointerUp);
      this.domElement.addEventListener('pointercancel', this._onPointerUp);
      this.domElement.addEventListener('dblclick', this._onDoubleClick);
    }
    // Nghe thêm trên window để tránh kẹt khóa camera nếu thả chuột ngoài vùng canvas
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
  }

  /**
   * Bật/tắt quyền chuột phải & dọn trạng thái kéo khi chuyển giữa các APP_STATES.
   * @param {string} nextState
   */
  _handleStateChange(nextState) {
    if (!nextState) return;
    this.currentState = nextState;

    if (nextState === APP_STATES.PACKING) {
      // Giải phóng chuột phải của CameraController để dùng xoay 360° gói hàng
      this.cameraController?.setRightButtonCameraEnabled?.(false);
    } else {
      this._cancelActiveInteraction();
      this.cameraController?.setRightButtonCameraEnabled?.(true);
    }
  }

  /**
   * Lấy giới hạn X/Z mặt bàn thực tế từ deskBounds hoặc fallback an toàn.
   * @returns {{ minX: number, maxX: number, minZ: number, maxZ: number }}
   */
  _getDeskLimits() {
    if (this.deskBounds?.min && this.deskBounds?.max) {
      return {
        minX: this.deskBounds.min.x,
        maxX: this.deskBounds.max.x,
        minZ: this.deskBounds.min.z,
        maxZ: this.deskBounds.max.z
      };
    }
    return DRAG_DROP_CONFIG.FALLBACK_DESK_BOUNDS;
  }

  /**
   * Giới hạn tọa độ (x, z) nằm gọn trong mặt bàn.
   * @param {number} x
   * @param {number} z
   * @param {number} halfWidth
   * @param {number} halfDepth
   * @returns {{ x: number, z: number }}
   */
  _clampToDesk(x, z, halfWidth = 0.25, halfDepth = 0.35) {
    const limits = this._getDeskLimits();
    const padX = DRAG_DROP_CONFIG.DESK_BOUND_PADDING_X + halfWidth;
    const padZ = DRAG_DROP_CONFIG.DESK_BOUND_PADDING_Z + halfDepth;

    const minX = limits.minX + padX;
    const maxX = limits.maxX - padX;
    const minZ = limits.minZ + padZ;
    const maxZ = limits.maxZ - padZ;

    return {
      x: minX <= maxX ? THREE.MathUtils.clamp(x, minX, maxX) : (limits.minX + limits.maxX) * 0.5,
      z: minZ <= maxZ ? THREE.MathUtils.clamp(z, minZ, maxZ) : (limits.minZ + limits.maxZ) * 0.5
    };
  }

  /**
   * Khởi tạo gói Photocard chính trên mặt bàn.
   * @param {object} cardData
   * @param {{ x?: number, z?: number }} [position]
   * @returns {MerchPackage}
   */
  spawnPackage(cardData, position = { x: 0, z: 0 }) {
    if (this.activePackage) {
      this.activePackage.dispose();
      this.activePackage = null;
    }

    const scale = PACKAGE_CONFIG.PACKAGE_SCALE;
    const clamped = this._clampToDesk(
      position?.x ?? 0,
      position?.z ?? 0,
      CARD_DIMENSIONS.CARD_WIDTH * 0.5 * scale,
      CARD_DIMENSIONS.CARD_HEIGHT * 0.5 * scale
    );

    const pkg = new MerchPackage(cardData, { position: clamped });
    this.scene.add(pkg.group);
    this.activePackage = pkg;

    eventBus.emit(EVENTS.ITEM_SPAWNED, {
      itemType: ITEM_TYPES.PHOTOCARD,
      itemData: cardData,
      packageId: pkg.id
    });

    return pkg;
  }

  /**
   * Trả về gói hàng hiện tại đang đặt trên bàn.
   * @returns {MerchPackage|null}
   */
  getActivePackage() {
    return this.activePackage;
  }

  /**
   * Lưu dữ liệu Photocard mặc định để tự tạo card nền khi bàn đang trống mà chọn phụ kiện.
   * @param {object|null} cardData
   */
  setDefaultCardData(cardData) {
    this._defaultCardData = cardData || null;
  }

  /**
   * Áp dụng vật phẩm được chọn từ Ngăn kéo (DrawerView) lên bàn 3D.
   * @param {{ itemType?: string, itemData?: object }} payload
   * @returns {boolean}
   */
  applyDrawerItem(payload) {
    const itemData = payload?.itemData;
    const itemType = payload?.itemType ?? itemData?.type;
    if (this.currentState !== APP_STATES.PACKING || !itemData || !itemType) {
      return false;
    }

    this._cancelActiveInteraction();

    if (itemType === ITEM_TYPES.PHOTOCARD) {
      return this._swapPhotocard(itemData);
    }

    if (
      itemType === ITEM_TYPES.SLEEVE ||
      itemType === ITEM_TYPES.TOPLOADER ||
      itemType === ITEM_TYPES.STICKER
    ) {
      if (!this.activePackage && this._defaultCardData) {
        this.spawnPackage(this._defaultCardData, DRAG_DROP_CONFIG.DRAWER_DEFAULT_CARD_POS);
      }
      const pkg = this.activePackage;
      if (!pkg) return false;

      if (itemType === ITEM_TYPES.SLEEVE) {
        if (pkg.attachSleeve(itemData)) {
          return true;
        }
        // Đã có Toploader nên không lồng Sleeve ra ngoài được -> đặt Sleeve rời cạnh bàn
        this.clearLooseItemsByType(ITEM_TYPES.SLEEVE);
        return Boolean(
          this.spawnLooseItem(itemData, DRAG_DROP_CONFIG.DRAWER_FALLBACK_LOOSE_POS)
        );
      }

      if (itemType === ITEM_TYPES.TOPLOADER) {
        return pkg.attachToploader(itemData);
      }

      if (pkg.isInspecting) {
        pkg.resetFlat();
      }
      const jitter = DRAG_DROP_CONFIG.DRAWER_STICKER_JITTER;
      const localPoint = {
        x: (Math.random() * 2 - 1) * jitter,
        y: (Math.random() * 2 - 1) * jitter
      };
      pkg.addSticker(itemData, localPoint, pkg.isFlipped ? -1 : 1);
      return true;
    }

    console.warn('[DragDropManager] Loại vật phẩm từ ngăn kéo chưa hỗ trợ:', itemType);
    return false;
  }

  /**
   * Đổi mẫu Photocard hiện tại trên bàn và giữ lại Sleeve / Toploader đang lồng (bỏ Sticker cũ).
   * @param {object} cardData
   * @returns {boolean}
   */
  _swapPhotocard(cardData) {
    if (this.activePackage?.cardData?.id && this.activePackage.cardData.id === cardData.id) {
      return true;
    }

    const pos = this.activePackage
      ? { x: this.activePackage.group.position.x, z: this.activePackage.group.position.z }
      : DRAG_DROP_CONFIG.DRAWER_DEFAULT_CARD_POS;
    const prevSleeve = this.activePackage?.sleeveData ?? null;
    const prevToploader = this.activePackage?.toploaderData ?? null;

    const pkg = this.spawnPackage(cardData, pos);
    if (prevSleeve) {
      pkg.attachSleeve(prevSleeve);
    }
    if (prevToploader) {
      pkg.attachToploader(prevToploader);
    }
    return true;
  }

  /**
   * Tạo 1 vật phẩm rời trên bàn (Sleeve / Toploader / Sticker) để người chơi kéo-thả vào gói hàng.
   * @param {object} itemData
   * @param {{ x?: number, z?: number }} [position]
   * @returns {THREE.Group|null}
   */
  spawnLooseItem(itemData, position = { x: 0.72, z: 0.05 }) {
    if (!itemData?.type) return null;

    const wrapper = new THREE.Group();
    wrapper.name = `loose_${itemData.type}_${itemData.id || 'item'}`;

    const scale = PACKAGE_CONFIG.PACKAGE_SCALE;
    let visual = null;
    let halfWidth = 0.25 * scale;
    let halfDepth = 0.35 * scale;
    let restY = DRAG_DROP_CONFIG.LOOSE_ITEM_REST_Y;

    if (itemData.type === ITEM_TYPES.SLEEVE) {
      visual = createSleeveGroup(itemData);
      const dims = visual.userData.dimensions;
      halfWidth = dims.width * 0.5 * scale;
      halfDepth = dims.height * 0.5 * scale;
      restY = (dims.gap * 0.5 + dims.thickness) * scale + PACKAGE_CONFIG.DESK_REST_CLEARANCE;
    } else if (itemData.type === ITEM_TYPES.TOPLOADER) {
      visual = createToploaderGroup(itemData);
      const dims = visual.userData.dimensions;
      halfWidth = dims.width * 0.5 * scale;
      halfDepth = dims.height * 0.5 * scale;
      restY = (dims.gap * 0.5 + dims.thickness) * scale + PACKAGE_CONFIG.DESK_REST_CLEARANCE;
    } else if (itemData.type === ITEM_TYPES.STICKER) {
      visual = createStickerMesh(itemData, PACKAGE_CONFIG.RENDER_ORDER.TOPLOADER_STICKER);
      const size = visual.userData.size || PACKAGE_CONFIG.STICKER_DEFAULT_SIZE;
      halfWidth = size * 0.5 * scale;
      halfDepth = size * 0.5 * scale;
      restY = DRAG_DROP_CONFIG.LOOSE_ITEM_REST_Y;
    } else {
      console.warn('[DragDropManager] Loại vật phẩm rời chưa hỗ trợ:', itemData.type);
      return null;
    }

    // Đặt scale lên visual con để wrapper.scale vẫn dùng tự do cho hiệu ứng hover/snap
    visual.scale.setScalar(scale);
    // Đặt nằm phẳng trên mặt bàn (giống định hướng gói hàng)
    visual.rotation.x = -Math.PI / 2;
    wrapper.add(visual);

    const clamped = this._clampToDesk(position?.x ?? 0.72, position?.z ?? 0.05, halfWidth, halfDepth);
    wrapper.position.set(clamped.x, restY, clamped.z);

    wrapper.userData = {
      isLooseItem: true,
      itemType: itemData.type,
      itemData,
      halfWidth,
      halfDepth,
      restY,
      targetPos: new THREE.Vector3(clamped.x, restY, clamped.z),
      targetScale: 1
    };

    this.scene.add(wrapper);
    this.looseItems.push(wrapper);

    eventBus.emit(EVENTS.ITEM_SPAWNED, {
      itemType: itemData.type,
      itemData
    });

    return wrapper;
  }

  /**
   * Xóa và giải phóng 1 vật phẩm rời trên bàn.
   * @param {THREE.Group} wrapper
   */
  removeLooseItem(wrapper) {
    if (!wrapper) return;
    const idx = this.looseItems.indexOf(wrapper);
    if (idx !== -1) {
      this.looseItems.splice(idx, 1);
    }
    if (wrapper.parent) {
      wrapper.parent.remove(wrapper);
    }
    disposeObject3D(wrapper);
  }

  /**
   * Xóa toàn bộ vật phẩm rời theo loại (giúp khay spawn nhanh không chồng đống).
   * @param {string} itemType
   */
  clearLooseItemsByType(itemType) {
    for (let i = this.looseItems.length - 1; i >= 0; i--) {
      if (this.looseItems[i].userData?.itemType === itemType) {
        this.removeLooseItem(this.looseItems[i]);
      }
    }
  }

  /**
   * Quy đổi tọa độ con trỏ chuột sang NDC (-1 -> +1).
   * @param {PointerEvent|MouseEvent} event
   */
  _updatePointerNDC(event) {
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  /**
   * Tìm wrapper vật phẩm rời từ mesh con bị raycast trúng.
   * @param {THREE.Object3D} object
   * @returns {THREE.Group|null}
   */
  _findLooseItemRoot(object) {
    let curr = object;
    while (curr) {
      if (curr.userData?.isLooseItem) return curr;
      curr = curr.parent;
    }
    return null;
  }

  /**
   * Khóa / mở CameraController an toàn để không xoay cam nhầm khi kéo/xoay vật phẩm.
   * @param {boolean} locked
   */
  _setCameraLocked(locked) {
    if (this.cameraLockedByDrag === locked) return;
    this.cameraLockedByDrag = locked;
    this.cameraController?.setInteractionEnabled?.(!locked);
  }

  /**
   * Xử lý nhấn chuột trong trạng thái PACKING.
   * @param {PointerEvent} event
   */
  _handlePointerDown(event) {
    if (this.currentState !== APP_STATES.PACKING) return;
    if (!this.domElement) return;

    this._updatePointerNDC(event);
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    // CHUỘT PHẢI: Xoay 360° gói hàng để soi 2 mặt
    if (event.button === 2) {
      if (!this.activePackage) return;
      this.mode = INTERACTION_MODES.ROTATE_PACKAGE;
      this.lastPointer.x = event.clientX;
      this.lastPointer.y = event.clientY;
      this._setCameraLocked(true);
      return;
    }

    // CHUỘT TRÁI: Kéo-thả vật phẩm rời (ưu tiên trước) hoặc kéo gói hàng chính
    if (event.button !== 0) return;

    if (this.looseItems.length > 0) {
      const looseHits = this.raycaster.intersectObjects(this.looseItems, true);
      if (looseHits.length > 0) {
        const wrapper = this._findLooseItemRoot(looseHits[0].object);
        if (wrapper && this.raycaster.ray.intersectPlane(this.deskPlane, this._hitPoint)) {
          this.mode = INTERACTION_MODES.DRAG_LOOSE;
          this.draggedItem = wrapper;
          this._dragOffset.set(
            wrapper.position.x - this._hitPoint.x,
            0,
            wrapper.position.z - this._hitPoint.z
          );
          wrapper.userData.targetPos.y = wrapper.userData.restY + DRAG_DROP_CONFIG.DRAG_LIFT_Y;
          this._setCameraLocked(true);
          return;
        }
      }
    }

    if (this.activePackage) {
      const pkgHits = this.raycaster.intersectObject(this.activePackage.group, true);
      if (pkgHits.length > 0 && this.raycaster.ray.intersectPlane(this.deskPlane, this._hitPoint)) {
        this.mode = INTERACTION_MODES.DRAG_PACKAGE;
        this.draggedItem = this.activePackage;
        if (this.activePackage.isInspecting) {
          this.activePackage.resetFlat();
        }
        this._dragOffset.set(
          this.activePackage.group.position.x - this._hitPoint.x,
          0,
          this.activePackage.group.position.z - this._hitPoint.z
        );
        this.activePackage.setDragLift(DRAG_DROP_CONFIG.DRAG_LIFT_Y);
        this._setCameraLocked(true);
      }
    }
  }

  /**
   * Xử lý di chuột: kéo trên mặt bàn hoặc xoay 360°.
   * @param {PointerEvent} event
   */
  _handlePointerMove(event) {
    if (this.mode === INTERACTION_MODES.NONE) return;
    if (this.currentState !== APP_STATES.PACKING) {
      this._cancelActiveInteraction();
      return;
    }

    if (this.mode === INTERACTION_MODES.ROTATE_PACKAGE) {
      if (!this.activePackage) return;
      const dx = event.clientX - this.lastPointer.x;
      const dy = event.clientY - this.lastPointer.y;
      this.lastPointer.x = event.clientX;
      this.lastPointer.y = event.clientY;
      this.activePackage.rotateBy(dx, dy);
      return;
    }

    this._updatePointerNDC(event);
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.deskPlane, this._hitPoint)) return;

    const rawX = this._hitPoint.x + this._dragOffset.x;
    const rawZ = this._hitPoint.z + this._dragOffset.z;

    if (this.mode === INTERACTION_MODES.DRAG_PACKAGE && this.activePackage) {
      const { halfWidth, halfHeight } = this.activePackage.getWorldHalfExtents();
      const clamped = this._clampToDesk(rawX, rawZ, halfWidth, halfHeight);
      this.activePackage.group.position.x = clamped.x;
      this.activePackage.group.position.z = clamped.z;
      return;
    }

    if (this.mode === INTERACTION_MODES.DRAG_LOOSE && this.draggedItem) {
      const data = this.draggedItem.userData;
      const clamped = this._clampToDesk(rawX, rawZ, data.halfWidth, data.halfDepth);
      data.targetPos.set(clamped.x, data.restY + DRAG_DROP_CONFIG.DRAG_LIFT_Y, clamped.z);

      // Hiệu ứng phóng nhẹ khi đưa Sleeve/Toploader lại gần vùng lồng Photocard
      if (
        this.activePackage &&
        (data.itemType === ITEM_TYPES.SLEEVE || data.itemType === ITEM_TYPES.TOPLOADER)
      ) {
        const dist = this._getXZDistance(
          clamped.x,
          clamped.z,
          this.activePackage.group.position.x,
          this.activePackage.group.position.z
        );
        this.isNearPackage = dist < DRAG_DROP_CONFIG.SNAP_DISTANCE;
        data.targetScale = this.isNearPackage ? DRAG_DROP_CONFIG.SNAP_HOVER_SCALE : 1;
      }
    }
  }

  /**
   * Xử lý thả chuột: phát hiện lồng Sleeve/Toploader hoặc dán Sticker, sau đó mở khóa camera.
   * @param {PointerEvent} event
   */
  _handlePointerUp(event) {
    if (this.mode === INTERACTION_MODES.NONE) return;

    if (this.mode === INTERACTION_MODES.DRAG_PACKAGE && this.activePackage) {
      this.activePackage.setDragLift(0);
    } else if (this.mode === INTERACTION_MODES.DRAG_LOOSE && this.draggedItem) {
      this._resolveLooseDrop(this.draggedItem, event);
    }

    this.mode = INTERACTION_MODES.NONE;
    this.draggedItem = null;
    this.isNearPackage = false;
    this._setCameraLocked(false);
  }

  /**
   * Xử lý thả vật phẩm rời (Sleeve / Toploader / Sticker) lên gói hàng chính.
   * @param {THREE.Group} wrapper
   * @param {PointerEvent} event
   */
  _resolveLooseDrop(wrapper, event) {
    const data = wrapper.userData;
    data.targetScale = 1;

    if (!this.activePackage) {
      data.targetPos.y = data.restY;
      return;
    }

    const pkgPos = this.activePackage.group.position;
    const itemType = data.itemType;

    // 1. Lồng Sleeve hoặc Toploader khi thả đủ gần Photocard
    if (itemType === ITEM_TYPES.SLEEVE || itemType === ITEM_TYPES.TOPLOADER) {
      const dist = this._getXZDistance(
        data.targetPos.x,
        data.targetPos.z,
        pkgPos.x,
        pkgPos.z
      );

      if (dist < DRAG_DROP_CONFIG.SNAP_DISTANCE) {
        const attached =
          itemType === ITEM_TYPES.SLEEVE
            ? this.activePackage.attachSleeve(data.itemData)
            : this.activePackage.attachToploader(data.itemData);
        if (attached) {
          this.removeLooseItem(wrapper);
          return;
        }
      }
      data.targetPos.y = data.restY;
      return;
    }

    // 2. Dán Sticker lên bề mặt ngoài cùng của gói hàng
    if (itemType === ITEM_TYPES.STICKER) {
      if (event) {
        this._updatePointerNDC(event);
      }
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);

      // Ưu tiên raycast trực tiếp lên bề mặt 3D của gói hàng
      const hits = this.raycaster.intersectObject(this.activePackage.contentGroup, true);
      if (hits.length > 0) {
        const hit = hits[0];
        this._localPoint.copy(hit.point);
        this.activePackage.contentGroup.worldToLocal(this._localPoint);

        let faceSign = this.activePackage.isFlipped ? -1 : 1;
        if (hit.face) {
          this._normalMatrix.getNormalMatrix(hit.object.matrixWorld);
          this._localNormal.copy(hit.face.normal).applyMatrix3(this._normalMatrix).normalize();
          const contentInverse = this._normalMatrix.getNormalMatrix(
            this.activePackage.contentGroup.matrixWorld
          ).invert();
          this._localNormal.applyMatrix3(contentInverse).normalize();
          faceSign = this._localNormal.z >= 0 ? 1 : -1;
        }

        this.activePackage.addSticker(
          data.itemData,
          { x: this._localPoint.x, y: this._localPoint.y },
          faceSign
        );
        this.removeLooseItem(wrapper);
        return;
      }

      // Fallback: thả sticker ngay trên vùng XZ mặt phẳng card khi nằm phẳng (đã nhân scale)
      const surface = this.activePackage.getOutermostSurfaceInfo();
      const pkgScale = this.activePackage.getScale();
      const dx = Math.abs(data.targetPos.x - pkgPos.x);
      const dz = Math.abs(data.targetPos.z - pkgPos.z);
      const margin = DRAG_DROP_CONFIG.STICKER_DROP_MARGIN;

      if (
        dx <= surface.width * pkgScale * 0.5 + margin &&
        dz <= surface.height * pkgScale * 0.5 + margin
      ) {
        this._localPoint.set(data.targetPos.x, pkgPos.y, data.targetPos.z);
        this.activePackage.contentGroup.worldToLocal(this._localPoint);
        const faceSign = this.activePackage.isFlipped ? -1 : 1;
        this.activePackage.addSticker(
          data.itemData,
          { x: this._localPoint.x, y: this._localPoint.y },
          faceSign
        );
        this.removeLooseItem(wrapper);
        return;
      }

      data.targetPos.y = data.restY;
    }
  }

  /**
   * Double-click vào gói hàng để lật mượt 180°.
   * @param {MouseEvent} event
   */
  _handleDoubleClick(event) {
    if (this.currentState !== APP_STATES.PACKING || !this.activePackage) return;
    this._updatePointerNDC(event);
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObject(this.activePackage.group, true);
    if (hits.length > 0) {
      this.activePackage.flip();
    }
  }

  /**
   * Tính khoảng cách ngang XZ giữa 2 điểm trên mặt bàn.
   */
  _getXZDistance(x1, z1, x2, z2) {
    const dx = x1 - x2;
    const dz = z1 - z2;
    return Math.hypot(dx, dz);
  }

  /**
   * Hủy an toàn mọi trạng thái kéo/xoay đang diễn ra và mở khóa camera.
   */
  _cancelActiveInteraction() {
    if (this.mode === INTERACTION_MODES.DRAG_PACKAGE && this.activePackage) {
      this.activePackage.setDragLift(0);
    } else if (this.mode === INTERACTION_MODES.DRAG_LOOSE && this.draggedItem) {
      this.draggedItem.userData.targetPos.y = this.draggedItem.userData.restY;
      this.draggedItem.userData.targetScale = 1;
    }
    this.mode = INTERACTION_MODES.NONE;
    this.draggedItem = null;
    this.isNearPackage = false;
    this._setCameraLocked(false);
  }

  /**
   * Vòng lặp cập nhật mỗi frame: nội suy gói hàng và vật phẩm rời.
   * @param {number} delta Số giây giữa 2 frame
   */
  update(delta) {
    const dt = Math.min(Math.max(delta, 0), 0.1);

    if (this.activePackage) {
      this.activePackage.update(dt);
    }

    const lerpAlpha = 1 - Math.exp(-DRAG_DROP_CONFIG.DRAG_LERP_SPEED * dt);
    for (const wrapper of this.looseItems) {
      const data = wrapper.userData;
      wrapper.position.lerp(data.targetPos, lerpAlpha);
      const s = data.targetScale ?? 1;
      this._scaleVec.set(s, s, s);
      wrapper.scale.lerp(this._scaleVec, lerpAlpha);
    }
  }

  /**
   * Dọn sạch listener, EventBus, mesh/material/texture và khôi phục trạng thái camera.
   */
  dispose() {
    this._cancelActiveInteraction();
    this.cameraController?.setRightButtonCameraEnabled?.(true);

    if (this.domElement) {
      this.domElement.removeEventListener('pointerdown', this._onPointerDown);
      this.domElement.removeEventListener('pointermove', this._onPointerMove);
      this.domElement.removeEventListener('pointerup', this._onPointerUp);
      this.domElement.removeEventListener('pointercancel', this._onPointerUp);
      this.domElement.removeEventListener('dblclick', this._onDoubleClick);
    }
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);

    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.unsubscribers = [];

    if (this.activePackage) {
      this.activePackage.dispose();
      this.activePackage = null;
    }

    for (let i = this.looseItems.length - 1; i >= 0; i--) {
      this.removeLooseItem(this.looseItems[i]);
    }
    this.looseItems = [];
  }
}

export default DragDropManager;
