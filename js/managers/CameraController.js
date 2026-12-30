/**
 * KIRAPACK - CameraController
 * Smoothly interpolates (exponential lerp) the Three.js PerspectiveCamera
 * between APP_STATES presets in response to EventBus events,
 * and supports clamped mouse-wheel zoom in interactive states.
 */

import * as THREE from 'three';
import { APP_STATES, EVENTS } from '../core/Constants.js';
import eventBus from '../core/EventBus.js';

const CAMERA_PRESETS = Object.freeze({
  [APP_STATES.LOADING]: {
    position: new THREE.Vector3(2.6, 1.6, 4.2),
    target: new THREE.Vector3(0, -0.4, 0)
  },
  [APP_STATES.WELCOME]: {
    position: new THREE.Vector3(2.6, 1.6, 4.2),
    target: new THREE.Vector3(0, -0.4, 0)
  },
  [APP_STATES.PACKING]: {
    position: new THREE.Vector3(0, 1.9, 3.1),
    target: new THREE.Vector3(0, -0.15, 0)
  },
  [APP_STATES.DECORATING]: {
    position: new THREE.Vector3(0, 1.2, 4.4),
    target: new THREE.Vector3(0, 0.3, -0.5)
  }
});

const ZOOMABLE_STATES = new Set([APP_STATES.PACKING, APP_STATES.DECORATING]);
const TRANSITION_EPSILON = 0.03;

export class CameraController {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {HTMLElement|null} [domElement=null]
   * @param {{ lerpSpeed?: number, minDistance?: number, maxDistance?: number, zoomSensitivity?: number }} [options]
   */
  constructor(
    camera,
    domElement = null,
    { lerpSpeed = 4.5, minDistance = 1.6, maxDistance = 6.0, zoomSensitivity = 0.0012 } = {}
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.lerpSpeed = lerpSpeed;
    this.minDistance = minDistance;
    this.maxDistance = maxDistance;
    this.zoomSensitivity = zoomSensitivity;

    this.currentState = APP_STATES.WELCOME;
    this.currentTarget = new THREE.Vector3();
    this.desiredPosition = new THREE.Vector3();
    this.desiredTarget = new THREE.Vector3();
    this.viewDirection = new THREE.Vector3();
    this.desiredDistance = 0;
    this.isTransitioning = false;

    this.applyPreset(CAMERA_PRESETS[APP_STATES.WELCOME]);
    this.currentTarget.copy(this.desiredTarget);
    this.camera.position.copy(this.desiredPosition);
    this.camera.lookAt(this.currentTarget);

    this._onWheel = (event) => this.handleWheel(event);
    if (this.domElement) {
      this.domElement.addEventListener('wheel', this._onWheel, { passive: false });
    }

    this.unsubscribers = [
      eventBus.on(EVENTS.START_CLICKED, () => {
        this.transitionTo(APP_STATES.PACKING);
      }),
      eventBus.on(EVENTS.STATE_CHANGED, (payload) => {
        const nextState = payload?.state;
        if (nextState && CAMERA_PRESETS[nextState]) {
          this.transitionTo(nextState);
        }
      })
    ];
  }

  /**
   * Apply a camera preset, storing normalized view direction and distance.
   * @param {{ position: THREE.Vector3, target: THREE.Vector3 }} preset
   */
  applyPreset(preset) {
    this.desiredTarget.copy(preset.target);
    const offset = preset.position.clone().sub(preset.target);
    this.desiredDistance = offset.length();
    this.viewDirection.copy(offset).normalize();
    this.updateDesiredPosition();
  }

  /**
   * Recompute desiredPosition from desiredTarget, viewDirection, and desiredDistance.
   */
  updateDesiredPosition() {
    this.desiredPosition
      .copy(this.desiredTarget)
      .addScaledVector(this.viewDirection, this.desiredDistance);
  }

  /**
   * Handle mouse-wheel zoom in zoomable states when not transitioning.
   * @param {WheelEvent} event
   */
  handleWheel(event) {
    if (!ZOOMABLE_STATES.has(this.currentState) || this.isTransitioning) return;
    event.preventDefault();

    let deltaY = event.deltaY;
    if (event.deltaMode === 1) deltaY *= 16; // lines
    else if (event.deltaMode === 2) deltaY *= 400; // pages

    const factor = Math.exp(deltaY * this.zoomSensitivity);
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance * factor,
      this.minDistance,
      this.maxDistance
    );
    this.updateDesiredPosition();
  }

  /**
   * Set the desired camera position and look-at target for a given APP_STATE.
   * @param {string} state
   */
  transitionTo(state) {
    const preset = CAMERA_PRESETS[state];
    if (!preset) return;
    this.currentState = state;
    this.applyPreset(preset);
    this.isTransitioning = true;
  }

  /**
   * Advance camera interpolation; frame-rate independent exponential smoothing.
   * @param {number} delta Seconds elapsed since previous frame.
   */
  update(delta) {
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const alpha = 1 - Math.exp(-this.lerpSpeed * dt);
    this.camera.position.lerp(this.desiredPosition, alpha);
    this.currentTarget.lerp(this.desiredTarget, alpha);
    this.camera.lookAt(this.currentTarget);

    if (
      this.isTransitioning &&
      this.camera.position.distanceTo(this.desiredPosition) < TRANSITION_EPSILON &&
      this.currentTarget.distanceTo(this.desiredTarget) < TRANSITION_EPSILON
    ) {
      this.isTransitioning = false;
    }
  }

  /**
   * Remove EventBus and DOM listeners.
   */
  dispose() {
    if (this.domElement) {
      this.domElement.removeEventListener('wheel', this._onWheel);
    }
    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.unsubscribers = [];
  }
}

export default CameraController;
