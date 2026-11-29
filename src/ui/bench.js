/**
 * Benchmark mode (?bench=1, BRIEF section 9): a scripted ~90 s camera
 * path through the densest areas (Z2 bazaar, Z3 ghat, Z6 lanes) that
 * reports average FPS, 1% low, worst frame, draw calls, triangles,
 * texture MB, JS heap (if available) and the tier, with a "Copy results"
 * button. The user runs this on their own PC/phone and pastes the results
 * back; this machine has no GPU and cannot measure FPS.
 */
import { bus } from '../core/events.js';

/** Waypoints: [x, z, dwell seconds]. Z1 tower/tea stall/grocery, then Z2 bazaar.
 * Keep in sync with config/bench-path.json (this copy is hardcoded so the
 * bench runs without a config fetch). P1: Z1/Z2 only — Z3-Z6 are grey-box
 * in P1, so the dense areas are the tower compound and the bazaar. */
export const BENCH_PATH = [
  { x: -375, z: -365, dwell: 15, label: 'Z1 tower front' },
  { x: -366, z: -368, dwell: 15, label: 'Z1 tea stall' },
  { x: -270, z: -259, dwell: 15, label: 'Z1 grocery' },
  { x: 20, z: -400, dwell: 15, label: 'Z2 bazaar stalls' },
  { x: -100, z: -270, dwell: 15, label: 'Z2 rickshaw stand' },
  { x: -180, z: -180, dwell: 15, label: 'Main road crossroads' },
];

export class Bench {
  /**
   * @param {object} ctx shared context (engine, streamer, quality, player)
   * @param {HTMLElement} panelEl overlay panel element
   */
  constructor(ctx, panelEl) {
    this.ctx = ctx;
    this.panel = panelEl;
    this.running = false;
    this._frames = [];
    this._wpIndex = 0;
    this._wpTime = 0;
    this._samples = [];
    this._raf = 0;

    const copyBtn = panelEl.querySelector('[data-copy]');
    copyBtn?.addEventListener('click', () => this.copyResults());
    const closeBtn = panelEl.querySelector('[data-close]');
    closeBtn?.addEventListener('click', () => {
      this.stop();
      this.panel.classList.add('hidden');
    });
  }

  /** Start the scripted run. */
  start() {
    if (this.running) return;
    this.running = true;
    this._frames = [];
    this._samples = [];
    this._wpIndex = 0;
    this._wpTime = 0;
    this.panel.classList.remove('hidden');
    this._setStatus('Running… waypoint 1/' + BENCH_PATH.length);
    bus.emit('bench:started');
    let last = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      const dt = (now - last) / 1000;
      last = now;
      this._frames.push(dt * 1000);
      const wp = BENCH_PATH[this._wpIndex];
      this._wpTime += dt;
      // Move the camera to the waypoint and slowly look around.
      const { player } = this.ctx;
      if (player) {
        player.x = wp.x;
        player.z = wp.z;
        player.yaw = (now / 4000) % (Math.PI * 2);
      }
      if (this._wpTime >= wp.dwell) {
        this._sample(wp);
        this._wpIndex++;
        this._wpTime = 0;
        if (this._wpIndex >= BENCH_PATH.length) {
          this.finish();
          return;
        }
        this._setStatus(`Running… waypoint ${this._wpIndex + 1}/${BENCH_PATH.length} (${BENCH_PATH[this._wpIndex].label})`);
      }
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  _sample(wp) {
    const info = this.ctx.engine.renderer.info;
    this._samples.push({
      waypoint: wp.label,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      jsHeapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
    });
  }

  /** Stop early without finishing. */
  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
  }

  /** Compute stats and show the results. */
  finish() {
    this.stop();
    const ms = this._frames.slice().sort((a, b) => a - b);
    const avgMs = ms.reduce((a, b) => a + b, 0) / Math.max(ms.length, 1);
    const avgFps = 1000 / Math.max(avgMs, 0.01);
    const p99 = ms[Math.floor(ms.length * 0.99)] ?? 0; // 1% low frame time
    const worst = ms[ms.length - 1] ?? 0;
    const maxCalls = Math.max(...this._samples.map((s) => s.drawCalls), 0);
    const maxTris = Math.max(...this._samples.map((s) => s.triangles), 0);
    const maxTex = Math.max(...this._samples.map((s) => s.textures), 0);
    const maxHeap = Math.max(...this._samples.map((s) => s.jsHeapMB ?? 0), 0);
    this.results = {
      tier: this.ctx.quality.tierId,
      avgFps: Math.round(avgFps * 10) / 10,
      onePercentLowFps: Math.round((1000 / Math.max(p99, 0.01)) * 10) / 10,
      worstFrameMs: Math.round(worst * 10) / 10,
      maxDrawCalls: maxCalls,
      maxTriangles: maxTris,
      maxTextures: maxTex,
      jsHeapMB: maxHeap > 0 ? Math.round(maxHeap * 10) / 10 : null,
      frames: ms.length,
      waypoints: this._samples,
    };
    this._setStatus(this.formatResults());
    bus.emit('bench:finished', this.results);
  }

  /** @returns {string} human-readable results block */
  formatResults() {
    const r = this.results;
    if (!r) return 'No results yet.';
    const lines = [
      'SHANTI NAGAR benchmark (P0 grey-box spike)',
      `tier: ${r.tier}`,
      `avg FPS: ${r.avgFps}`,
      `1% low FPS: ${r.onePercentLowFps}`,
      `worst frame: ${r.worstFrameMs} ms`,
      `max draw calls: ${r.maxDrawCalls}`,
      `max triangles: ${r.maxTriangles}`,
      `max textures: ${r.maxTextures}`,
      `JS heap: ${r.jsHeapMB !== null ? r.jsHeapMB + ' MB' : 'n/a'}`,
      `frames sampled: ${r.frames}`,
    ];
    for (const s of r.waypoints) {
      lines.push(`  ${s.waypoint}: ${s.drawCalls} calls, ${s.triangles} tris`);
    }
    return lines.join('\n');
  }

  /** Copy the results text to the clipboard. */
  async copyResults() {
    const text = this.formatResults();
    try {
      await navigator.clipboard.writeText(text);
      this._setStatus(text + '\n\n(copied to clipboard)');
    } catch {
      // Clipboard API may be unavailable on http://<LAN-IP>; select instead.
      const pre = this.panel.querySelector('pre');
      if (pre) {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  }

  _setStatus(text) {
    const pre = this.panel.querySelector('pre');
    if (pre) pre.textContent = text;
  }
}
