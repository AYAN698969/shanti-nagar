/**
 * Procedural ambience for Shanti Nagar (WebAudio, no audio files, no
 * voice acting): a soft filtered-noise breeze, synthesised birds by day
 * / crickets in the evening and at night, and a quiet pentatonic music
 * loop. Starts on the first user gesture (bus "game:start"). All gains
 * are low (master 0.5 max) and every call is guarded, so nothing throws
 * when AudioContext is unavailable (headless test) — it just warns and
 * carries on silently.
 *
 * Soundscapes per time block (bus "sky:changed", { block }):
 * - morning:   breeze + bird chirps + music (normal level)
 * - afternoon: breeze + sparse birds + music (normal level)
 * - evening:   breeze + crickets + music, slightly lower
 * - night:     quieter breeze + crickets + music, lowest
 */
import { bus } from '../core/events.js';
import { Sfx, PENTA } from './sfx.js';

/** Master gain when sound is on (never above this). */
const MASTER_GAIN = 0.5;

/** Music (pad + pluck) level per time block, relative to the base level. */
const MUSIC_LEVEL = { morning: 1.0, afternoon: 1.0, evening: 0.8, night: 0.6 };

/** Breeze gain per time block. */
const BREEZE_LEVEL = { morning: 0.05, afternoon: 0.055, evening: 0.04, night: 0.03 };

export class AudioAmbience {
  constructor() {
    /** @type {AudioContext|null} */
    this.ctx = null;
    /** @type {GainNode|null} */
    this.master = null;
    /** @type {boolean} */
    this.muted = false;
    /** @type {string} current time block ("morning" | "afternoon" | "evening" | "night") */
    this.block = 'morning';
    /** @type {Sfx|null} effects helper, attached once the context exists */
    this.sfx = null;
    /** @type {GainNode|null} breeze gain, so the soundscape can fade it */
    this._breezeGain = null;
    /** @type {GainNode|null} music gain, so the soundscape can scale it */
    this._musicGain = null;
    /** @type {number|null} timer id for the next bird / cricket call */
    this._wildlifeTimer = null;
    /** @type {number|null} timer id for the next music pluck */
    this._musicTimer = null;
    /** @type {number} random-walk index into PENTA for the melody */
    this._melodyIdx = 3;

    bus.on('game:start', () => this.start());
    bus.on('audio:mute', () => this.toggleMute());
    bus.on('sky:changed', ({ block } = {}) => this.setSoundscape(block));
    bus.on('lift:arrived', () => this.ding());
    bus.on('audio:footstep', ({ sprint } = {}) => this.footstep(!!sprint));
    bus.on('audio:door', () => this.doorSound());
    bus.on('audio:click', () => this.click());
    bus.on('audio:bell', () => this.bell());
  }

  /**
   * Create the AudioContext + master gain and start the soundscape.
   * Safe to call twice; safe with no AudioContext (warns and returns).
   */
  start() {
    if (this.ctx) {
      // Context exists but may be suspended (autoplay policy): resume it.
      try {
        if (this.ctx.state === 'suspended') void this.ctx.resume();
      } catch (e) {
        console.warn('[audio] resume failed', e);
      }
      return;
    }
    try {
      const AC =
        typeof window !== 'undefined'
          ? window.AudioContext || window.webkitAudioContext
          : null;
      if (!AC) {
        console.warn('[audio] AudioContext unavailable, running silent');
        return;
      }
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER_GAIN;
      this.master.connect(this.ctx.destination);
      this.sfx = new Sfx(this.ctx, this.master);
      this.sfx.muted = this.muted;
      this._startBreeze();
      this._startMusic();
      this.setSoundscape(this.block);
    } catch (e) {
      console.warn('[audio] unavailable', e);
      this.ctx = null;
      this.master = null;
      this.sfx = null;
    }
  }

  /**
   * Switch the soundscape for a time block. Birds by day, crickets in
   * the evening and at night; the music loop gets slightly quieter in
   * the evening and quietest at night. Unknown blocks keep the breeze
   * and music and simply stop the wildlife calls.
   * @param {string} [block] "morning" | "afternoon" | "evening" | "night"
   */
  setSoundscape(block) {
    if (typeof block === 'string' && block) this.block = block;
    if (!this.ctx || !this.master) return; // not started yet: start() applies it
    try {
      if (this._breezeGain) {
        this._breezeGain.gain.setTargetAtTime(
          BREEZE_LEVEL[this.block] ?? 0.04,
          this.ctx.currentTime,
          0.8
        );
      }
      if (this._musicGain) {
        this._musicGain.gain.setTargetAtTime(
          MUSIC_LEVEL[this.block] ?? 0.8,
          this.ctx.currentTime,
          0.8
        );
      }
      this._scheduleWildlife();
    } catch (e) {
      console.warn('[audio] soundscape switch failed', e);
    }
  }

  /** Looped filtered noise = breeze, with a slow LFO breathing on it. */
  _startBreeze() {
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.sfx.noiseBuffer();
      if (!src.buffer) return;
      src.loop = true;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 420;
      const g = this.ctx.createGain();
      g.gain.value = BREEZE_LEVEL[this.block] ?? 0.05;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.025;
      lfo.connect(lfoGain);
      lfoGain.connect(g.gain);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start();
      lfo.start();
      this._breezeGain = g;
    } catch (e) {
      console.warn('[audio] breeze failed', e);
    }
  }

  /** Soft pad (two detuned triangles) + a slow pentatonic pluck melody. */
  _startMusic() {
    try {
      const ctx = this.ctx;
      const musicGain = ctx.createGain();
      musicGain.gain.value = MUSIC_LEVEL[this.block] ?? 1.0;
      musicGain.connect(this.master);
      this._musicGain = musicGain;
      // Pad: C3 + G3, very quiet, slow breathing gain.
      const padGain = ctx.createGain();
      padGain.gain.value = 0.018;
      const padLfo = ctx.createOscillator();
      padLfo.frequency.value = 0.05;
      const padLfoGain = ctx.createGain();
      padLfoGain.gain.value = 0.008;
      padLfo.connect(padLfoGain);
      padLfoGain.connect(padGain.gain);
      for (const f of [130.81, 196.0]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        o.connect(padGain);
        o.start();
      }
      padGain.connect(musicGain);
      padLfo.start();
      // Melody: one soft pluck, random-walk on the pentatonic.
      const pluck = () => {
        if (!this.ctx) return;
        try {
          this._melodyIdx = Math.max(
            0,
            Math.min(
              PENTA.length - 1,
              this._melodyIdx +
                (Math.random() < 0.5 ? -1 : 1) +
                (Math.random() < 0.3 ? (Math.random() < 0.5 ? -1 : 1) : 0)
            )
          );
          const t0 = this.ctx.currentTime + 0.02;
          const o = this.ctx.createOscillator();
          o.type = 'sine';
          o.frequency.value = PENTA[this._melodyIdx];
          const og = this.ctx.createGain();
          og.gain.setValueAtTime(0, t0);
          og.gain.linearRampToValueAtTime(0.05, t0 + 0.05);
          og.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
          o.connect(og);
          og.connect(musicGain);
          o.start(t0);
          o.stop(t0 + 1.5);
        } catch (e) {
          console.warn('[audio] pluck failed', e);
        }
        this._musicTimer = setTimeout(pluck, 700 + Math.random() * 600);
      };
      this._musicTimer = setTimeout(pluck, 1200);
    } catch (e) {
      console.warn('[audio] music failed', e);
    }
  }

  /** (Re)schedule the repeating wildlife call for the current block. */
  _scheduleWildlife() {
    clearTimeout(this._wildlifeTimer);
    this._wildlifeTimer = null;
    if (!this.ctx) return;
    const isNight = this.block === 'evening' || this.block === 'night';
    const isDay = this.block === 'morning' || this.block === 'afternoon';
    if (!isDay && !isNight) return;
    const delay = isDay
      ? this.block === 'afternoon'
        ? 6000 + Math.random() * 9000 // afternoon: sparser birds
        : 4000 + Math.random() * 8000 // morning: regular birds
      : 2500 + Math.random() * 5000; // evening/night: crickets
    this._wildlifeTimer = setTimeout(() => {
      if (isDay) this._birdChirp();
      else this._cricketChirp();
      this._scheduleWildlife();
    }, delay);
  }

  /** One bird chirp: a few short sine blips sliding up then down. */
  _birdChirp() {
    if (!this.ctx || this.muted) return;
    try {
      const t0 = this.ctx.currentTime + 0.05;
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0, t0);
      const f = 2200 + Math.random() * 1200;
      o.frequency.setValueAtTime(f, t0);
      o.frequency.exponentialRampToValueAtTime(f * 1.4, t0 + 0.08);
      o.frequency.exponentialRampToValueAtTime(f * 0.9, t0 + 0.16);
      og.gain.linearRampToValueAtTime(0.05, t0 + 0.02);
      og.gain.linearRampToValueAtTime(0, t0 + 0.2);
      o.connect(og);
      og.connect(this.master);
      o.start(t0);
      o.stop(t0 + 0.25);
      // Half the time, a quick second chirp follows.
      if (Math.random() < 0.5) {
        setTimeout(() => this._birdChirp(), 180);
      }
    } catch (e) {
      console.warn('[audio] bird chirp failed', e);
    }
  }

  /** One cricket call: a rapid triplet of high, soft chirps (~4.2 kHz). */
  _cricketChirp() {
    if (!this.ctx || this.muted) return;
    try {
      for (let i = 0; i < 3; i++) {
        const t0 = this.ctx.currentTime + 0.05 + i * 0.07;
        const o = this.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = 4000 + Math.random() * 400;
        const og = this.ctx.createGain();
        og.gain.setValueAtTime(0, t0);
        og.gain.linearRampToValueAtTime(0.03, t0 + 0.01);
        og.gain.linearRampToValueAtTime(0, t0 + 0.05);
        o.connect(og);
        og.connect(this.master);
        o.start(t0);
        o.stop(t0 + 0.06);
      }
    } catch (e) {
      console.warn('[audio] cricket chirp failed', e);
    }
  }

  /** Two-note lift ding (E6 then B5, soft). */
  ding() {
    try {
      this.sfx?.ding();
    } catch (e) {
      console.warn('[audio] ding failed', e);
    }
  }

  /**
   * Short soft footstep (filtered noise tap).
   * @param {boolean} [sprint] sprinting steps are slightly louder / brighter
   */
  footstep(sprint = false) {
    try {
      this.sfx?.footstep(sprint);
    } catch (e) {
      console.warn('[audio] footstep failed', e);
    }
  }

  /** Wooden door slide: soft noise sweep + low thump. */
  doorSound() {
    try {
      this.sfx?.door();
    } catch (e) {
      console.warn('[audio] door failed', e);
    }
  }

  /** Short UI switch click. */
  click() {
    try {
      this.sfx?.click();
    } catch (e) {
      console.warn('[audio] click failed', e);
    }
  }

  /** Rickshaw bell: two soft metallic pings. */
  bell() {
    try {
      this.sfx?.bell();
    } catch (e) {
      console.warn('[audio] bell failed', e);
    }
  }

  /**
   * Toggle mute. Works before start() too (the flag is applied on start).
   * @returns {boolean} the new muted state
   */
  toggleMute() {
    this.muted = !this.muted;
    if (this.sfx) this.sfx.muted = this.muted;
    try {
      if (this.master) this.master.gain.value = this.muted ? 0 : MASTER_GAIN;
    } catch (e) {
      console.warn('[audio] mute failed', e);
    }
    bus.emit('ui:toast', { text: this.muted ? 'Muted' : 'Sound on' });
    bus.emit('audio:muted', { muted: this.muted });
    return this.muted;
  }

  /** Stop all timers and close the context. Safe to call twice. */
  dispose() {
    clearTimeout(this._wildlifeTimer);
    clearTimeout(this._musicTimer);
    this._wildlifeTimer = null;
    this._musicTimer = null;
    try {
      this.ctx?.close();
    } catch (e) {
      console.warn('[audio] close failed', e);
    }
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this._breezeGain = null;
    this._musicGain = null;
  }
}
