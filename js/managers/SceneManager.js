/**
 * KIRAPACK - SceneManager
 * Manages the Three.js scene, warm pastel lighting, studio backdrop,
 * 3D desk GLB loading, resize handling, and render loop.
 * Does NOT touch any HUD DOM outside #canvas-3d-layer / #three-canvas.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EVENTS, PLACEMENT_SURFACES } from '../core/Constants.js';
import eventBus from '../core/EventBus.js';
import CameraController from './CameraController.js';

const STUDIO_BG_COLOR = 0xf6eeff;
const TARGET_DESK_WIDTH = 3.2;
const WALL_WIDTH = 16;
const WALL_HEIGHT = 8;
const WALL_BACK_OFFSET = 0.005;
const BASE_FOV = 42;
const MAX_FOV = 65;
const REFERENCE_ASPECT = 16 / 9;

export class SceneManager {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} container
   */
  constructor(canvas, container) {
    if (!canvas || !container) {
      throw new Error('SceneManager requires valid canvas and container elements.');
    }

    this.canvas = canvas;
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(STUDIO_BG_COLOR);
    this.scene.fog = new THREE.Fog(STUDIO_BG_COLOR, 9, 20);

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, REFERENCE_ASPECT, 0.1, 50);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.cameraController = new CameraController(this.camera, this.canvas);
    this.clock = new THREE.Clock();
    this.deskModel = null;
    this.wallMesh = null;
    this.floorMesh = null;
    this.rafId = null;
    this.isRunning = false;
    /** @type {Set<(delta: number) => void>} */
    this.updateCallbacks = new Set();

    this.setupLighting();
    this.setupStudioBackdrop();
    this.handleResize();

    this._onResize = () => this.handleResize();
    window.addEventListener('resize', this._onResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    } else {
      this.resizeObserver = null;
    }
  }

  /**
   * Configure warm pastel studio lighting aligned with rules.md palette.
   */
  setupLighting() {
    const hemiLight = new THREE.HemisphereLight(0xfff9f0, 0xffd1e1, 1.05);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.35);
    keyLight.position.set(2.8, 4.6, 3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -3;
    keyLight.shadow.camera.right = 3;
    keyLight.shadow.camera.top = 3;
    keyLight.shadow.camera.bottom = -3;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xc8e4ff, 0.55);
    fillLight.position.set(-3.2, 2.5, 1.8);
    this.scene.add(fillLight);

    const rimLight = new THREE.PointLight(0xffd1e1, 0.6, 8);
    rimLight.position.set(0, 2.2, -1.2);
    this.scene.add(rimLight);
  }

  /**
   * Create soft pastel wall and floor planes framing the 3D desk.
   */
  setupStudioBackdrop() {
    const wallGeo = new THREE.PlaneGeometry(WALL_WIDTH, WALL_HEIGHT);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xfef4fa,
      roughness: 0.92,
      metalness: 0.0
    });
    this.wallMesh = new THREE.Mesh(wallGeo, wallMat);
    this.wallMesh.name = 'wall_surface';
    this.wallMesh.userData.surface = PLACEMENT_SURFACES.WALL;
    this.wallMesh.position.set(0, 1.8, -0.95);
    this.wallMesh.receiveShadow = true;
    this.scene.add(this.wallMesh);

    const floorGeo = new THREE.PlaneGeometry(16, 16);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xeee5fa,
      roughness: 0.95,
      metalness: 0.0
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.set(0, -1.56, 0);
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);
  }

  /**
   * Position wall_surface flush against the back edge of the normalized desk.
   * @param {THREE.Box3} deskBounds
   */
  alignWallToDesk(deskBounds) {
    if (!this.wallMesh || !deskBounds) return;
    const centerX = (deskBounds.min.x + deskBounds.max.x) * 0.5;
    this.wallMesh.position.set(
      centerX,
      deskBounds.min.y + WALL_HEIGHT * 0.5,
      deskBounds.min.z - WALL_BACK_OFFSET
    );
    this.wallMesh.updateMatrixWorld(true);
  }

  /**
   * Return the 3D wall surface mesh for Raycaster placement.
   * @returns {THREE.Mesh|null}
   */
  getWallSurface() {
    return this.wallMesh;
  }

  /**
   * Load and normalize the 3D desk GLB model, placing tabletop top at y = 0.
   * Emits EVENTS.ASSETS_LOADED via EventBus when ready.
   * @param {string} [modelPath='assets/model/desk.glb']
   * @returns {Promise<THREE.Group>}
   */
  loadDeskModel(modelPath = 'assets/model/desk.glb') {
    const loader = new GLTFLoader();

    return new Promise((resolve, reject) => {
      loader.load(
        modelPath,
        (gltf) => {
          const model = gltf.scene;

          const initialBox = new THREE.Box3().setFromObject(model);
          const initialSize = initialBox.getSize(new THREE.Vector3());
          const scale = initialSize.x > 0 ? TARGET_DESK_WIDTH / initialSize.x : 1;
          model.scale.setScalar(scale);
          model.updateMatrixWorld(true);

          const scaledBox = new THREE.Box3().setFromObject(model);
          const center = scaledBox.getCenter(new THREE.Vector3());
          model.position.x -= center.x;
          model.position.z -= center.z;
          model.position.y -= scaledBox.max.y;
          model.updateMatrixWorld(true);

          const finalBox = new THREE.Box3().setFromObject(model);
          if (this.floorMesh) {
            this.floorMesh.position.y = finalBox.min.y;
          }
          this.alignWallToDesk(finalBox);

          model.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });

          this.scene.add(model);
          this.deskModel = model;

          eventBus.emit(EVENTS.ASSETS_LOADED, {
            modelPath,
            deskBounds: finalBox,
            wallSurface: this.wallMesh
          });

          resolve(model);
        },
        undefined,
        (error) => {
          console.error('[SceneManager] Failed to load desk model:', error);
          reject(error);
        }
      );
    });
  }

  /**
   * Resize camera and renderer strictly to #canvas-3d-layer bounds.
   */
  handleResize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    const aspect = width / height;
    this.camera.aspect = aspect;
    if (aspect < REFERENCE_ASPECT) {
      const baseHalf = THREE.MathUtils.degToRad(BASE_FOV / 2);
      const horizHalf = Math.atan(Math.tan(baseHalf) * REFERENCE_ASPECT);
      const neededFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(horizHalf) / aspect));
      this.camera.fov = Math.min(neededFov, MAX_FOV);
    } else {
      this.camera.fov = BASE_FOV;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
  }

  /**
   * Register a per-frame update callback executed before rendering.
   * Returns an unsubscribe function.
   * @param {(delta: number) => void} callback
   * @returns {() => void}
   */
  addUpdateCallback(callback) {
    if (typeof callback !== 'function') return () => {};
    this.updateCallbacks.add(callback);
    return () => this.removeUpdateCallback(callback);
  }

  /**
   * Unregister a per-frame update callback.
   * @param {(delta: number) => void} callback
   */
  removeUpdateCallback(callback) {
    this.updateCallbacks.delete(callback);
  }

  /**
   * Start the render loop.
   */
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.clock.getDelta();
    const tick = () => {
      if (!this.isRunning) return;
      this.rafId = requestAnimationFrame(tick);
      const delta = this.clock.getDelta();
      this.cameraController.update(delta);
      for (const cb of this.updateCallbacks) {
        cb(delta);
      }
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  /**
   * Stop the render loop.
   */
  stop() {
    this.isRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * Clean up listeners, GPU resources, and renderer.
   */
  dispose() {
    this.stop();
    this.updateCallbacks.clear();
    window.removeEventListener('resize', this._onResize);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.cameraController.dispose();

    this.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of materials) {
          if (!mat) continue;
          for (const key of Object.keys(mat)) {
            const value = mat[key];
            if (value && value.isTexture) {
              value.dispose();
            }
          }
          mat.dispose();
        }
      }
    });

    this.renderer.dispose();
  }
}

export default SceneManager;
