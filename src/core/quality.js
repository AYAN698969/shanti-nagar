/**
 * Quality tiers: Low / Med / High (BRIEF section 9, config/quality.json).
 * Auto-detect by feature detection + a short render benchmark, user
 * override via ?quality=low|med|high, adaptive resolution 0.6-1.0 with
 * hysteresis (at most one change per 2 s).
 */
import { bus } from './events.js';

export class Quality {
  /**
   * @param {object} config parsed quality.json
   * @param {string} [override] tier id from ?quality= or settings
   */
  constructor(config, override) {
    this.config = config;
    this.tierId = override && config.tiers[override] ? override : config.defaultTier || 'med';
    this.tier = config.tiers[this.tierId];
    this.resolutionScale = this.tier.resolutionScale ?? 1;
    this._lastScaleChange = 0;
    this._fpsSamples = [];
    this._onApply = null;
  }

  /**
   * Auto-detect a tier from device features, then refine with a short
   * benchmark (renders a few frames through the supplied function).
   * @param {() => number} [benchFn] returns ms for one render; optional
   * @returns {Promise<string>} chosen tier id
   */
  async autoDetect(benchFn) {
    const cores = navigator.hardwareConcurrency || 2;
    const mem = navigator.deviceMemory || 4; // GB, may be undefined
    let tier = 'med';
    if (cores <= 2 || mem <= 2) tier = 'low';
    else if (cores >= 6 && mem >= 6) tier = 'high';

    if (benchFn) {
      const t0 = performance.now();
      const frames = this.config.benchmark?.frames ?? 60;
      for (let i = 0; i < frames; i++) benchFn();
      const avgMs = (performance.now() - t0) / frames;
      // Software rendering (headless / SwiftShader) is far slower than any
      // real phone; only use the benchmark to step DOWN, never up.
      const lowFps = this.config.benchmark?.lowFps ?? 24;
      if (avgMs > 1000 / lowFps) tier = 'low';
    }
    this.setTier(tier, 'auto');
    return tier;
  }

  /**
   * Switch tier and notify listeners (engine applies the settings).
   * @param {string} id tier id
   * @param {string} [reason] why the tier changed (for logs)
   */
  setTier(id, reason = 'user') {
    if (!this.config.tiers[id]) return;
    this.tierId = id;
    this.tier = this.config.tiers[id];
    this.resolutionScale = this.tier.resolutionScale ?? 1;
    bus.emit('quality:changed', { tier: id, reason, tierSettings: this.tier });
  }

  /**
   * Feed one frame time (ms). Adjusts adaptive resolution when the FPS
   * stays out of band; at most one change per 2 s (hysteresis).
   * @param {number} frameMs
   */
  sampleFrame(frameMs) {
    if (!this.config.adaptive?.enabled) return;
    this._fpsSamples.push(frameMs);
    if (this._fpsSamples.length > 60) this._fpsSamples.shift();
    if (this._fpsSamples.length < 30) return;
    const now = performance.now();
    const minInterval = this.config.adaptive.minIntervalMs ?? 2000;
    if (now - this._lastScaleChange < minInterval) return;
    const avg = this._fpsSamples.reduce((a, b) => a + b, 0) / this._fpsSamples.length;
    const fps = 1000 / Math.max(avg, 0.01);
    const low = this.config.adaptive.lowFpsThreshold ?? 24;
    const high = this.config.adaptive.highFpsThreshold ?? 50;
    const step = this.config.adaptive.step ?? 0.1;
    const min = this.config.adaptive.minScale ?? 0.6;
    const max = this.config.adaptive.maxScale ?? 1.0;
    if (fps < low && this.resolutionScale > min) {
      this.resolutionScale = Math.max(min, this.resolutionScale - step);
      this._lastScaleChange = now;
      bus.emit('quality:resolution', { scale: this.resolutionScale, fps });
    } else if (fps > high && this.resolutionScale < max) {
      this.resolutionScale = Math.min(max, this.resolutionScale + step);
      this._lastScaleChange = now;
      bus.emit('quality:resolution', { scale: this.resolutionScale, fps });
    }
  }

  /** @returns {boolean} true when the 30 FPS cap option is on */
  get fpsCap() { return this.tier.fpsCap ?? 0; }
}
