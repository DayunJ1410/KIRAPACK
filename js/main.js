/**
 * KIRAPACK - Main Entry Point
 * Coordinates 3D scene bootstrap, loading flow, audio unlock,
 * 1-Click transition between WELCOME and PACKING states via EventBus,
 * and minimal DragDropManager wiring for testing the 3D packing system.
 */

import { APP_STATES, EVENTS, ITEM_TYPES } from './core/Constants.js';
import eventBus from './core/EventBus.js';
import DragDropManager from './managers/DragDropManager.js';
import SceneManager from './managers/SceneManager.js';
import DrawerView from './ui/DrawerView.js';

const DESK_MODEL_PATH = 'assets/model/desk.glb';
const ITEMS_CATALOG_PATH = 'data/itemsCatalog.json';
const WELCOME_FADE_FALLBACK_MS = 600;

// =============================================================================
// BẢNG THÔNG SỐ CÓ THỂ TỰ TINH CHỈNH (TUNABLE TEST SPAWN CONFIG)
// =============================================================================
const PACKING_TEST_CONFIG = Object.freeze({
  // [TUNABLE] Vị trí spawn mặc định của Photocard mẫu trên mặt bàn (x: trái/phải, z: xa/gần)
  DEFAULT_CARD_POS: Object.freeze({ x: 0, z: 0 }),
  // [TUNABLE] Vị trí spawn Sleeve rời khi bấm khay Sleeve bên phải bàn
  SLEEVE_SPAWN_POS: Object.freeze({ x: 0.78, z: -0.05 }),
  // [TUNABLE] Vị trí spawn Toploader rời khi bấm khay Toploader bên phải bàn
  TOPLOADER_SPAWN_POS: Object.freeze({ x: 0.82, z: 0.12 }),
  // [TUNABLE] Vị trí spawn Sticker mẫu khi nhấn phím S
  STICKER_SPAWN_POS: Object.freeze({ x: -0.68, z: 0.08 }),
  // [TUNABLE] Các mẫu sticker thử nghiệm (tạo bằng CanvasTexture pastel trong MerchPackage)
  TEST_STICKER_VARIANTS: Object.freeze(['star', 'heart', 'sparkle'])
});

let sceneManager = null;
let dragDropManager = null;
let drawerView = null;
let audioContext = null;
let currentState = APP_STATES.LOADING;
let isTransitioning = false;

let itemsCatalog = null;
let sleeveCycleIndex = 0;
let toploaderCycleIndex = 0;
let stickerCycleIndex = 0;

/**
 * Update the app stage data-mode attribute and broadcast state change.
 * @param {HTMLElement} appStage
 * @param {string} nextState
 */
function setAppMode(appStage, nextState) {
  currentState = nextState;
  appStage.dataset.mode = nextState;
  eventBus.emit(EVENTS.STATE_CHANGED, { state: nextState });
}

/**
 * Unlock/resume Web Audio API AudioContext on user gesture (if supported).
 */
function unlockAudioContext() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!audioContext) {
      audioContext = new AudioCtx();
      window.__kiraAudioContext = audioContext;
    }

    if (audioContext.state === 'suspended') {
      audioContext.resume().catch(() => {});
    }
  } catch (error) {
    console.warn('[main] Could not unlock AudioContext:', error);
  }
}

/**
 * Chuẩn bị catalog cho Ngăn kéo: nếu stickers trong itemsCatalog.json đang rỗng,
 * bổ sung 3 sticker thử nghiệm từ PACKING_TEST_CONFIG để dùng được ngay tab Sticker.
 * @param {object|null} catalog
 * @returns {object|null}
 */
function buildDrawerCatalog(catalog) {
  if (!catalog) return null;
  const hasStickers = Array.isArray(catalog.stickers) && catalog.stickers.length > 0;
  const stickers = hasStickers
    ? catalog.stickers
    : PACKING_TEST_CONFIG.TEST_STICKER_VARIANTS.map((variant) => ({
        id: `test_sticker_${variant}`,
        name: `Kira ${variant} Sticker`,
        type: ITEM_TYPES.STICKER,
        image: null,
        variant
      }));
  return { ...catalog, stickers };
}

/**
 * Load items catalog JSON safely.
 * @returns {Promise<object|null>}
 */
async function loadItemsCatalog() {
  try {
    const response = await fetch(ITEMS_CATALOG_PATH);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const text = await response.text();
    itemsCatalog = JSON.parse(text);
    return itemsCatalog;
  } catch (error) {
    console.error('[main] Failed to load itemsCatalog.json:', error);
    return null;
  }
}

/**
 * Ensure a sample photocard is placed on the desk when entering PACKING mode.
 */
function ensureSamplePhotocard() {
  if (!dragDropManager || dragDropManager.getActivePackage()) return;
  const sampleCard = itemsCatalog?.photocards?.[0];
  if (!sampleCard) return;
  dragDropManager.spawnPackage(sampleCard, PACKING_TEST_CONFIG.DEFAULT_CARD_POS);
}

/**
 * Safely update text inside a quick tray label without innerHTML.
 * @param {HTMLElement|null} trayEl
 * @param {string} text
 */
function setTrayLabel(trayEl, text) {
  if (!trayEl) return;
  const label = trayEl.querySelector('span');
  if (label) {
    label.textContent = text;
  } else {
    trayEl.textContent = text;
  }
}

/**
 * Cycle and return next sleeve / toploader item from catalog.
 * @param {'sleeves'|'toploaders'} key
 * @returns {object|null}
 */
function pickNextAccessory(key) {
  const list = itemsCatalog?.[key];
  if (!Array.isArray(list) || list.length === 0) return null;
  if (key === 'sleeves') {
    const item = list[sleeveCycleIndex % list.length];
    sleeveCycleIndex += 1;
    return item;
  }
  const item = list[toploaderCycleIndex % list.length];
  toploaderCycleIndex += 1;
  return item;
}

/**
 * Build a minimal procedural sticker item for quick drag-and-stick testing.
 * @returns {object}
 */
function pickNextTestSticker() {
  const variants = PACKING_TEST_CONFIG.TEST_STICKER_VARIANTS;
  const variant = variants[stickerCycleIndex % variants.length];
  stickerCycleIndex += 1;
  return {
    id: `test_sticker_${variant}_${stickerCycleIndex}`,
    name: `Kira ${variant} Sticker`,
    type: ITEM_TYPES.STICKER,
    image: null,
    variant
  };
}

/**
 * Bind quick tray buttons (#tray-sleeve, #tray-toploader) and keyboard shortcuts
 * to test Y-axis slide insertion, 180° flip, flat reset, and sticker placement.
 * @param {object} dom
 */
function bindPackingTestControls(dom) {
  if (dom.traySleeve) {
    dom.traySleeve.addEventListener('click', () => {
      if (currentState !== APP_STATES.PACKING || !dragDropManager) return;
      const sleeve = pickNextAccessory('sleeves');
      if (!sleeve) return;
      dragDropManager.clearLooseItemsByType(ITEM_TYPES.SLEEVE);
      dragDropManager.spawnLooseItem(sleeve, PACKING_TEST_CONFIG.SLEEVE_SPAWN_POS);
      setTrayLabel(dom.traySleeve, `Sleeve (${sleeve.materialType})`);
    });
  }

  if (dom.trayToploader) {
    dom.trayToploader.addEventListener('click', () => {
      if (currentState !== APP_STATES.PACKING || !dragDropManager) return;
      const toploader = pickNextAccessory('toploaders');
      if (!toploader) return;
      dragDropManager.clearLooseItemsByType(ITEM_TYPES.TOPLOADER);
      dragDropManager.spawnLooseItem(toploader, PACKING_TEST_CONFIG.TOPLOADER_SPAWN_POS);
      setTrayLabel(dom.trayToploader, `Toploader (${toploader.materialType})`);
    });
  }

  window.addEventListener('keydown', (event) => {
    if (currentState !== APP_STATES.PACKING || !dragDropManager) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) {
      return;
    }

    const activePkg = dragDropManager.getActivePackage();
    switch (event.code) {
      case 'KeyF':
        activePkg?.flip();
        break;
      case 'KeyR':
        activePkg?.resetFlat();
        break;
      case 'KeyS':
        dragDropManager.clearLooseItemsByType(ITEM_TYPES.STICKER);
        dragDropManager.spawnLooseItem(pickNextTestSticker(), PACKING_TEST_CONFIG.STICKER_SPAWN_POS);
        break;
      case 'Digit1': {
        const sleeve = pickNextAccessory('sleeves');
        if (sleeve && activePkg?.attachSleeve(sleeve)) {
          setTrayLabel(dom.traySleeve, `Sleeve (${sleeve.materialType})`);
        }
        break;
      }
      case 'Digit2': {
        const toploader = pickNextAccessory('toploaders');
        if (toploader && activePkg?.attachToploader(toploader)) {
          setTrayLabel(dom.trayToploader, `Toploader (${toploader.materialType})`);
        }
        break;
      }
      default:
        break;
    }
  });
}

/**
 * Fade out Welcome Overlay and hide it once CSS transition finishes.
 * @param {HTMLElement} welcomeOverlay
 * @param {() => void} [onComplete]
 */
function hideWelcomeOverlay(welcomeOverlay, onComplete) {
  let finished = false;
  const finalize = () => {
    if (finished) return;
    finished = true;
    welcomeOverlay.removeEventListener('transitionend', onTransitionEnd);
    clearTimeout(fallbackTimer);
    welcomeOverlay.classList.add('hidden');
    welcomeOverlay.classList.remove('is-fading-out');
    if (onComplete) onComplete();
  };

  const onTransitionEnd = (event) => {
    if (event.target === welcomeOverlay && event.propertyName === 'opacity') {
      finalize();
    }
  };

  welcomeOverlay.addEventListener('transitionend', onTransitionEnd);
  const fallbackTimer = setTimeout(finalize, WELCOME_FADE_FALLBACK_MS);

  // Trigger reflow so transition reliably runs
  void welcomeOverlay.offsetWidth;
  welcomeOverlay.classList.add('is-fading-out');
}

/**
 * Reveal Welcome Overlay.
 * @param {HTMLElement} welcomeOverlay
 */
function showWelcomeOverlay(welcomeOverlay) {
  welcomeOverlay.classList.remove('hidden', 'is-fading-out');
}

/**
 * Handle ASSETS_LOADED: hide loading status, enable START, enter WELCOME mode.
 * @param {object} dom
 */
function handleAssetsLoaded(dom) {
  dom.loadingStatus.classList.add('hidden');
  dom.startBtn.classList.remove('hidden');
  dom.startBtn.disabled = false;
  setAppMode(dom.appStage, APP_STATES.WELCOME);
}

/**
 * Handle START button click: unlock audio, emit START_CLICKED,
 * fade Welcome Overlay, reveal HUD, and transition into PACKING mode.
 * @param {object} dom
 */
function handleStartClick(dom) {
  if (isTransitioning || currentState !== APP_STATES.WELCOME) return;
  isTransitioning = true;

  unlockAudioContext();
  eventBus.emit(EVENTS.START_CLICKED, {
    from: currentState,
    to: APP_STATES.PACKING
  });

  dom.hudLayer.classList.remove('hidden');
  setAppMode(dom.appStage, APP_STATES.PACKING);

  hideWelcomeOverlay(dom.welcomeOverlay, () => {
    isTransitioning = false;
  });
}

/**
 * Handle Home button click inside HUD to return smoothly to WELCOME.
 * @param {object} dom
 */
function handleBackWelcomeClick(dom) {
  if (isTransitioning || currentState === APP_STATES.WELCOME || currentState === APP_STATES.LOADING) {
    return;
  }
  dom.hudLayer.classList.add('hidden');
  showWelcomeOverlay(dom.welcomeOverlay);
  setAppMode(dom.appStage, APP_STATES.WELCOME);
}

/**
 * Initialize DOM bindings, EventBus listeners, 3D SceneManager, DragDropManager, and desk loading.
 */
function bootstrap() {
  const dom = {
    appStage: document.getElementById('app-stage'),
    canvasLayer: document.getElementById('canvas-3d-layer'),
    canvas: document.getElementById('three-canvas'),
    welcomeOverlay: document.getElementById('welcome-overlay'),
    loadingStatus: document.getElementById('welcome-loading-status'),
    startBtn: document.getElementById('btn-start-game'),
    hudLayer: document.getElementById('hud-2d-layer'),
    backWelcomeBtn: document.getElementById('btn-back-welcome'),
    traySleeve: document.getElementById('tray-sleeve'),
    trayToploader: document.getElementById('tray-toploader'),
    drawer: document.getElementById('inventory-drawer'),
    drawerToggle: document.getElementById('btn-toggle-drawer'),
    packBtn: document.getElementById('btn-mode-pack'),
    drawerTabs: document.getElementById('drawer-tabs'),
    drawerGrid: document.getElementById('drawer-grid')
  };

  if (!dom.appStage || !dom.canvasLayer || !dom.canvas) {
    console.error('[main] Missing required stage or canvas elements.');
    return;
  }

  dom.appStage.dataset.mode = APP_STATES.LOADING;
  if (dom.loadingStatus) {
    dom.loadingStatus.textContent = 'Đang dọn bàn...';
  }

  eventBus.on(EVENTS.ASSETS_LOADED, () => handleAssetsLoaded(dom));
  eventBus.on(EVENTS.STATE_CHANGED, (payload) => {
    if (payload?.state === APP_STATES.PACKING) {
      ensureSamplePhotocard();
    }
  });

  if (dom.startBtn) {
    dom.startBtn.addEventListener('click', () => handleStartClick(dom));
  }

  if (dom.backWelcomeBtn) {
    dom.backWelcomeBtn.addEventListener('click', () => handleBackWelcomeClick(dom));
  }

  sceneManager = new SceneManager(dom.canvas, dom.canvasLayer);
  dragDropManager = new DragDropManager(
    sceneManager.scene,
    sceneManager.camera,
    dom.canvas,
    sceneManager.cameraController
  );
  sceneManager.addUpdateCallback((delta) => dragDropManager.update(delta));
  sceneManager.start();

  if (dom.drawer && dom.drawerGrid) {
    drawerView = new DrawerView({
      drawerEl: dom.drawer,
      toggleBtn: dom.drawerToggle,
      packBtn: dom.packBtn,
      tabsEl: dom.drawerTabs,
      gridEl: dom.drawerGrid
    });
  }

  bindPackingTestControls(dom);

  loadItemsCatalog().then(() => {
    dragDropManager?.setDefaultCardData(itemsCatalog?.photocards?.[0] ?? null);
    drawerView?.setCatalog(buildDrawerCatalog(itemsCatalog) ?? {});
    if (currentState === APP_STATES.PACKING) {
      ensureSamplePhotocard();
    }
  });

  sceneManager.loadDeskModel(DESK_MODEL_PATH).catch(() => {
    if (dom.loadingStatus) {
      dom.loadingStatus.textContent = 'Không thể tải bàn 3D. Vui lòng thử tải lại trang.';
    }
  });

  window.addEventListener('beforeunload', () => {
    drawerView?.dispose();
    dragDropManager?.dispose();
    sceneManager?.dispose();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
