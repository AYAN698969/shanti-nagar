/**
 * Renderer + main loop.
 * Fixed 1/60 s simulation step, clamped dt, renderer.setAnimationLoop,
 * pixelRatio cap 1.25 on phones, no MSAA, ACES tone mapping on High only,
 * one directional shadow light, pause on visibilitychange, WebGL
 * context-loss handling (BRIEF sections 8 and 9).
 */
import * as THREE from 'three';

const FIXED_STEP = 1 / 60;
const MAX_DT = 0.1;

export class Engine {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} opts
   * @param {string} [opts.tier] quality tier id ("low" | "med" | "high")
   * @param {object} [opts.quality] resolved tier settings object
   */
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.tier = opts.tier || 'med';
    this.quality = opts.quality || {};
    this.paused = false;
    this._accumulator = 0;
    this._lastTime = 0;
    this._lastFrameAt = 0;
    this._fpsCapMs = 0;
    this._stepCallbacks = [];
    this._frameCallbacks = [];
    this._contextLost = false;
    this._disposed = false;
    this._onVisibility = () => {
      this.paused = document.hidden;
    };
    this._onContextLost = (e) => {
      e.preventDefault();
      this._contextLost = true;
      this.paused = true;
      console.warn('[engine] WebGL context lost; waiting for restore');
    };
    this._onContextRestored = () => {
      this._contextLost = false;
      this.paused = document.hidden;
      console.info('[engine] WebGL context restored');
    };

    const isPhone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
      || (navigator.maxTouchPoints > 0 && window.innerWidth < 1024);
    const prCap = this.quality.pixelRatioCap ?? (isPhone ? 1.25 : 1.5);
    const scale = this.quality.resolutionScale ?? 1;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false, // never MSAA on phone (BRIEF 9)
      powerPreference: 'low-power',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prCap) * scale);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = !!this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = this.quality.toneMapping === 'aces'
      ? THREE.ACESFilmicToneMapping
      : THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 2000);
    this.camera.rotation.order = 'YXZ';

    // One directional shadow light (BRIEF 9).
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = !!this.quality.shadows;
    const shadowSize = this.quality.shadowMapSize || 0;
    if (shadowSize > 0) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      this.sun.shadow.camera.left = -60;
      this.sun.shadow.camera.right = 60;
      this.sun.shadow.camera.top = 60;
      this.sun.shadow.camera.bottom = -60;
      this.sun.shadow.camera.near = 1;
      this.sun.shadow.camera.far = 300;
      this.sun.shadow.bias = -0.0005;
    }
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.scene.add(new THREE.HemisphereLight(0xbfd9ff, 0x8a7a5a, 0.9));

    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibility);
    canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);
  }

  _onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  /**
   * Set the optional frame-rate cap in ms per frame (0 = uncapped).
   * @param {number} ms
   */
  setFpsCap(ms) { this._fpsCapMs = ms; }

  /**
   * Register a fixed-step simulation callback (dt is always 1/60).
   * @param {(dt: number) => void} fn
   */
  onStep(fn) { this._stepCallbacks.push(fn); }

  /**
   * Register a per-frame callback (render-time work, HUD).
   * @param {(dt: number, now: number) => void} fn
   */
  onFrame(fn) { this._frameCallbacks.push(fn); }

  /** Start the animation loop. */
  start() {
    this._lastTime = performance.now();
    this.renderer.setAnimationLoop((now) => {
      if (this._disposed || this.paused) return;
      if (this._fpsCapMs > 0 && now - this._lastFrameAt < this._fpsCapMs) return;
      this._lastFrameAt = now;
      let dt = (now - this._lastTime) / 1000;
      this._lastTime = now;
      dt = Math.min(dt, MAX_DT); // clamped dt
      this._accumulator += dt;
      let steps = 0;
      while (this._accumulator >= FIXED_STEP && steps < 5) {
        for (const fn of this._stepCallbacks) fn(FIXED_STEP);
        this._accumulator -= FIXED_STEP;
        steps++;
      }
      if (steps === 5) this._accumulator = 0; // spiral-of-death guard
      for (const fn of this._frameCallbacks) fn(dt, now);
      this.renderer.render(this.scene, this.camera);
    });
  }

  /**
   * Apply a new resolution scale (adaptive resolution, 0.6-1.0).
   * @param {number} scale
   */
  setResolutionScale(scale) {
    const prCap = this.quality.pixelRatioCap ?? 1.25;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prCap) * scale);
    this._onResize();
  }

  /** @returns {boolean} true while the WebGL context is lost */
  get contextLost() { return this._contextLost; }

  /** Stop the loop and free listeners. */
  dispose() {
    this._disposed = true;
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);
    this.renderer.dispose();
  }
}
