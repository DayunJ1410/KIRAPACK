/**
 * KIRAPACK - CameraController
 * Smoothly interpolates (exponential lerp) the Three.js PerspectiveCamera
 * between APP_STATES presets in response to EventBus events, and integrates
 * OrbitControls with damping, zoom limits, narrow angle locks, left-button
 * orbit, right-button vertical pan (releasable for STT 8), and target bounds.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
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

const INTERACTIVE_STATES = new Set([APP_STATES.PACKING, APP_STATES.DECORATING]);
const TRANSITION_EPSILON = 0.025;

// Angle locks: keep camera gently angled (±22.5° horizontal, 40°–82° vertical)
// in front of wall_surface and above desk level
const MIN_AZIMUTH_ANGLE = -Math.PI / 8;
const MAX_AZIMUTH_ANGLE = Math.PI / 8;
const MIN_POLAR_ANGLE = THREE.MathUtils.degToRad(40);
const MAX_POLAR_ANGLE = THREE.MathUtils.degToRad(82);

// Target clamping box around the center of the normalized desk
const TARGET_MIN = new THREE.Vector3(-0.9, -0.35, -0.55);
const TARGET_MAX = new THREE.Vector3(0.9, 0.75, 0.45);

const DEFAULT_WALL_Z = -0.805;
const WALL_CLEARANCE = 0.3;
const MIN_CAMERA_Y = 0.15;

export class CameraController {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {HTMLElement|null} [domElement=null]
   * @param {{ lerpSpeed?: number, minDistance?: number, maxDistance?: number }} [options]
   */
  constructor(
    camera,
    domElement = null,
    { lerpSpeed = 4.5, minDistance = 1.6, maxDistance = 6.0 } = {}
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.lerpSpeed = lerpSpeed;
    this.minDistance = minDistance;
    this.maxDistance = maxDistance;

    this.currentState = APP_STATES.LOADING;
    this.currentTarget = new THREE.Vector3();
    this.desiredPosition = new THREE.Vector3();
    this.desiredTarget = new THREE.Vector3();
    this.wallZ = DEFAULT_WALL_Z;
    this.isTransitioning = false;
    this.interactionLocked = false;
    this.rightButtonCamera = true;
    this.controls = null;

    this._prevTarget = new THREE.Vector3();
    this._targetDelta = new THREE.Vector3();
    this._panPrevTarget = new THREE.Vector3();

    const initialPreset = CAMERA_PRESETS[APP_STATES.WELCOME];
    this.desiredPosition.copy(initialPreset.position);
    this.desiredTarget.copy(initialPreset.target);
    this.currentTarget.copy(initialPreset.target);
    this.camera.position.copy(initialPreset.position);
    this.camera.lookAt(this.currentTarget);

    this._onContextMenu = (event) => event.preventDefault();
    if (this.domElement) {
      this.domElement.addEventListener('contextmenu', this._onContextMenu);
    }

    this.setupOrbitControls();

    this.unsubscribers = [
      eventBus.on(EVENTS.ASSETS_LOADED, (payload) => {
        if (payload?.wallSurface?.position?.z !== undefined) {
          this.wallZ = payload.wallSurface.position.z;
        } else if (payload?.deskBounds?.min?.z !== undefined) {
          this.wallZ = payload.deskBounds.min.z;
        }
      }),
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
   * Initialize OrbitControls with damping, zoom limits, and angle locks.
   * Disabled by default during LOADING / WELCOME.
   */
  setupOrbitControls() {
    if (!this.domElement) {
      this.controls = null;
      return;
    }

    const controls = new OrbitControls(this.camera, this.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;

    controls.enableRotate = true;
    controls.rotateSpeed = 0.65;

    controls.enableZoom = true;
    controls.zoomSpeed = 0.85;

    controls.enablePan = true;
    controls.panSpeed = 0.6;
    controls.screenSpacePanning = true;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: this.rightButtonCamera ? THREE.MOUSE.PAN : null
    };
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN
    };

    controls.minDistance = this.minDistance;
    controls.maxDistance = this.maxDistance;

    controls.minAzimuthAngle = MIN_AZIMUTH_ANGLE;
    controls.maxAzimuthAngle = MAX_AZIMUTH_ANGLE;
    controls.minPolarAngle = MIN_POLAR_ANGLE;
    controls.maxPolarAngle = MAX_POLAR_ANGLE;

    controls.target.copy(this.currentTarget);
    controls.enabled = false;
    controls.update();

    this.controls = controls;
  }

  /**
   * Enable OrbitControls only in interactive states when not transitioning or locked.
   */
  refreshControlsEnabled() {
    if (!this.controls) return;
    this.controls.enabled =
      INTERACTIVE_STATES.has(this.currentState) &&
      !this.isTransitioning &&
      !this.interactionLocked;
  }

  /**
   * Temporarily lock or unlock OrbitControls (hook for STT 8 drag/rotate).
   * @param {boolean} enabled
   */
  setInteractionEnabled(enabled) {
    this.interactionLocked = !enabled;
    this.refreshControlsEnabled();
  }

  /**
   * Check whether OrbitControls interaction is currently active.
   * @returns {boolean}
   */
  isInteractionEnabled() {
    return !this.interactionLocked && Boolean(this.controls?.enabled);
  }

  /**
   * Enable or release the right mouse button (vertical pan) so STT 8 can bind
   * it to 360° card rotation.
   * @param {boolean} enabled
   */
  setRightButtonCameraEnabled(enabled) {
    this.rightButtonCamera = Boolean(enabled);
    if (this.controls) {
      this.controls.mouseButtons = {
        ...this.controls.mouseButtons,
        RIGHT: this.rightButtonCamera ? THREE.MOUSE.PAN : null
      };
    }
  }

  /**
   * Set the desired camera position and look-at target for a given APP_STATE.
   * Disables OrbitControls until the lerp transition completes.
   * @param {string} state
   */
  transitionTo(state) {
    const preset = CAMERA_PRESETS[state];
    if (!preset) return;
    if (this.currentState === state && this.isTransitioning) return;

    this.currentState = state;
    this.desiredPosition.copy(preset.position);
    this.desiredTarget.copy(preset.target);
    this.isTransitioning = true;

    this.refreshControlsEnabled();
  }

  /**
   * Synchronize OrbitControls cleanly once a lerp transition reaches its target,
   * flushing residual damping deltas to prevent frame jumps.
   */
  syncControlsAfterTransition() {
    this.camera.position.copy(this.desiredPosition);
    this.currentTarget.copy(this.desiredTarget);
    this.camera.lookAt(this.currentTarget);
    this.isTransitioning = false;

    if (this.controls) {
      this.controls.target.copy(this.currentTarget);
      const prevDamping = this.controls.enableDamping;
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = prevDamping;
      this.refreshControlsEnabled();
    }
  }

  /**
   * Restrict right-button panning to world-vertical movement only:
   * cancel any X/Z drift of the target and shift the camera by the same correction.
   */
  constrainPanToVertical() {
    if (!this.controls) return;
    const target = this.controls.target;
    const dx = this._panPrevTarget.x - target.x;
    const dz = this._panPrevTarget.z - target.z;
    if (dx !== 0 || dz !== 0) {
      target.x += dx;
      target.z += dz;
      this.camera.position.x += dx;
      this.camera.position.z += dz;
    }
  }

  /**
   * Clamp OrbitControls target within the desk bounding box and keep
   * the camera in front of wall_surface and above desk level.
   */
  clampControlsBounds() {
    if (!this.controls) return;

    this._prevTarget.copy(this.controls.target);
    this.controls.target.clamp(TARGET_MIN, TARGET_MAX);
    this._targetDelta.subVectors(this.controls.target, this._prevTarget);

    if (this._targetDelta.lengthSq() > 0) {
      this.camera.position.add(this._targetDelta);
    }

    const minZ = this.wallZ + WALL_CLEARANCE;
    if (this.camera.position.z < minZ) {
      this.camera.position.z = minZ;
    }
    if (this.camera.position.y < MIN_CAMERA_Y) {
      this.camera.position.y = MIN_CAMERA_Y;
    }

    this.currentTarget.copy(this.controls.target);
  }

  /**
   * Advance transition lerp or damped OrbitControls update.
   * @param {number} delta Seconds elapsed since previous frame.
   */
  update(delta) {
    if (this.isTransitioning) {
      const dt = Math.min(Math.max(delta, 0), 0.1);
      const alpha = 1 - Math.exp(-this.lerpSpeed * dt);
      this.camera.position.lerp(this.desiredPosition, alpha);
      this.currentTarget.lerp(this.desiredTarget, alpha);
      this.camera.lookAt(this.currentTarget);

      if (
        this.camera.position.distanceTo(this.desiredPosition) < TRANSITION_EPSILON &&
        this.currentTarget.distanceTo(this.desiredTarget) < TRANSITION_EPSILON
      ) {
        this.syncControlsAfterTransition();
      }
      return;
    }

    if (this.controls && this.controls.enabled) {
      this._panPrevTarget.copy(this.controls.target);
      this.controls.update();
      this.constrainPanToVertical();
      this.clampControlsBounds();
    }
  }

  /**
   * Dispose OrbitControls and remove EventBus listeners.
   */
  dispose() {
    if (this.domElement) {
      this.domElement.removeEventListener('contextmenu', this._onContextMenu);
    }
    if (this.controls) {
      this.controls.dispose();
      this.controls = null;
    }
    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.unsubscribers = [];
  }
}

export default CameraController;
