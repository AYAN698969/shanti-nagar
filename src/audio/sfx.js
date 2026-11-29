/**
 * Tiny procedural sound-effects helper (WebAudio, no audio files).
 *
 * Dependency-free: it only needs an AudioContext and a master GainNode,
 * both owned by AudioAmbience. Every method is guarded — if the context
 * is missing or a node fails, it logs a warning and returns silently
 * instead of throwing, so a headless / audio-less environment never
 * breaks the game.
 */

/** Shared C-major pentatonic, used by the music loop in ambience.js. */
export const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 659.25];

/** Maximum peak gain any single effect may use (keeps the mix quiet). */
export const MAX_EFFECT_GAIN = 0.1;

export class Sfx {
  /**
   * @param {AudioContext|null} ctx WebAudio context (may be null headless)
   * @param {GainNode|null} master master gain the effects connect to
   */
  constructor(ctx, master) {
    this.ctx = ctx || null;
    this.master = master || null;
    /** @type {boolean} when true, no effect plays (ambience owns this flag) */
    this.muted = false;
    /** @type {AudioBuffer|null} shared 2 s white-noise buffer, made lazily */
    this._noiseBuf = null;
    /** @type {number} timestamp of the last footstep, for throttling */
    this._lastStep = 0;
  }

  /** @returns {boolean} true when an effect may actually play */
  get ready() {
    return !!this.ctx && !!this.master && !this.muted;
  }

  /**
   * Replace the context/master after construction (e.g. context created
   * later on the first user gesture).
   * @param {AudioContext|null} ctx WebAudio context
   * @param {GainNode|null} master master gain node
   */
  attach(ctx, master) {
    this.ctx = ctx || null;
    this.master = master || null;
    this._noiseBuf = null;
  }

  /**
   * Shared white-noise buffer, created once per context.
   * @returns {AudioBuffer|null} 2 s mono noise buffer, or null if no context
   */
  noiseBuffer() {
    if (!this.ctx) return null;
    if (this._noiseBuf) return this._noiseBuf;
    try {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this._noiseBuf = buf;
      return buf;
    } catch (e) {
      console.warn('[sfx] noise buffer unavailable', e);
      return null;
    }
  }

  /**
   * Play one soft sine/triangle/square tone with a quick attack and fade.
   * @param {number} freq frequency in Hz
   * @param {number} at seconds from now to start
   * @param {number} dur length in seconds
   * @param {number} peak peak gain (<= 0.1)
   * @param {OscillatorType} [type] oscillator shape, default "sine"
   */
  tone(freq, at, dur, peak, type = 'sine') {
    if (!this.ready) return;
    try {
      const t0 = this.ctx.currentTime + Math.max(0, at);
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(Math.min(peak, MAX_EFFECT_GAIN), t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    } catch (e) {
      console.warn('[sfx] tone failed', e);
    }
  }

  /**
   * Play a short burst of filtered noise.
   * @param {number} at seconds from now to start
   * @param {number} dur length in seconds
   * @param {number} peak peak gain (<= 0.1)
   * @param {BiquadFilterType} filterType filter shape
   * @param {number} freq filter frequency in Hz
   * @param {number} [q] filter Q, default 1
   */
  noise(at, dur, peak, filterType, freq, q = 1) {
    if (!this.ready) return;
    const buf = this.noiseBuffer();
    if (!buf) return;
    try {
      const t0 = this.ctx.currentTime + Math.max(0, at);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.7 + Math.random() * 0.3;
      const filt = this.ctx.createBiquadFilter();
      filt.type = filterType;
      filt.frequency.value = freq;
      filt.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(Math.min(peak, MAX_EFFECT_GAIN), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(t0, Math.random());
      src.stop(t0 + dur + 0.05);
    } catch (e) {
      console.warn('[sfx] noise burst failed', e);
    }
  }

  /** Short UI switch click (light switch / menu tap). */
  click() {
    this.tone(1800, 0.01, 0.05, 0.04, 'square');
  }

  /** Two-note lift ding (E6 then B5, soft). */
  ding() {
    this.tone(1318.5, 0.02, 0.5, 0.09);
    this.tone(987.77, 0.37, 0.5, 0.09);
  }

  /**
   * Short soft footstep (filtered noise tap).
   * @param {boolean} [sprint] sprinting steps are slightly louder / brighter
   */
  footstep(sprint = false) {
    if (!this.ready) return;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (now - this._lastStep < 120) return; // throttle: never machine-gun steps
    this._lastStep = now;
    this.noise(0.01, 0.08, sprint ? 0.1 : 0.08, 'bandpass', sprint ? 700 : 450, 1.2);
  }

  /** Wooden door slide: soft noise sweep down + a low thump. */
  door() {
    if (!this.ready) return;
    const buf = this.noiseBuffer();
    if (!buf) return;
    try {
      const t0 = this.ctx.currentTime + 0.01;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(900, t0);
      filt.frequency.exponentialRampToValueAtTime(250, t0 + 0.22);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.08, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(t0, Math.random());
      src.stop(t0 + 0.3);
    } catch (e) {
      console.warn('[sfx] door failed', e);
    }
    this.tone(90, 0.19, 0.12, 0.06);
  }

  /** Rickshaw bell: two soft metallic pings. */
  bell() {
    this.tone(2093, 0.01, 0.35, 0.07, 'triangle');
    this.tone(2637, 0.16, 0.35, 0.06, 'triangle');
  }
}
