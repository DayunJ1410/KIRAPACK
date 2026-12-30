/**
 * KIRAPACK - MerchPackage (3D Procedural Model)
 * Quản lý đồng bộ Photocard 2 mặt, Sleeve (clear/holo/tint), Toploader (clear/holo/tint),
 * và Sticker bám bề mặt trong cùng một THREE.Group.
 *
 * HƯỚNG DẪN TINH CHỈNH NHANH:
 * Tìm các mục đánh dấu `// [TUNABLE]` trong `PACKAGE_CONFIG` ngay bên dưới để chỉnh:
 * - Kích thước viền / độ dày lớp / offset chống z-fighting
 * - Độ trong suốt, độ bóng, hiệu ứng cầu vồng iridescence của Sleeve & Toploader
 * - Tốc độ & độ cao nâng khi lồng túi, lật 180°, xoay 360° và đặt phẳng
 */

import * as THREE from 'three';
import {
  CARD_DIMENSIONS,
  EVENTS,
  ITEM_TYPES,
  MATERIAL_TYPES
} from '../core/Constants.js';
import eventBus from '../core/EventBus.js';

// =============================================================================
// BẢNG THÔNG SỐ CÓ THỂ TỰ TINH CHỈNH (TUNABLE CONFIG)
// =============================================================================
export const PACKAGE_CONFIG = Object.freeze({
  // --- 0. HỆ SỐ TỶ LỆ TỔNG THỂ ---
  // [TUNABLE] Hệ số thu phóng đồng bộ toàn bộ gói hàng (Photocard, Sleeve, Toploader, Sticker)
  // Với tỷ lệ gốc 0.55 x 0.85: 0.45 -> ~0.248 x 0.383 (chiếm ~25%–30% chiều sâu bàn desk.glb, giữ nguyên 55:85)
  PACKAGE_SCALE: 0.45,

  // --- 1. KÍCH THƯỚC & KHOẢNG CÁCH LỚP (chống z-fighting) ---
  // [TUNABLE] Kích thước mặc định Sleeve khi item trong catalog thiếu dimensions
  SLEEVE_DEFAULT_WIDTH: 0.58,
  SLEEVE_DEFAULT_HEIGHT: 0.88,
  SLEEVE_DEFAULT_THICKNESS: 0.002,
  // [TUNABLE] Độ rộng đường ép mép 3 cạnh (trái, phải, đáy) của Sleeve (0.002 -> 0.008)
  SLEEVE_SEAM_WIDTH: 0.004,

  // [TUNABLE] Kích thước mặc định Toploader khi item trong catalog thiếu dimensions
  TOPLOADER_DEFAULT_WIDTH: 0.62,
  TOPLOADER_DEFAULT_HEIGHT: 0.92,
  TOPLOADER_DEFAULT_THICKNESS: 0.005,
  // [TUNABLE] Độ rộng 3 cạnh nhựa cứng trái/phải/đáy của Toploader (0.015 -> 0.035)
  TOPLOADER_BORDER_WIDTH: 0.024,

  // [TUNABLE] Khoảng nhô của Sticker ra khỏi bề mặt ngoài cùng để không bị z-fighting (0.001 -> 0.004)
  STICKER_SURFACE_OFFSET: 0.0015,
  // [TUNABLE] Kích thước cạnh mặc định của Sticker trên card (0.08 -> 0.22)
  STICKER_DEFAULT_SIZE: 0.14,

  // [TUNABLE] Khe hở nhỏ giữa mặt dưới gói hàng và mặt bàn y = 0 để nằm êm sát bàn, không xuyên bàn (0.001 -> 0.003)
  DESK_REST_CLEARANCE: 0.0015,

  // --- 2. THÔNG SỐ VẬT LIỆU PHOTOCARD ---
  // [TUNABLE] Màu cạnh viền giấy của photocard (nên để trắng kem sạch)
  CARD_EDGE_COLOR: 0xf8f5fa,
  // [TUNABLE] Độ nhám cạnh viền giấy (0.0 = bóng, 1.0 = nhám lì)
  CARD_EDGE_ROUGHNESS: 0.65,
  // [TUNABLE] Độ nhám mặt trước / mặt sau photocard (0.2 -> 0.5 cho cảm giác giấy cán mờ/bóng nhẹ)
  CARD_FRONT_ROUGHNESS: 0.35,
  CARD_BACK_ROUGHNESS: 0.42,
  // [TUNABLE] Độ lọc sắc nét khi nhìn nghiêng (anisotropy: 1 -> 8)
  TEXTURE_ANISOTROPY: 4,

  // --- 3. THÔNG SỐ VẬT LIỆU SLEEVE (MeshPhysicalMaterial - KHÔNG dùng transmission) ---
  SLEEVE_MATERIALS: Object.freeze({
    [MATERIAL_TYPES.CLEAR]: Object.freeze({
      color: 0xffffff,
      // [TUNABLE] Độ mờ trong suốt của Sleeve clear (0.12 = rất trong -> 0.35 = đục hơn)
      opacity: 0.22,
      roughness: 0.08,
      metalness: 0.0,
      reflectivity: 0.85,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06
    }),
    [MATERIAL_TYPES.HOLO]: Object.freeze({
      color: 0xffffff,
      // [TUNABLE] Độ mờ Sleeve holo (0.18 -> 0.40). Tăng nếu muốn ánh cầu vồng rõ hơn
      opacity: 0.28,
      roughness: 0.06,
      // [TUNABLE] Độ ánh kim nhẹ để phản sắc cầu vồng (0.05 -> 0.25)
      metalness: 0.12,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      // [TUNABLE] Cường độ cầu vồng iridescence (0.0 -> 1.0)
      iridescence: 1.0,
      // [TUNABLE] Chiết suất màng cầu vồng (1.2 -> 1.6)
      iridescenceIOR: 1.35,
      // [TUNABLE] Dải bước sóng tạo màu holo (nm). Thu hẹp để lệch pastel, mở rộng để đa sắc hơn
      iridescenceThicknessRange: Object.freeze([120, 520])
    }),
    [MATERIAL_TYPES.TINT]: Object.freeze({
      // Màu tint sẽ lấy trực tiếp từ `sleeveData.color` trong itemsCatalog.json
      color: 0xffd1e1,
      // [TUNABLE] Độ đậm màu pastel của Sleeve tint (0.18 -> 0.45)
      opacity: 0.30,
      roughness: 0.10,
      metalness: 0.0,
      reflectivity: 0.85,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08
    })
  }),

  // --- 4. THÔNG SỐ VẬT LIỆU TOPLOADER (nhựa cứng trong, KHÔNG dùng transmission) ---
  TOPLOADER_MATERIALS: Object.freeze({
    [MATERIAL_TYPES.CLEAR]: Object.freeze({
      color: 0xf4f9ff,
      // [TUNABLE] Độ mờ mặt phẳng nhựa cứng clear (0.18 -> 0.38)
      opacity: 0.26,
      roughness: 0.05,
      metalness: 0.02,
      reflectivity: 0.95,
      ior: 1.5,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03
    }),
    [MATERIAL_TYPES.HOLO]: Object.freeze({
      color: 0xffffff,
      // [TUNABLE] Độ mờ Toploader holo (0.22 -> 0.45)
      opacity: 0.32,
      roughness: 0.05,
      metalness: 0.15,
      reflectivity: 1.0,
      ior: 1.5,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      // [TUNABLE] Hiệu ứng lăng kính cầu vồng trên Toploader holo
      iridescence: 1.0,
      iridescenceIOR: 1.4,
      iridescenceThicknessRange: Object.freeze([150, 600])
    }),
    [MATERIAL_TYPES.TINT]: Object.freeze({
      // Màu tint sẽ lấy trực tiếp từ `toploaderData.color` trong itemsCatalog.json
      color: 0xc8e4ff,
      // [TUNABLE] Độ đậm màu Toploader tint (0.22 -> 0.48)
      opacity: 0.34,
      roughness: 0.07,
      metalness: 0.02,
      reflectivity: 0.92,
      ior: 1.5,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05
    })
  }),
  // [TUNABLE] Cộng thêm opacity cho 3 viền nhựa cứng (trái, phải, đáy) của Toploader để thấy rõ độ dày khung
  TOPLOADER_BORDER_OPACITY_BOOST: 0.20,
  // [TUNABLE] Giới hạn opacity tối đa cho viền Toploader (tránh đặc hoàn toàn như gạch)
  TOPLOADER_BORDER_MAX_OPACITY: 0.72,

  // --- 5. THÔNG SỐ HOẠT ẢNH & TƯƠNG TÁC ---
  // [TUNABLE] Vị trí local Y bắt đầu trượt lồng Sleeve/Toploader (-1.2 -> -0.75). Âm = trượt từ đáy vào
  SLIDE_START_Y: -0.95,
  // [TUNABLE] Thời gian hoạt ảnh trượt lồng túi (giây). Nhỏ = nhanh, lớn = êm chậm (0.3 -> 0.8)
  SLIDE_DURATION: 0.45,

  // [TUNABLE] Thời gian hoạt ảnh lật 180° (giây) (0.35 -> 0.8)
  FLIP_DURATION: 0.50,
  // [TUNABLE] Độ cao nhấc gốc ở đỉnh cung lật (tự nhân với this.scale; 0.48 * 0.45 ≈ 0.216) để cạnh card không xuyên mặt bàn
  FLIP_LIFT_HEIGHT: 0.48,

  // [TUNABLE] Độ cao nâng gốc khi giữ chuột phải xoay 360° (tự nhân với this.scale; 0.68 * 0.45 ≈ 0.306)
  INSPECT_LIFT_Y: 0.68,
  // [TUNABLE] Thời gian đưa gói hàng xoay/hạ mượt về nằm phẳng trên bàn (giây) (0.25 -> 0.6)
  RESET_FLAT_DURATION: 0.38,
  // [TUNABLE] Độ nhạy xoay 360° theo pixel chuột phải kéo (0.004 -> 0.015)
  ROTATE_SENSITIVITY: 0.0085,
  // [TUNABLE] Tốc độ nâng/hạ mượt trục Y (giá trị càng lớn càng bám nhanh) (6 -> 20)
  HEIGHT_LERP_SPEED: 12,

  // --- 6. THỨ TỰ VẼ (renderOrder) ĐỂ TRÁNH Z-FIGHTING LỚP TRONG SUỐT ---
  RENDER_ORDER: Object.freeze({
    CARD: 1,
    CARD_STICKER: 2,
    SLEEVE: 3,
    SLEEVE_STICKER: 4,
    TOPLOADER: 5,
    TOPLOADER_STICKER: 6
  })
});

// Bộ đếm ID duy nhất cho từng MerchPackage
let packageSequence = 0;

// Reusable TextureLoader (chỉ tải khi có URL ảnh thật)
const sharedTextureLoader = new THREE.TextureLoader();

// Các trục & quaternion dùng lại (tránh cấp phát rác mỗi frame)
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);

// Nằm phẳng trên mặt bàn: mặt trước (+Z local) hướng lên trời (+Y world), cạnh trên (+Y local) hướng về tường (-Z world)
const QUAT_FLAT_FRONT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
// Lật úp 180° quanh trục Y local: mặt sau (-Z local) hướng lên trời (+Y world), chiều chữ vẫn đứng thẳng
const QUAT_LOCAL_FLIP_Y = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, Math.PI);
const QUAT_FLAT_BACK = QUAT_FLAT_FRONT.clone().multiply(QUAT_LOCAL_FLIP_Y);

// Hàm easing mượt
function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Resolve màu tint an toàn từ itemData (hỗ trợ hex string hoặc number).
 * @param {object} itemData
 * @param {number} fallbackHex
 * @returns {THREE.Color}
 */
function resolveTintColor(itemData, fallbackHex) {
  const raw = itemData?.color;
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return new THREE.Color(raw);
  }
  if (typeof raw === 'number') {
    return new THREE.Color(raw);
  }
  return new THREE.Color(fallbackHex);
}

/**
 * Tạo MeshPhysicalMaterial cho Sleeve / Toploader (KHÔNG dùng transmission theo rules.md).
 * @param {object} itemData
 * @param {'sleeve'|'toploader'} kind
 * @param {{ isBorder?: boolean, polygonOffsetFactor?: number }} [options]
 * @returns {THREE.MeshPhysicalMaterial}
 */
function buildShellMaterial(itemData, kind, { isBorder = false, polygonOffsetFactor = -1 } = {}) {
  const materialType = itemData?.materialType || MATERIAL_TYPES.CLEAR;
  const presetTable =
    kind === ITEM_TYPES.TOPLOADER
      ? PACKAGE_CONFIG.TOPLOADER_MATERIALS
      : PACKAGE_CONFIG.SLEEVE_MATERIALS;
  const preset = presetTable[materialType] || presetTable[MATERIAL_TYPES.CLEAR];

  const color =
    materialType === MATERIAL_TYPES.TINT
      ? resolveTintColor(itemData, preset.color)
      : new THREE.Color(preset.color);

  const opacity = isBorder
    ? Math.min(
        preset.opacity + PACKAGE_CONFIG.TOPLOADER_BORDER_OPACITY_BOOST,
        PACKAGE_CONFIG.TOPLOADER_BORDER_MAX_OPACITY
      )
    : preset.opacity;

  /** @type {THREE.MeshPhysicalMaterialParameters} */
  const params = {
    color,
    transparent: true,
    opacity,
    roughness: preset.roughness,
    metalness: preset.metalness,
    reflectivity: preset.reflectivity,
    clearcoat: preset.clearcoat,
    clearcoatRoughness: preset.clearcoatRoughness,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor,
    polygonOffsetUnits: polygonOffsetFactor
  };

  if (preset.ior !== undefined) {
    params.ior = preset.ior;
  }

  if (materialType === MATERIAL_TYPES.HOLO) {
    params.iridescence = preset.iridescence;
    params.iridescenceIOR = preset.iridescenceIOR;
    params.iridescenceThicknessRange = [...preset.iridescenceThicknessRange];
  }

  return new THREE.MeshPhysicalMaterial(params);
}

/**
 * Tạo texture Sticker fallback bằng Canvas 2D theo bảng màu pastel trong rules.md
 * (dùng khi chưa có file ảnh sticker thật trong catalog).
 * @param {object} stickerData
 * @returns {THREE.CanvasTexture}
 */
function createProceduralStickerTexture(stickerData) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const variant = stickerData?.variant || 'star';
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  if (variant === 'heart') {
    // Trái tim pastel hồng viền trắng dày kiểu sticker die-cut
    const drawHeart = (scale) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy + 72 * scale);
      ctx.bezierCurveTo(cx + 115 * scale, cy + 5 * scale, cx + 100 * scale, cy - 88 * scale, cx, cy - 30 * scale);
      ctx.bezierCurveTo(cx - 100 * scale, cy - 88 * scale, cx - 115 * scale, cy + 5 * scale, cx, cy + 72 * scale);
      ctx.closePath();
    };
    drawHeart(1.06);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    drawHeart(0.92);
    ctx.fillStyle = '#FF94B8';
    ctx.fill();
    drawHeart(0.62);
    ctx.fillStyle = '#FFD1E1';
    ctx.fill();
  } else if (variant === 'sparkle') {
    // Ngôi sao 4 cánh lấp lánh pastel xanh trời
    const drawSparkle = (outerR, innerR) => {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / 4;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    drawSparkle(110, 34);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    drawSparkle(92, 26);
    ctx.fillStyle = '#C8E4FF';
    ctx.fill();
    drawSparkle(44, 14);
    ctx.fillStyle = '#FFF5C2';
    ctx.fill();
  } else {
    // Ngôi sao 5 cánh kem vàng viền trắng (mặc định)
    const drawStar = (outerR, innerR) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    drawStar(112, 56);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    drawStar(96, 46);
    ctx.fillStyle = '#FFF5C2';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#FF94B8';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = PACKAGE_CONFIG.TEXTURE_ANISOTROPY;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Tạo texture fallback cho Photocard khi ảnh không tải được.
 * @param {'FRONT'|'BACK'} label
 * @returns {THREE.CanvasTexture}
 */
function createFallbackCardTexture(label) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 792;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 512, 792);
  grad.addColorStop(0, '#FFD1E1');
  grad.addColorStop(1, '#C8E4FF');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 792);

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 22;
  ctx.strokeRect(24, 24, 464, 744);

  ctx.fillStyle = '#5A4A6A';
  ctx.font = 'bold 42px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KIRAPACK', 256, 366);
  ctx.font = '600 28px "Segoe UI", sans-serif';
  ctx.fillText(label, 256, 424);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Giải phóng toàn bộ geometry, material và texture trong một cây Object3D.
 * @param {THREE.Object3D|null} object
 */
export function disposeObject3D(object) {
  if (!object) return;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  object.traverse((child) => {
    if (child.isMesh) {
      if (child.geometry) geometries.add(child.geometry);
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (!mat) continue;
        materials.add(mat);
        for (const key of Object.keys(mat)) {
          const val = mat[key];
          if (val && val.isTexture) {
            textures.add(val);
          }
        }
      }
    }
  });

  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();
}

/**
 * Dựng Sleeve 3D (2 lớp màng mỏng hở miệng trên +Y, có 3 mép ép trái/phải/đáy).
 * Dùng chung cho cả lớp gắn trong MerchPackage và Sleeve rời trên bàn.
 * @param {object} sleeveData
 * @returns {THREE.Group}
 */
export function createSleeveGroup(sleeveData) {
  const dims = sleeveData?.dimensions || {};
  const width = dims.width ?? PACKAGE_CONFIG.SLEEVE_DEFAULT_WIDTH;
  const height = dims.height ?? PACKAGE_CONFIG.SLEEVE_DEFAULT_HEIGHT;
  const thickness = dims.thickness ?? PACKAGE_CONFIG.SLEEVE_DEFAULT_THICKNESS;
  const gap = dims.gap ?? CARD_DIMENSIONS.SLEEVE_GAP;
  const seam = PACKAGE_CONFIG.SLEEVE_SEAM_WIDTH;

  const group = new THREE.Group();
  group.name = `sleeve_${sleeveData?.id || 'default'}`;
  group.userData.itemType = ITEM_TYPES.SLEEVE;
  group.userData.itemData = sleeveData;
  group.userData.dimensions = { width, height, thickness, gap };

  const faceMat = buildShellMaterial(sleeveData, ITEM_TYPES.SLEEVE, {
    isBorder: false,
    polygonOffsetFactor: -1
  });
  const seamMat = buildShellMaterial(sleeveData, ITEM_TYPES.SLEEVE, {
    isBorder: true,
    polygonOffsetFactor: -1
  });
  const faceZ = gap / 2 + thickness / 2;

  const faceGeo = new THREE.BoxGeometry(width, height, thickness);
  const frontMesh = new THREE.Mesh(faceGeo, faceMat);
  frontMesh.name = 'sleeve_front';
  frontMesh.position.z = faceZ;
  frontMesh.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.SLEEVE;

  const backMesh = new THREE.Mesh(faceGeo, faceMat);
  backMesh.name = 'sleeve_back';
  backMesh.position.z = -faceZ;
  backMesh.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.SLEEVE;

  // 3 mép ép siêu mỏng (trái, phải, đáy) — để trống miệng trên (+Y)
  const sideSeamGeo = new THREE.BoxGeometry(seam, height, gap);
  const leftSeam = new THREE.Mesh(sideSeamGeo, seamMat);
  leftSeam.position.x = -(width / 2 - seam / 2);
  leftSeam.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.SLEEVE;

  const rightSeam = new THREE.Mesh(sideSeamGeo, seamMat);
  rightSeam.position.x = width / 2 - seam / 2;
  rightSeam.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.SLEEVE;

  const bottomSeamGeo = new THREE.BoxGeometry(width - seam * 2, seam, gap);
  const bottomSeam = new THREE.Mesh(bottomSeamGeo, seamMat);
  bottomSeam.position.y = -(height / 2 - seam / 2);
  bottomSeam.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.SLEEVE;

  group.add(frontMesh, backMesh, leftSeam, rightSeam, bottomSeam);
  return group;
}

/**
 * Dựng Toploader 3D (2 tấm nhựa cứng + 3 cạnh viền đặc trái/phải/đáy, hở miệng +Y).
 * Dùng chung cho cả lớp gắn trong MerchPackage và Toploader rời trên bàn.
 * @param {object} toploaderData
 * @returns {THREE.Group}
 */
export function createToploaderGroup(toploaderData) {
  const dims = toploaderData?.dimensions || {};
  const width = dims.width ?? PACKAGE_CONFIG.TOPLOADER_DEFAULT_WIDTH;
  const height = dims.height ?? PACKAGE_CONFIG.TOPLOADER_DEFAULT_HEIGHT;
  const thickness = dims.thickness ?? PACKAGE_CONFIG.TOPLOADER_DEFAULT_THICKNESS;
  const gap = dims.gap ?? CARD_DIMENSIONS.TOPLOADER_GAP;
  const border = PACKAGE_CONFIG.TOPLOADER_BORDER_WIDTH;

  const group = new THREE.Group();
  group.name = `toploader_${toploaderData?.id || 'default'}`;
  group.userData.itemType = ITEM_TYPES.TOPLOADER;
  group.userData.itemData = toploaderData;
  group.userData.dimensions = { width, height, thickness, gap };

  const faceMat = buildShellMaterial(toploaderData, ITEM_TYPES.TOPLOADER, {
    isBorder: false,
    polygonOffsetFactor: -2
  });
  const borderMat = buildShellMaterial(toploaderData, ITEM_TYPES.TOPLOADER, {
    isBorder: true,
    polygonOffsetFactor: -2
  });
  const faceZ = gap / 2 + thickness / 2;

  const plateGeo = new THREE.BoxGeometry(width, height, thickness);
  const frontPlate = new THREE.Mesh(plateGeo, faceMat);
  frontPlate.name = 'toploader_front';
  frontPlate.position.z = faceZ;
  frontPlate.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.TOPLOADER;

  const backPlate = new THREE.Mesh(plateGeo, faceMat);
  backPlate.name = 'toploader_back';
  backPlate.position.z = -faceZ;
  backPlate.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.TOPLOADER;

  // 3 cạnh viền nhựa cứng (trái, phải, đáy) tạo khung chữ U hở miệng trên (+Y)
  const sideBorderGeo = new THREE.BoxGeometry(border, height, gap);
  const leftBorder = new THREE.Mesh(sideBorderGeo, borderMat);
  leftBorder.name = 'toploader_border_left';
  leftBorder.position.x = -(width / 2 - border / 2);
  leftBorder.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.TOPLOADER;

  const rightBorder = new THREE.Mesh(sideBorderGeo, borderMat);
  rightBorder.name = 'toploader_border_right';
  rightBorder.position.x = width / 2 - border / 2;
  rightBorder.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.TOPLOADER;

  const bottomBorderGeo = new THREE.BoxGeometry(Math.max(width - border * 2, 0.01), border, gap);
  const bottomBorder = new THREE.Mesh(bottomBorderGeo, borderMat);
  bottomBorder.name = 'toploader_border_bottom';
  bottomBorder.position.y = -(height / 2 - border / 2);
  bottomBorder.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.TOPLOADER;

  group.add(frontPlate, backPlate, leftBorder, rightBorder, bottomBorder);
  return group;
}

/**
 * Dựng mesh Sticker 3D phẳng bám bề mặt (có fallback CanvasTexture pastel nếu thiếu ảnh).
 * @param {object} stickerData
 * @param {number} [renderOrder]
 * @returns {THREE.Mesh}
 */
export function createStickerMesh(stickerData, renderOrder = PACKAGE_CONFIG.RENDER_ORDER.CARD_STICKER) {
  const size = stickerData?.size ?? PACKAGE_CONFIG.STICKER_DEFAULT_SIZE;
  const geo = new THREE.PlaneGeometry(size, size);

  let texture;
  if (stickerData?.image) {
    texture = sharedTextureLoader.load(
      stickerData.image,
      (loaded) => {
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.anisotropy = PACKAGE_CONFIG.TEXTURE_ANISOTROPY;
        loaded.needsUpdate = true;
      },
      undefined,
      () => {
        const fallback = createProceduralStickerTexture(stickerData);
        mat.map = fallback;
        mat.needsUpdate = true;
      }
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = PACKAGE_CONFIG.TEXTURE_ANISOTROPY;
  } else {
    texture = createProceduralStickerTexture(stickerData);
  }

  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.05,
    roughness: 0.35,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `sticker_${stickerData?.id || 'item'}`;
  mesh.renderOrder = renderOrder;
  mesh.userData.itemType = ITEM_TYPES.STICKER;
  mesh.userData.itemData = stickerData;
  mesh.userData.size = size;
  return mesh;
}

/**
 * Class MerchPackage — Đại diện 1 gói Photocard 3D trên bàn đóng gói.
 */
export class MerchPackage {
  /**
   * @param {object} cardData Dữ liệu photocard từ itemsCatalog.json hoặc custom card
   * @param {{ position?: { x?: number, z?: number }, scale?: number }} [options]
   */
  constructor(cardData, options = {}) {
    packageSequence += 1;
    this.id = `pkg_${packageSequence}_${cardData?.id || 'card'}`;
    this.cardData = cardData;
    this.sleeveData = null;
    this.toploaderData = null;
    this.scale = options?.scale ?? PACKAGE_CONFIG.PACKAGE_SCALE;

    this.isFlipped = false;
    this.isInspecting = false;
    this.dragLiftY = 0;

    /** @type {Array<{ id: string, layerType: string, faceSign: number, localX: number, localY: number, stickerData: object, mesh: THREE.Mesh }>} */
    this.stickers = [];

    // Cấu trúc phân cấp THREE.Group:
    // group (tọa độ world + scale đồng bộ) -> rotationGroup (lật 180° / xoay 360°) -> contentGroup (các lớp 3D)
    this.group = new THREE.Group();
    this.group.name = `merch_package_${this.id}`;
    this.group.userData.merchPackage = this;
    this.group.scale.setScalar(this.scale);

    this.rotationGroup = new THREE.Group();
    this.rotationGroup.name = 'package_rotation_group';
    this.rotationGroup.quaternion.copy(QUAT_FLAT_FRONT);

    this.contentGroup = new THREE.Group();
    this.contentGroup.name = 'package_content_group';

    this.cardStickersGroup = new THREE.Group();
    this.cardStickersGroup.name = 'card_stickers_group';

    this.cardMesh = this._buildPhotocardMesh(cardData);
    this.sleeveGroup = null;
    this.toploaderGroup = null;

    this.contentGroup.add(this.cardMesh, this.cardStickersGroup);
    this.rotationGroup.add(this.contentGroup);
    this.group.add(this.rotationGroup);

    // Các trạng thái animation nội bộ
    /** @type {Array<{ target: THREE.Object3D, fromY: number, toY: number, elapsed: number, duration: number, onComplete: Function }>} */
    this._slideAnims = [];
    this._flipAnim = null;
    this._resetAnim = null;

    // Đặt vị trí ban đầu trên mặt bàn
    const startX = options?.position?.x ?? 0;
    const startZ = options?.position?.z ?? 0;
    this.group.position.set(startX, this.getRestY(), startZ);
  }

  /**
   * Dựng Photocard 3D 2 mặt bằng BoxGeometry theo chuẩn CARD_DIMENSIONS.
   * Thứ tự mặt BoxGeometry: [+X, -X, +Y, -Y, +Z (front), -Z (back)].
   * @param {object} cardData
   * @returns {THREE.Mesh}
   */
  _buildPhotocardMesh(cardData) {
    const geometry = new THREE.BoxGeometry(
      CARD_DIMENSIONS.CARD_WIDTH,
      CARD_DIMENSIONS.CARD_HEIGHT,
      CARD_DIMENSIONS.CARD_DEPTH
    );

    const edgeMat = new THREE.MeshStandardMaterial({
      color: PACKAGE_CONFIG.CARD_EDGE_COLOR,
      roughness: PACKAGE_CONFIG.CARD_EDGE_ROUGHNESS,
      metalness: 0.0
    });

    const frontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: PACKAGE_CONFIG.CARD_FRONT_ROUGHNESS,
      metalness: 0.0
    });

    const backMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: PACKAGE_CONFIG.CARD_BACK_ROUGHNESS,
      metalness: 0.0
    });

    this._loadCardFaceTexture(cardData?.frontImage, frontMat, 'FRONT');
    this._loadCardFaceTexture(cardData?.backImage, backMat, 'BACK');

    const mesh = new THREE.Mesh(geometry, [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, backMat]);
    mesh.name = 'photocard_mesh';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.renderOrder = PACKAGE_CONFIG.RENDER_ORDER.CARD;
    mesh.userData.itemType = ITEM_TYPES.PHOTOCARD;
    mesh.userData.itemData = cardData;
    return mesh;
  }

  /**
   * Nạp texture mặt trước/sau với SRGBColorSpace (có fallback nếu lỗi ảnh).
   * @param {string|undefined} url
   * @param {THREE.MeshStandardMaterial} material
   * @param {'FRONT'|'BACK'} label
   */
  _loadCardFaceTexture(url, material, label) {
    if (!url) {
      material.map = createFallbackCardTexture(label);
      material.needsUpdate = true;
      return;
    }

    const texture = sharedTextureLoader.load(
      url,
      (loaded) => {
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.anisotropy = PACKAGE_CONFIG.TEXTURE_ANISOTROPY;
        loaded.needsUpdate = true;
      },
      undefined,
      (error) => {
        console.warn(`[MerchPackage] Không tải được ảnh ${label}:`, url, error);
        material.map = createFallbackCardTexture(label);
        material.needsUpdate = true;
      }
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = PACKAGE_CONFIG.TEXTURE_ANISOTROPY;
    material.map = texture;
    material.needsUpdate = true;
  }

  /**
   * Lấy hệ số tỷ lệ đồng bộ hiện tại của gói hàng.
   * @returns {number}
   */
  getScale() {
    return this.scale;
  }

  /**
   * Tính nửa độ dày local (chưa nhân scale) theo trục Z của lớp ngoài cùng hiện tại.
   * @returns {number}
   */
  _getLocalOuterHalfThickness() {
    if (this.toploaderGroup) {
      const dims = this.toploaderGroup.userData.dimensions;
      return dims.gap / 2 + dims.thickness;
    }
    if (this.sleeveGroup) {
      const dims = this.sleeveGroup.userData.dimensions;
      return dims.gap / 2 + dims.thickness;
    }
    return CARD_DIMENSIONS.CARD_DEPTH / 2;
  }

  /**
   * Tính nửa độ dày thực tế trên world (đã nhân this.scale) theo trục Z của lớp ngoài cùng.
   * @returns {number}
   */
  getOuterHalfThickness() {
    return this._getLocalOuterHalfThickness() * this.scale;
  }

  /**
   * Trả về nửa chiều rộng / nửa chiều cao thực tế trên world (đã nhân this.scale)
   * để DragDropManager giới hạn biên kéo-thả sát mép bàn tự nhiên.
   * @returns {{ halfWidth: number, halfHeight: number }}
   */
  getWorldHalfExtents() {
    const surface = this.getOutermostSurfaceInfo();
    return {
      halfWidth: surface.width * 0.5 * this.scale,
      halfHeight: surface.height * 0.5 * this.scale
    };
  }

  /**
   * Độ cao y hợp lệ để gói hàng nằm phẳng êm trên mặt bàn (y = 0).
   * @returns {number}
   */
  getRestY() {
    return this.getOuterHalfThickness() + PACKAGE_CONFIG.DESK_REST_CLEARANCE;
  }

  /**
   * Lấy thông tin lớp bề mặt ngoài cùng để dán Sticker đúng độ dày & renderOrder.
   */
  getOutermostSurfaceInfo() {
    if (this.toploaderGroup) {
      const dims = this.toploaderGroup.userData.dimensions;
      return {
        layerType: ITEM_TYPES.TOPLOADER,
        parentGroup: this.toploaderGroup,
        width: dims.width,
        height: dims.height,
        halfThickness: dims.gap / 2 + dims.thickness,
        stickerRenderOrder: PACKAGE_CONFIG.RENDER_ORDER.TOPLOADER_STICKER
      };
    }
    if (this.sleeveGroup) {
      const dims = this.sleeveGroup.userData.dimensions;
      return {
        layerType: ITEM_TYPES.SLEEVE,
        parentGroup: this.sleeveGroup,
        width: dims.width,
        height: dims.height,
        halfThickness: dims.gap / 2 + dims.thickness,
        stickerRenderOrder: PACKAGE_CONFIG.RENDER_ORDER.SLEEVE_STICKER
      };
    }
    return {
      layerType: ITEM_TYPES.PHOTOCARD,
      parentGroup: this.cardStickersGroup,
      width: CARD_DIMENSIONS.CARD_WIDTH,
      height: CARD_DIMENSIONS.CARD_HEIGHT,
      halfThickness: CARD_DIMENSIONS.CARD_DEPTH / 2,
      stickerRenderOrder: PACKAGE_CONFIG.RENDER_ORDER.CARD_STICKER
    };
  }

  /**
   * Đặt độ nhấc tạm thời khi đang kéo chuột trái trên mặt bàn.
   * @param {number} liftY
   */
  setDragLift(liftY) {
    this.dragLiftY = Math.max(0, liftY);
  }

  /**
   * Gắn Sleeve 3D (tùy chọn, không bắt buộc trước Toploader).
   * Chạy hoạt ảnh trượt lồng từ miệng túi lên khớp tâm theo trục Y.
   * @param {object} sleeveData
   * @returns {boolean}
   */
  attachSleeve(sleeveData) {
    if (!sleeveData) return false;
    // Không thể lồng Sleeve mềm ra bên ngoài Toploader nhựa cứng
    if (this.toploaderGroup) {
      console.warn('[MerchPackage] Đã có Toploader, không thể lồng thêm Sleeve ra ngoài.');
      return false;
    }

    if (this.sleeveGroup) {
      this._cancelSlideFor(this.sleeveGroup);
      this.contentGroup.remove(this.sleeveGroup);
      disposeObject3D(this.sleeveGroup);
      this.stickers = this.stickers.filter((s) => s.layerType !== ITEM_TYPES.SLEEVE);
      this.sleeveGroup = null;
    }

    const sleeveGroup = createSleeveGroup(sleeveData);
    sleeveGroup.position.y = PACKAGE_CONFIG.SLIDE_START_Y;
    this.contentGroup.add(sleeveGroup);
    this.sleeveGroup = sleeveGroup;
    this.sleeveData = sleeveData;

    this._slideAnims.push({
      target: sleeveGroup,
      fromY: PACKAGE_CONFIG.SLIDE_START_Y,
      toY: 0,
      elapsed: 0,
      duration: PACKAGE_CONFIG.SLIDE_DURATION,
      onComplete: () => {
        eventBus.emit(EVENTS.CARD_INSERTED, {
          packageId: this.id,
          layerType: ITEM_TYPES.SLEEVE,
          itemData: sleeveData,
          state: this.getState()
        });
      }
    });

    return true;
  }

  /**
   * Gắn Toploader 3D (có thể dùng trực tiếp trên card trần hoặc bọc ngoài Sleeve).
   * Chạy hoạt ảnh trượt lồng từ miệng túi lên khớp tâm theo trục Y.
   * @param {object} toploaderData
   * @returns {boolean}
   */
  attachToploader(toploaderData) {
    if (!toploaderData) return false;

    if (this.toploaderGroup) {
      this._cancelSlideFor(this.toploaderGroup);
      this.contentGroup.remove(this.toploaderGroup);
      disposeObject3D(this.toploaderGroup);
      this.stickers = this.stickers.filter((s) => s.layerType !== ITEM_TYPES.TOPLOADER);
      this.toploaderGroup = null;
    }

    const toploaderGroup = createToploaderGroup(toploaderData);
    toploaderGroup.position.y = PACKAGE_CONFIG.SLIDE_START_Y;
    this.contentGroup.add(toploaderGroup);
    this.toploaderGroup = toploaderGroup;
    this.toploaderData = toploaderData;

    this._slideAnims.push({
      target: toploaderGroup,
      fromY: PACKAGE_CONFIG.SLIDE_START_Y,
      toY: 0,
      elapsed: 0,
      duration: PACKAGE_CONFIG.SLIDE_DURATION,
      onComplete: () => {
        eventBus.emit(EVENTS.CARD_INSERTED, {
          packageId: this.id,
          layerType: ITEM_TYPES.TOPLOADER,
          itemData: toploaderData,
          state: this.getState()
        });
      }
    });

    return true;
  }

  /**
   * Hủy animation trượt đang chạy của 1 layer nếu bị thay thế giữa chừng.
   * @param {THREE.Object3D} target
   */
  _cancelSlideFor(target) {
    this._slideAnims = this._slideAnims.filter((anim) => anim.target !== target);
  }

  /**
   * Lật mượt 180° xem mặt trước / mặt sau (tự nhấc cung parabol để tránh xuyên mặt bàn).
   */
  flip() {
    const prevFlatQuat = this.isFlipped ? QUAT_FLAT_BACK : QUAT_FLAT_FRONT;
    const isNearFlat =
      !this.isInspecting &&
      !this._resetAnim &&
      Math.abs(this.rotationGroup.quaternion.dot(prevFlatQuat)) > 0.999;

    this.isFlipped = !this.isFlipped;
    this.isInspecting = false;
    this._resetAnim = null;

    const endQuat = (this.isFlipped ? QUAT_FLAT_BACK : QUAT_FLAT_FRONT).clone();
    this._flipAnim = {
      startQuat: this.rotationGroup.quaternion.clone(),
      endQuat,
      useLocalYSpin: isNearFlat,
      elapsed: 0,
      duration: PACKAGE_CONFIG.FLIP_DURATION
    };
  }

  /**
   * Xoay tự do 360° quanh tâm theo chuyển động kéo chuột phải (tự nhấc lên cao an toàn).
   * @param {number} deltaX Độ lệch ngang (px)
   * @param {number} deltaY Độ lệch dọc (px)
   */
  rotateBy(deltaX, deltaY) {
    this._flipAnim = null;
    this._resetAnim = null;
    this.isInspecting = true;

    const sensitivity = PACKAGE_CONFIG.ROTATE_SENSITIVITY;
    const yawQuat = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, deltaX * sensitivity);
    const pitchQuat = new THREE.Quaternion().setFromAxisAngle(AXIS_X, deltaY * sensitivity);

    this.rotationGroup.quaternion.premultiply(yawQuat);
    this.rotationGroup.quaternion.premultiply(pitchQuat);
    this.rotationGroup.quaternion.normalize();
  }

  /**
   * Đưa gói hàng xoay/hạ mượt về góc nằm phẳng trên mặt bàn.
   * @param {{ duration?: number, keepFlipSide?: boolean }} [options]
   */
  resetFlat({ duration = PACKAGE_CONFIG.RESET_FLAT_DURATION, keepFlipSide = true } = {}) {
    if (!keepFlipSide) {
      this.isFlipped = false;
    }
    this.isInspecting = false;
    this._flipAnim = null;

    const targetQuat = (this.isFlipped ? QUAT_FLAT_BACK : QUAT_FLAT_FRONT).clone();
    if (duration <= 0) {
      this.rotationGroup.quaternion.copy(targetQuat);
      this._resetAnim = null;
      return;
    }

    this._resetAnim = {
      startQuat: this.rotationGroup.quaternion.clone(),
      endQuat: targetQuat,
      elapsed: 0,
      duration
    };
  }

  /**
   * Dán Sticker bám lên đúng bề mặt ngoài cùng hiện tại (card trần, sleeve hoặc toploader).
   * @param {object} stickerData
   * @param {{ x: number, y: number }} localPoint Tọa độ local trên mặt phẳng XY của gói hàng
   * @param {number} [faceSign=1] `1` = mặt trước (+Z), `-1` = mặt sau (-Z)
   * @returns {THREE.Mesh}
   */
  addSticker(stickerData, localPoint = { x: 0, y: 0 }, faceSign = 1) {
    const surface = this.getOutermostSurfaceInfo();
    const stickerSize = stickerData?.size ?? PACKAGE_CONFIG.STICKER_DEFAULT_SIZE;
    const halfSize = stickerSize / 2;

    const maxX = Math.max(surface.width / 2 - halfSize, 0);
    const maxY = Math.max(surface.height / 2 - halfSize, 0);
    const clampedX = THREE.MathUtils.clamp(localPoint?.x ?? 0, -maxX, maxX);
    const clampedY = THREE.MathUtils.clamp(localPoint?.y ?? 0, -maxY, maxY);
    const sign = faceSign < 0 ? -1 : 1;

    const mesh = createStickerMesh(stickerData, surface.stickerRenderOrder);
    mesh.position.set(
      clampedX,
      clampedY,
      sign * (surface.halfThickness + PACKAGE_CONFIG.STICKER_SURFACE_OFFSET)
    );
    if (sign < 0) {
      mesh.rotation.y = Math.PI;
    }

    surface.parentGroup.add(mesh);

    const record = {
      id: `${this.id}_stk_${this.stickers.length + 1}`,
      layerType: surface.layerType,
      faceSign: sign,
      localX: clampedX,
      localY: clampedY,
      stickerData,
      mesh
    };
    this.stickers.push(record);

    eventBus.emit(EVENTS.STICKER_APPLIED, {
      packageId: this.id,
      sticker: {
        id: record.id,
        layerType: record.layerType,
        faceSign: record.faceSign,
        localX: record.localX,
        localY: record.localY,
        stickerData
      },
      stickerCount: this.stickers.length
    });

    return mesh;
  }

  /**
   * Cập nhật toàn bộ hoạt ảnh mỗi khung hình.
   * @param {number} delta Số giây giữa 2 frame
   */
  update(delta) {
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const restY = this.getRestY();

    // 1. Hoạt ảnh trượt lồng túi trục Y (Sleeve / Toploader)
    for (let i = this._slideAnims.length - 1; i >= 0; i--) {
      const anim = this._slideAnims[i];
      anim.elapsed += dt;
      const t = Math.min(anim.elapsed / anim.duration, 1);
      const eased = easeOutCubic(t);
      anim.target.position.y = THREE.MathUtils.lerp(anim.fromY, anim.toY, eased);

      if (t >= 1) {
        anim.target.position.y = anim.toY;
        this._slideAnims.splice(i, 1);
        anim.onComplete?.();
      }
    }

    // 2. Hoạt ảnh lật 180° quanh tâm kèm nâng cung parabol
    if (this._flipAnim) {
      const anim = this._flipAnim;
      anim.elapsed += dt;
      const t = Math.min(anim.elapsed / anim.duration, 1);
      const eased = easeInOutCubic(t);

      if (anim.useLocalYSpin) {
        const spinQuat = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, Math.PI * eased);
        this.rotationGroup.quaternion.copy(anim.startQuat).multiply(spinQuat);
      } else {
        this.rotationGroup.quaternion.slerpQuaternions(anim.startQuat, anim.endQuat, eased);
      }

      this.group.position.y =
        restY + this.dragLiftY + Math.sin(t * Math.PI) * PACKAGE_CONFIG.FLIP_LIFT_HEIGHT * this.scale;

      if (t >= 1) {
        this.rotationGroup.quaternion.copy(anim.endQuat);
        this._flipAnim = null;
        eventBus.emit(EVENTS.PACKAGE_FLIPPED, {
          packageId: this.id,
          isFlipped: this.isFlipped
        });
      }
      return;
    }

    // 3. Hoạt ảnh đưa góc xoay về nằm phẳng trên mặt bàn
    if (this._resetAnim) {
      const anim = this._resetAnim;
      anim.elapsed += dt;
      const t = Math.min(anim.elapsed / anim.duration, 1);
      const eased = easeOutCubic(t);
      this.rotationGroup.quaternion.slerpQuaternions(anim.startQuat, anim.endQuat, eased);

      if (t >= 1) {
        this.rotationGroup.quaternion.copy(anim.endQuat);
        this._resetAnim = null;
      }
    }

    // 4. Nội suy mượt độ cao Y (xoay 360° / kéo thả / nằm phẳng)
    const desiredY = this.isInspecting
      ? Math.max(PACKAGE_CONFIG.INSPECT_LIFT_Y * this.scale, restY)
      : restY + this.dragLiftY;
    const alpha = 1 - Math.exp(-PACKAGE_CONFIG.HEIGHT_LERP_SPEED * dt);
    this.group.position.y = THREE.MathUtils.lerp(this.group.position.y, desiredY, alpha);
  }

  /**
   * Trích xuất trạng thái đóng gói hiện tại (không chứa tham chiếu Three.js).
   */
  getState() {
    return {
      id: this.id,
      cardData: this.cardData,
      hasSleeve: Boolean(this.sleeveGroup),
      sleeveData: this.sleeveData,
      hasToploader: Boolean(this.toploaderGroup),
      toploaderData: this.toploaderData,
      isFlipped: this.isFlipped,
      isInspecting: this.isInspecting,
      stickerCount: this.stickers.length,
      stickers: this.stickers.map(({ id, layerType, faceSign, localX, localY, stickerData }) => ({
        id,
        layerType,
        faceSign,
        localX,
        localY,
        stickerData
      }))
    };
  }

  /**
   * Hủy gói hàng và giải phóng toàn bộ geometry/material/texture trên GPU.
   */
  dispose() {
    this._slideAnims = [];
    this._flipAnim = null;
    this._resetAnim = null;
    disposeObject3D(this.group);
    if (this.group.parent) {
      this.group.parent.remove(this.group);
    }
    this.stickers = [];
    this.sleeveGroup = null;
    this.toploaderGroup = null;
    this.cardMesh = null;
  }
}

export default MerchPackage;
