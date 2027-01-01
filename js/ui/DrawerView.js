/**
 * KIRAPACK - DrawerView
 * Quản lý ngăn kéo vật phẩm bên trái (#inventory-drawer) trong chế độ PACKING.
 * Chỉ render DOM an toàn (createElement / textContent / replaceChildren) và giao tiếp qua EventBus.
 */

import {
  APP_STATES,
  EVENTS,
  ITEM_TYPES,
  MATERIAL_TYPES
} from '../core/Constants.js';
import eventBus from '../core/EventBus.js';

const DRAWER_TABS = Object.freeze([
  Object.freeze({ type: ITEM_TYPES.PHOTOCARD, catalogKey: 'photocards', label: 'Card' }),
  Object.freeze({ type: ITEM_TYPES.SLEEVE, catalogKey: 'sleeves', label: 'Sleeve' }),
  Object.freeze({ type: ITEM_TYPES.TOPLOADER, catalogKey: 'toploaders', label: 'Toploader' }),
  Object.freeze({ type: ITEM_TYPES.STICKER, catalogKey: 'stickers', label: 'Sticker' })
]);

const STICKER_GLYPHS = Object.freeze({
  star: '★',
  heart: '♥',
  sparkle: '✦'
});

const HEX_COLOR_RE = /^#[0-9a-f]{3,8}$/i;

export class DrawerView {
  /**
   * @param {{
   *   drawerEl: HTMLElement,
   *   toggleBtn?: HTMLElement|null,
   *   packBtn?: HTMLElement|null,
   *   tabsEl?: HTMLElement|null,
   *   gridEl: HTMLElement
   * }} refs
   */
  constructor({ drawerEl, toggleBtn = null, packBtn = null, tabsEl = null, gridEl }) {
    this.drawerEl = drawerEl;
    this.toggleBtn = toggleBtn;
    this.packBtn = packBtn;
    this.tabsEl = tabsEl;
    this.gridEl = gridEl;

    this.catalog = null;
    this.activeTab = ITEM_TYPES.PHOTOCARD;
    /** @type {Map<string, string>} Lưu id vật phẩm đang chọn theo từng tab */
    this.selectedIds = new Map();
    this.isOpen = false;
    this.currentState = APP_STATES.LOADING;

    this._onToggleClick = () => this.toggle();
    this._onTabClick = (event) => this._handleTabClick(event);
    this._onWindowKeyDown = (event) => {
      if (event.key === 'Escape' && this.isOpen) {
        this.close();
      }
    };
    this._onStopPropagation = (event) => {
      event.stopPropagation();
    };
    this._onContextMenu = (event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    this._onDrawerKeyDown = (event) => {
      event.stopPropagation();
      if (event.key === 'Escape' && this.isOpen) {
        this.close();
      }
    };

    // Đồng bộ trạng thái đóng mặc định với nút HUD
    this.drawerEl?.classList.remove('is-open');
    this.toggleBtn?.setAttribute('aria-expanded', 'false');
    this.packBtn?.classList.remove('is-active');

    this._bindToggle();
    this._bindTabs();
    this._blockSceneInput();

    this.unsubscribers = [
      eventBus.on(EVENTS.STATE_CHANGED, (payload) => {
        if (!payload?.state) return;
        this.currentState = payload.state;
        if (this.currentState !== APP_STATES.PACKING) {
          this.close();
        }
      })
    ];

    this._renderGrid();
  }

  /**
   * Nhận dữ liệu catalog đã tải từ main.js và vẽ lại lưới vật phẩm.
   * @param {object|null} catalog
   */
  setCatalog(catalog) {
    this.catalog = catalog && typeof catalog === 'object' ? catalog : {};
    this._renderGrid();
  }

  /**
   * Mở ngăn kéo (chỉ cho phép khi đang ở trạng thái PACKING).
   */
  open() {
    if (this.currentState !== APP_STATES.PACKING) return;
    if (this.isOpen) return;
    this.isOpen = true;
    this._syncOpenState();
  }

  /**
   * Đóng ngăn kéo.
   */
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this._syncOpenState();
  }

  /**
   * Đảo trạng thái mở/đóng ngăn kéo.
   */
  toggle() {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  /**
   * Đồng bộ class và thuộc tính ARIA cho ngăn kéo và các nút điều khiển.
   */
  _syncOpenState() {
    this.drawerEl?.classList.toggle('is-open', this.isOpen);
    this.toggleBtn?.setAttribute('aria-expanded', String(this.isOpen));
    this.packBtn?.classList.toggle('is-active', this.isOpen);
  }

  /**
   * Gắn sự kiện mở/đóng vào nút gạt mép trái, nút Merch / Pack và phím Escape.
   */
  _bindToggle() {
    this.toggleBtn?.addEventListener('click', this._onToggleClick);
    this.packBtn?.addEventListener('click', this._onToggleClick);
    window.addEventListener('keydown', this._onWindowKeyDown);
  }

  /**
   * Gắn ủy quyền sự kiện chuyển tab trên thanh phân loại.
   */
  _bindTabs() {
    this.tabsEl?.addEventListener('click', this._onTabClick);
  }

  /**
   * Xử lý click vào nút tab phân loại.
   * @param {MouseEvent} event
   */
  _handleTabClick(event) {
    const tabBtn = event.target?.closest?.('.drawer-tab');
    if (!tabBtn) return;
    const category = tabBtn.dataset?.category;
    const tabConfig = DRAWER_TABS.find((tab) => tab.type === category);
    if (!tabConfig || tabConfig.type === this.activeTab) return;
    this._switchTab(tabConfig.type);
  }

  /**
   * Chuyển sang tab phân loại mới và vẽ lại lưới vật phẩm.
   * @param {string} categoryType
   */
  _switchTab(categoryType) {
    this.activeTab = categoryType;
    if (this.tabsEl) {
      const tabs = this.tabsEl.querySelectorAll('.drawer-tab');
      for (const tab of tabs) {
        const isCurrent = tab.dataset?.category === categoryType;
        tab.classList.toggle('is-active', isCurrent);
        tab.setAttribute('aria-selected', String(isCurrent));
      }
    }
    this._renderGrid();
    if (this.gridEl) {
      this.gridEl.scrollTop = 0;
    }
  }

  /**
   * Dựng lại lưới vật phẩm bằng DOM API an toàn (tuyệt đối không dùng innerHTML).
   */
  _renderGrid() {
    if (!this.gridEl) return;

    const fragment = document.createDocumentFragment();
    const tabConfig = DRAWER_TABS.find((tab) => tab.type === this.activeTab) || DRAWER_TABS[0];

    // Vùng giữ chỗ ở đầu tab Card để STT 9 gắn tính năng tải ảnh 2 mặt sau này
    if (tabConfig.type === ITEM_TYPES.PHOTOCARD) {
      fragment.appendChild(this._createCardExtensionSlot());
    }

    const items = this.catalog?.[tabConfig.catalogKey];
    if (!Array.isArray(items) || items.length === 0) {
      const message = this.catalog === null
        ? 'Đang tải vật phẩm...'
        : 'Chưa có vật phẩm trong mục này.';
      fragment.appendChild(this._createEmptyState(message));
    } else {
      for (const item of items) {
        if (!item || !item.id) continue;
        fragment.appendChild(this._createSlot(item));
      }
    }

    this.gridEl.replaceChildren(fragment);
  }

  /**
   * Tạo vùng neo rỗng ở đầu tab Card để STT 9 mở rộng nút tải ảnh 2 mặt.
   * @returns {HTMLDivElement}
   */
  _createCardExtensionSlot() {
    const container = document.createElement('div');
    container.id = 'drawer-card-extension';
    container.className = 'drawer-card-extension';
    container.dataset.extension = 'custom-card-upload';
    return container;
  }

  /**
   * Tạo khối thông báo trạng thái đang tải hoặc rỗng.
   * @param {string} message
   * @returns {HTMLParagraphElement}
   */
  _createEmptyState(message) {
    const emptyEl = document.createElement('p');
    emptyEl.className = 'drawer-empty';
    emptyEl.textContent = message;
    return emptyEl;
  }

  /**
   * Tạo một ô vật phẩm dạng button trong lưới.
   * @param {object} item
   * @returns {HTMLButtonElement}
   */
  _createSlot(item) {
    const slotBtn = document.createElement('button');
    slotBtn.type = 'button';
    slotBtn.className = 'drawer-slot';
    slotBtn.dataset.itemId = String(item.id);
    slotBtn.dataset.itemType = String(item.type || this.activeTab);
    slotBtn.title = String(item.name ?? item.id);

    const isSelected = this.selectedIds.get(this.activeTab) === item.id;
    slotBtn.classList.toggle('is-active', isSelected);
    slotBtn.setAttribute('aria-pressed', String(isSelected));

    const preview = this._createPreview(item);
    const label = document.createElement('span');
    label.className = 'drawer-slot__label';
    label.textContent = String(item.name ?? item.id);

    slotBtn.append(preview, label);
    slotBtn.addEventListener('click', () => this._handleSelect(item, slotBtn));
    return slotBtn;
  }

  /**
   * Tạo phần xem trước (thumbnail) phù hợp với từng loại vật phẩm.
   * @param {object} item
   * @returns {HTMLDivElement}
   */
  _createPreview(item) {
    const preview = document.createElement('div');
    preview.className = 'drawer-slot__preview';
    const itemType = item.type || this.activeTab;

    if (itemType === ITEM_TYPES.PHOTOCARD) {
      this._appendImagePreview(preview, item.frontImage, item.name, 'PC');
      return preview;
    }

    if (itemType === ITEM_TYPES.SLEEVE || itemType === ITEM_TYPES.TOPLOADER) {
      preview.classList.add('drawer-slot__preview--shell', `drawer-slot__preview--${itemType}`);
      const safeColor = typeof item.color === 'string' && HEX_COLOR_RE.test(item.color)
        ? item.color
        : '#FFFFFF';
      preview.style.setProperty('--shell-color', safeColor);
      if (item.materialType === MATERIAL_TYPES.HOLO) {
        preview.classList.add('is-holo');
      }

      const badge = document.createElement('span');
      badge.className = 'drawer-slot__badge';
      badge.textContent = String(item.materialType ?? '');
      preview.appendChild(badge);
      return preview;
    }

    if (itemType === ITEM_TYPES.STICKER) {
      const glyph = STICKER_GLYPHS[item.variant] || '★';
      if (item.image) {
        this._appendImagePreview(preview, item.image, item.name, glyph);
      } else {
        preview.classList.add('drawer-slot__preview--sticker');
        preview.textContent = glyph;
      }
      return preview;
    }

    preview.textContent = '?';
    return preview;
  }

  /**
   * Gắn ảnh thumbnail an toàn kèm fallback text nếu ảnh tải lỗi.
   * @param {HTMLElement} preview
   * @param {string|null|undefined} src
   * @param {string|null|undefined} altText
   * @param {string} fallbackText
   */
  _appendImagePreview(preview, src, altText, fallbackText) {
    if (!src) {
      preview.textContent = fallbackText;
      return;
    }
    const img = document.createElement('img');
    img.src = src;
    img.alt = String(altText ?? fallbackText);
    img.loading = 'lazy';
    img.draggable = false;
    img.decoding = 'async';
    img.addEventListener('error', () => {
      preview.replaceChildren(document.createTextNode(fallbackText));
    }, { once: true });
    preview.appendChild(img);
  }

  /**
   * Đánh dấu active và phát sự kiện EventBus khi người dùng bấm chọn một vật phẩm.
   * @param {object} item
   * @param {HTMLButtonElement} slotEl
   */
  _handleSelect(item, slotEl) {
    if (this.currentState !== APP_STATES.PACKING) return;

    const itemType = item.type || this.activeTab;
    this.selectedIds.set(itemType, item.id);

    if (this.gridEl) {
      const allSlots = this.gridEl.querySelectorAll('.drawer-slot');
      for (const slot of allSlots) {
        const active = slot === slotEl;
        slot.classList.toggle('is-active', active);
        slot.setAttribute('aria-pressed', String(active));
      }
    }

    eventBus.emit(EVENTS.DRAWER_ITEM_SELECTED, {
      itemType,
      itemData: item
    });
  }

  /**
   * Chặn lan truyền sự kiện chuột/cuộn/phím trên vùng ngăn kéo để không ảnh hưởng canvas 3D.
   * Chủ ý KHÔNG chặn pointerup/pointercancel/pointermove để không làm kẹt khóa camera khi kéo thả.
   */
  _blockSceneInput() {
    if (!this.drawerEl) return;
    this.drawerEl.addEventListener('pointerdown', this._onStopPropagation);
    this.drawerEl.addEventListener('mousedown', this._onStopPropagation);
    this.drawerEl.addEventListener('touchstart', this._onStopPropagation, { passive: true });
    this.drawerEl.addEventListener('wheel', this._onStopPropagation, { passive: true });
    this.drawerEl.addEventListener('dblclick', this._onStopPropagation);
    this.drawerEl.addEventListener('contextmenu', this._onContextMenu);
    this.drawerEl.addEventListener('keydown', this._onDrawerKeyDown);
  }

  /**
   * Gỡ bỏ toàn bộ listener và hủy đăng ký EventBus.
   */
  dispose() {
    this.toggleBtn?.removeEventListener('click', this._onToggleClick);
    this.packBtn?.removeEventListener('click', this._onToggleClick);
    this.tabsEl?.removeEventListener('click', this._onTabClick);
    window.removeEventListener('keydown', this._onWindowKeyDown);

    if (this.drawerEl) {
      this.drawerEl.removeEventListener('pointerdown', this._onStopPropagation);
      this.drawerEl.removeEventListener('mousedown', this._onStopPropagation);
      this.drawerEl.removeEventListener('touchstart', this._onStopPropagation);
      this.drawerEl.removeEventListener('wheel', this._onStopPropagation);
      this.drawerEl.removeEventListener('dblclick', this._onStopPropagation);
      this.drawerEl.removeEventListener('contextmenu', this._onContextMenu);
      this.drawerEl.removeEventListener('keydown', this._onDrawerKeyDown);
    }

    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.unsubscribers = [];
  }
}

export default DrawerView;
