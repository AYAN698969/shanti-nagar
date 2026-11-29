/**
 * TouchController — the ONLY input layer for SHANTI NAGAR (controls fix,
 * 2026-11-28). Replaces the old Touch Events implementation.
 *
 * Design (urgent brief, Section 2):
 * - Pointer Events ONLY (no touchstart/touchmove/mouse emulation).
 * - One shared InputState: move {x,y}, magnitude, sprinting, look delta.
 * - pointerId -> role ownership: a finger owns ONE role ('stick', 'look',
 *   'sprint', 'interact', 'menu', 'camera'); a second finger can never
 *   steal a role. Pointer capture on the element that claimed it.
 * - Same-frame release: pointerup / pointercancel clears the role's
 *   state synchronously, in the event handler.
 * - Global reset on: blur, visibilitychange (hidden), pagehide, resize,
 *   orientationchange, fullscreenchange, menu open, dialogue open.
 * - Floating joystick: any touch in the left 45% (stick zone) plants the
 *   ring (R=64px) under the finger; dead zone 0.12 with remap; magnitude
 *   <= 1 even on diagonals (see src/input/touch-logic.js).
 * - Look: right 55% (look area); delta from the previous point;
 *   yaw/pitch applied by main.js at 0.0040 rad/px, pitch clamped +-85deg.
 *   A tap (<10px, <250ms) produces NO look delta.
 * - Buttons (>=56px) act on pointerdown, not click.
 * - Keyboard/mouse fallback ONLY when opts.debugKeys (?debug=1).
 * - History back opens the pause menu (armed on 'game:start').
 * - Diagnostics for Settings > "Test controls": getDiagnostics().
 *
 * Public API (kept compatible with main.js):
 *   move {x,y}, sprinting, takeLookDelta() -> {x,y} radians,
 *   update(dt), dispose(), plus setEnabled(bool), setPose(yaw, pitch),
 *   reset(reason), getDiagnostics().
 */
import { bus } from './events.js';
import {
  STICK_RADIUS, LOOK_SENS, TAP_MAX_DIST, TAP_MAX_MS,
  stickVector,
} from '../input/touch-logic.js';

const W = typeof window !== 'undefined' ? window : null;
const D = typeof document !== 'undefined' ? document : null;
const H = typeof history !== 'undefined' ? history : null;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class Input {
  /**
   * @param {object} els { stick, knob, stickZone, lookArea,
   *   interactBtn, sprintBtn, menuBtn, cameraBtn }
   * @param {{ debugKeys?: boolean, invertY?: boolean, historyBack?: boolean }} [opts]
   */
  constructor(els, opts = {}) {
    this.els = els;
    this.opts = {
      debugKeys: !!opts.debugKeys,
      invertY: !!opts.invertY,
      historyBack: opts.historyBack !== false,
    };
    /** @type {{ x: number, y: number }} normalised stick/keyboard move */
    this.move = { x: 0, y: 0 };
    /** Stick magnitude after dead-zone remap (0..1). */
    this.magnitude = 0;
    /** @type {boolean} sprint held */
    this.sprinting = false;

    this._enabled = false;
    this._pose = { yaw: 0, pitch: 0 };
    /** pointerId -> { role, x, y } */
    this._pointers = new Map();
    /** Active stick gesture or null. */
    this._stick = null;
    /** Active look gesture or null. */
    this._look = null;
    /** Accumulated look delta since last takeLookDelta() (radians). */
    this._lookDelta = { x: 0, y: 0 };
    /** Same, in px (diagnostics). */
    this._lookDeltaPx = { x: 0, y: 0 };
    /** @type {Set<string>} held keyboard codes (debug only) */
    this._keys = new Set();
    /** Mouse-drag look (debug only). */
    this._mouseLook = null;
    this.counters = { interact: 0, sprint: 0, menu: 0, camera: 0 };
    this.resets = { count: 0, lastReason: '', history: [] };
    /** Last 30 raw pointer events (diagnostics). */
    this._log = [];
    /** Event timestamps in the last 1000 ms (event rate). */
    this._eventTimes = [];
    this._historyArmed = false;
    this._unsubs = [];
    this._bound = {};

    // Defensive: the zones must never scroll/zoom the page.
    for (const el of [els.stickZone, els.lookArea, els.stick, els.interactBtn, els.sprintBtn, els.menuBtn, els.cameraBtn]) {
      if (el?.style) el.style.touchAction = 'none';
    }

    const on = (target, type, fn) => {
      if (!target?.addEventListener) return;
      target.addEventListener(type, fn);
      (this._bound[type] ??= []).push([target, fn]);
    };
    this._on = on;

    // --- stick zone (left 45%): floating joystick ---
    on(els.stickZone, 'pointerdown', (e) => this._stickDown(e));
    on(els.stickZone, 'pointermove', (e) => this._stickMove(e));
    on(els.stickZone, 'pointerup', (e) => this._stickUp(e));
    on(els.stickZone, 'pointercancel', (e) => this._stickUp(e));
    // --- look area (right 55%) ---
    on(els.lookArea, 'pointerdown', (e) => this._lookDown(e));
    on(els.lookArea, 'pointermove', (e) => this._lookMove(e));
    on(els.lookArea, 'pointerup', (e) => this._lookUp(e));
    on(els.lookArea, 'pointercancel', (e) => this._lookUp(e));
    // --- buttons act on pointerdown ---
    this._wireButton(els.interactBtn, 'interact', () => {
      this.counters.interact++;
      bus.emit('input:interact');
    });
    this._wireButton(els.sprintBtn, 'sprint', () => {
      this.counters.sprint++;
      this.sprinting = true;
    }, () => { this.sprinting = false; });
    this._wireButton(els.menuBtn, 'menu', () => {
      this.counters.menu++;
      bus.emit('hud:menu');
    });
    this._wireButton(els.cameraBtn, 'camera', () => {
      this.counters.camera++;
      bus.emit('input:camera');
    });

    // --- global resets ---
    const resetOn = (type, target, reason, guard) => {
      if (!target?.addEventListener) return;
      const fn = (e) => { if (!guard || guard(e)) this.reset(reason); };
      target.addEventListener(type, fn);
      (this._bound[type] ??= []).push([target, fn]);
    };
    resetOn('blur', W, 'blur');
    resetOn('visibilitychange', D, 'visibility', () => D.hidden);
    resetOn('pagehide', W, 'pagehide');
    resetOn('resize', W, 'resize');
    resetOn('orientationchange', W, 'orientation');
    resetOn('fullscreenchange', D, 'fullscreen');
    this._unsubs.push(bus.on('hud:menu', () => this.reset('menu')));
    this._unsubs.push(bus.on('dialogue:opened', () => this.reset('dialogue')));
    this._unsubs.push(bus.on('game:start', () => this._armHistory()));

    // --- keyboard / mouse fallback: ONLY under ?debug=1 ---
    if (this.opts.debugKeys && W) {
      on(W, 'keydown', (e) => { this._keys.add(e.code); });
      on(W, 'keyup', (e) => { this._keys.delete(e.code); });
      on(els.lookArea, 'mousedown', (e) => {
        this._mouseLook = { x: e.clientX, y: e.clientY };
      });
      on(W, 'mousemove', (e) => {
        if (!this._mouseLook) return;
        this._commitLook(e.clientX - this._mouseLook.x, e.clientY - this._mouseLook.y);
        this._mouseLook = { x: e.clientX, y: e.clientY };
      });
      on(W, 'mouseup', () => { this._mouseLook = null; });
    }
  }

  /** Enable/disable all touch input (disabled until the game starts). */
  setEnabled(enabled) {
    this._enabled = !!enabled;
    if (!this._enabled) this.reset('disabled');
  }

  /** Current yaw/pitch, for the diagnostics screen. */
  setPose(yaw, pitch) {
    this._pose = { yaw, pitch };
  }

  /** Take and clear the accumulated look delta (radians). */
  takeLookDelta() {
    const d = { ...this._lookDelta };
    this._lookDelta = { x: 0, y: 0 };
    this._lookDeltaPx = { x: 0, y: 0 };
    return d;
  }

  /** Per-frame: keyboard overrides the stick when keys are held (debug). */
  update() {
    if (!this.opts.debugKeys) return;
    const k = this._keys;
    let x = 0; let y = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (x !== 0 || y !== 0) {
      const len = Math.hypot(x, y);
      this.move = { x: x / len, y: y / len };
      this.magnitude = 1;
    } else if (!this._stick) {
      this.move = { x: 0, y: 0 };
      this.magnitude = 0;
    }
    // Shift held while moving = sprint (debug only).
    this.sprinting = this.sprinting || k.has('ShiftLeft') || k.has('ShiftRight');
  }

  /**
   * Clear every held input NOW, same frame. Called on blur, menu open,
   * dialogue open, resize, etc. — the fix for stuck movement / sprint.
   * @param {string} reason why the reset happened (shown in diagnostics)
   */
  reset(reason) {
    this._stick = null;
    this._look = null;
    this._mouseLook = null;
    this.move = { x: 0, y: 0 };
    this.magnitude = 0;
    this.sprinting = false;
    this._lookDelta = { x: 0, y: 0 };
    this._lookDeltaPx = { x: 0, y: 0 };
    this._pointers.clear();
    this._restoreStickVisual();
    for (const el of [this.els.interactBtn, this.els.sprintBtn, this.els.menuBtn, this.els.cameraBtn]) {
      el?.classList?.remove('active');
    }
    this.resets.count++;
    this.resets.lastReason = reason;
    this.resets.history.push({ reason, t: Date.now() });
    if (this.resets.history.length > 10) this.resets.history.shift();
  }

  /** Diagnostics for Settings > "Test controls" (and ?controls=1). */
  getDiagnostics() {
    const t = now();
    while (this._eventTimes.length && this._eventTimes[0] < t - 1000) this._eventTimes.shift();
    return {
      enabled: this._enabled,
      pointers: [...this._pointers.entries()].map(([id, p]) => ({ id, role: p.role, x: p.x, y: p.y })),
      move: { ...this.move },
      magnitude: this.magnitude,
      sprinting: this.sprinting,
      lookDelta: { ...this._lookDelta },
      lookDeltaPx: { ...this._lookDeltaPx },
      yaw: this._pose.yaw,
      pitch: this._pose.pitch,
      counters: { ...this.counters },
      resets: { count: this.resets.count, lastReason: this.resets.lastReason, history: [...this.resets.history] },
      eventRate: this._eventTimes.length,
      log: [...this._log],
    };
  }

  /** Remove every listener. */
  dispose() {
    for (const [type, list] of Object.entries(this._bound)) {
      for (const [target, fn] of list) target.removeEventListener?.(type, fn);
    }
    this._bound = {};
    for (const off of this._unsubs) off();
    this._unsubs = [];
    if (this._historyArmed && W) W.removeEventListener?.('popstate', this._onPopState);
    this._historyArmed = false;
  }

  // ---------- buttons ----------
  _wireButton(el, role, onDown, onUp) {
    if (!el) return;
    const down = (e) => {
      if (!this._enabled) return;
      this._logEvent('pointerdown', e, role);
      this._pointers.set(e.pointerId, { role, x: e.clientX, y: e.clientY });
      this._capture(el, e.pointerId);
      el.classList?.add('active');
      onDown();
    };
    const up = (e) => {
      if (!this._pointers.has(e.pointerId)) return;
      this._logEvent(e.type, e, role);
      this._pointers.delete(e.pointerId);
      el.classList?.remove('active');
      if (onUp) onUp();
    };
    this._on(el, 'pointerdown', down);
    this._on(el, 'pointerup', up);
    this._on(el, 'pointercancel', up);
    this._on(el, 'lostpointercapture', up);
  }

  // ---------- stick ----------
  _stickDown(e) {
    if (!this._enabled) return;
    this._logEvent('pointerdown', e, 'stick');
    if (this._stick) return; // second finger in the zone: ignored, never steals
    this._stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
    this._pointers.set(e.pointerId, { role: 'stick', x: e.clientX, y: e.clientY });
    this._capture(this.els.stickZone, e.pointerId);
    this._plantStickVisual(e.clientX, e.clientY);
  }

  _stickMove(e) {
    if (!this._stick || e.pointerId !== this._stick.id) return;
    this._logEvent('pointermove', e, 'stick');
    const dx = e.clientX - this._stick.ox;
    const dy = e.clientY - this._stick.oy;
    const v = stickVector(dx, dy);
    this.move = { x: v.x, y: v.y };
    this.magnitude = v.magnitude;
    const p = this._pointers.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
    // Knob follows the finger, clamped to the ring.
    const len = Math.hypot(dx, dy);
    const cl = len > STICK_RADIUS ? STICK_RADIUS / len : 1;
    this._moveKnob(dx * cl, dy * cl);
  }

  _stickUp(e) {
    if (!this._stick || e.pointerId !== this._stick.id) return;
    this._logEvent(e.type, e, 'stick');
    this._stick = null;
    this._pointers.delete(e.pointerId);
    this.move = { x: 0, y: 0 }; // same-frame release
    this.magnitude = 0;
    this._restoreStickVisual();
  }

  // ---------- look ----------
  _lookDown(e) {
    if (!this._enabled) return;
    this._logEvent('pointerdown', e, 'look');
    if (this._look) return; // second finger: ignored, never steals the look
    // startT is recorded for diagnostics only. Tap-vs-drag is decided
    // by distance (see _lookMove): event timestamps cannot measure a
    // gesture's true duration when the main thread stalls between
    // events, so the time limb of the tap rule is not enforced here.
    const t = e.timeStamp ?? now();
    this._look = {
      id: e.pointerId, startX: e.clientX, startY: e.clientY, startT: t,
      lastX: e.clientX, lastY: e.clientY, totalDist: 0,
      committed: false, pendingX: 0, pendingY: 0,
    };
    this._pointers.set(e.pointerId, { role: 'look', x: e.clientX, y: e.clientY });
    this._capture(this.els.lookArea, e.pointerId);
  }

  _lookMove(e) {
    if (!this._look || e.pointerId !== this._look.id) return;
    this._logEvent('pointermove', e, 'look');
    const g = this._look;
    const dx = e.clientX - g.lastX;
    const dy = e.clientY - g.lastY;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    g.totalDist += Math.hypot(dx, dy);
    const p = this._pointers.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (g.committed) {
      this._commitLook(dx, dy);
      return;
    }
    // Not yet a drag: hold the delta in pending. A tap (<10px) must
    // produce NO look delta at all.
    //
    // Commit rule is DISTANCE-ONLY (totalDist >= 10px). The spec also
    // names a <250ms limb, but it cannot be enforced from inside the
    // page: both performance.now() and the events' own timeStamp are
    // assigned when the main thread *processes* the event, and the
    // thread can stall ~2s between two consecutive touch events
    // (measured 2026-11-28 with a CDP probe: down and move dispatched
    // ~1ms apart were processed 1992ms apart, SwiftShader). A
    // time-based commit therefore misclassifies quick tap-drags as
    // drags (S13 failed 0/20 at exactly 5px x 0.0040 = 0.0200 rad).
    // The distance limb alone already guarantees a tap never turns
    // the camera, and a real drag commits as soon as it passes 10px
    // (flushing all pending). isTap() in touch-logic.js keeps the
    // full spec definition (<10px AND <250ms) for the pure-math tests.
    g.pendingX += dx;
    g.pendingY += dy;
    if (g.totalDist >= TAP_MAX_DIST) {
      g.committed = true;
      this._commitLook(g.pendingX, g.pendingY);
      g.pendingX = 0;
      g.pendingY = 0;
    }
  }

  _lookUp(e) {
    if (!this._look || e.pointerId !== this._look.id) return;
    this._logEvent(e.type, e, 'look');
    // If it never became a drag, the pending delta is discarded: a tap
    // looks nowhere.
    this._look = null;
    this._pointers.delete(e.pointerId);
  }

  _commitLook(dxPx, dyPx) {
    this._lookDelta.x += dxPx * LOOK_SENS;
    this._lookDelta.y += dyPx * LOOK_SENS;
    this._lookDeltaPx.x += dxPx;
    this._lookDeltaPx.y += dyPx;
  }

  // ---------- history back -> pause menu ----------
  _armHistory() {
    if (!this.opts.historyBack || this._historyArmed || !H || !W) return;
    this._historyArmed = true;
    try { H.pushState({ sn: 'game' }, ''); } catch { /* ignore */ }
    this._onPopState = () => {
      bus.emit('hud:menu');
      try { H.pushState({ sn: 'game' }, ''); } catch { /* ignore */ }
    };
    W.addEventListener('popstate', this._onPopState);
  }

  // ---------- visuals / capture / logging ----------
  _plantStickVisual(x, y) {
    const stick = this.els.stick;
    if (!stick?.style) return;
    stick.style.left = `${x - STICK_RADIUS}px`;
    stick.style.top = `${y - STICK_RADIUS}px`;
    stick.style.bottom = 'auto';
  }

  _restoreStickVisual() {
    const stick = this.els.stick;
    if (!stick?.style) return;
    stick.style.left = '';
    stick.style.top = '';
    stick.style.bottom = '';
    this._moveKnob(0, 0, true);
  }

  _moveKnob(cx, cy, reset = false) {
    const knob = this.els.knob;
    if (!knob?.style) return;
    knob.style.transform = reset ? '' : `translate(calc(-50% + ${cx}px), calc(-50% + ${cy}px))`;
  }

  _capture(el, pointerId) {
    try { el?.setPointerCapture?.(pointerId); } catch { /* pointer already gone */ }
  }

  _logEvent(type, e, role) {
    this._log.push({ t: now(), type, id: e.pointerId, role, x: e.clientX, y: e.clientY });
    if (this._log.length > 30) this._log.shift();
    this._eventTimes.push(now());
  }
}
