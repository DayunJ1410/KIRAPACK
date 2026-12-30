/**
 * KIRAPACK - Main Entry Point
 * Coordinates 3D scene bootstrap, loading flow, audio unlock,
 * and 1-Click transition between WELCOME and PACKING states via EventBus.
 */

import { APP_STATES, EVENTS } from './core/Constants.js';
import eventBus from './core/EventBus.js';
import SceneManager from './managers/SceneManager.js';

const DESK_MODEL_PATH = 'assets/model/desk.glb';
const WELCOME_FADE_FALLBACK_MS = 600;

let sceneManager = null;
let audioContext = null;
let currentState = APP_STATES.LOADING;
let isTransitioning = false;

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
 * Initialize DOM bindings, EventBus listeners, 3D SceneManager, and desk loading.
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
    backWelcomeBtn: document.getElementById('btn-back-welcome')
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

  if (dom.startBtn) {
    dom.startBtn.addEventListener('click', () => handleStartClick(dom));
  }

  if (dom.backWelcomeBtn) {
    dom.backWelcomeBtn.addEventListener('click', () => handleBackWelcomeClick(dom));
  }

  sceneManager = new SceneManager(dom.canvas, dom.canvasLayer);
  sceneManager.start();

  sceneManager.loadDeskModel(DESK_MODEL_PATH).catch(() => {
    if (dom.loadingStatus) {
      dom.loadingStatus.textContent = 'Không thể tải bàn 3D. Vui lòng thử tải lại trang.';
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
