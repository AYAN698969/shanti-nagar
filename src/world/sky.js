/**
 * Sky + time blocks (BRIEF section 3): 4 lighting presets — Morning,
 * Afternoon, Evening, Night — plus setSun(elevation, azimuth) reused from
 * Stage 1. Switching time blocks fades to black first.
 */
import * as THREE from 'three';
import { bus } from '../core/events.js';

/** Lighting preset per time block. */
export const TIME_BLOCKS = {
  morning: {
    label: 'Morning', icon: '🌅', sky: 0x9fc8e8, fog: 0xbfd9e8, fogNear: 400, fogFar: 1400,
    sunColor: 0xfff2d0, sunIntensity: 2.2, hemiIntensity: 0.9,
    elevation: 35, azimuth: 120, windowGlow: 0.1, streetLights: false,
  },
  afternoon: {
    label: 'Afternoon', icon: '☀️', sky: 0x7fb8e8, fog: 0xa8c8e0, fogNear: 450, fogFar: 1500,
    sunColor: 0xffffff, sunIntensity: 2.8, hemiIntensity: 1.0,
    elevation: 65, azimuth: 200, windowGlow: 0.05, streetLights: false,
  },
  evening: {
    label: 'Evening', icon: '🌇', sky: 0xe8a06a, fog: 0xd89a72, fogNear: 300, fogFar: 1200,
    sunColor: 0xffb36b, sunIntensity: 1.6, hemiIntensity: 0.6,
    elevation: 12, azimuth: 260, windowGlow: 0.6, streetLights: true,
  },
  night: {
    label: 'Night', icon: '🌙', sky: 0x0d1b2e, fog: 0x14243a, fogNear: 200, fogFar: 900,
    sunColor: 0x8fb0ff, sunIntensity: 0.5, hemiIntensity: 0.25,
    elevation: -20, azimuth: 300, windowGlow: 1.0, streetLights: true,
  },
};

export class Sky {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.DirectionalLight} sun the engine's single shadow light
   * @param {HTMLElement} fadeEl full-screen div used for the fade to black
   */
  constructor(scene, sun, fadeEl) {
    this.scene = scene;
    this.sun = sun;
    this.fadeEl = fadeEl;
    this.current = 'morning';
    this.apply('morning', { instant: true });
  }

  /**
   * Position the sun from elevation/azimuth (degrees). Stage 1 hook.
   * @param {number} elevation degrees above the horizon
   * @param {number} azimuth degrees around Y (0 = +Z, 90 = +X)
   * @param {number} [distance] how far the light sits from the origin
   */
  setSun(elevation, azimuth, distance = 180) {
    const el = (elevation * Math.PI) / 180;
    const az = (azimuth * Math.PI) / 180;
    this.sun.position.set(
      Math.cos(el) * Math.sin(az) * distance,
      Math.sin(el) * distance,
      Math.cos(el) * Math.cos(az) * distance
    );
    this.sun.target.position.set(0, 0, 0);
    this.sun.target.updateMatrixWorld();
  }

  /**
   * Apply a time-block preset.
   * @param {string} block "morning" | "afternoon" | "evening" | "night"
   * @param {object} [opts]
   * @param {boolean} [opts.instant] skip the fade (first load)
   */
  apply(block, opts = {}) {
    const preset = TIME_BLOCKS[block];
    if (!preset) return;
    const doApply = () => {
      this.current = block;
      this.scene.background = new THREE.Color(preset.sky);
      this.scene.fog = new THREE.Fog(preset.fog, preset.fogNear, preset.fogFar);
      this.sun.color.setHex(preset.sunColor);
      this.sun.intensity = preset.sunIntensity;
      this.setSun(preset.elevation, preset.azimuth);
      const hemi = this.scene.children.find((o) => o.isHemisphereLight);
      if (hemi) hemi.intensity = preset.hemiIntensity;
      bus.emit('sky:changed', { block, preset });
    };
    if (opts.instant || !this.fadeEl) {
      doApply();
      return;
    }
    // Fade to black, swap the preset, fade back in.
    this.fadeEl.style.transition = 'opacity 0.4s';
    this.fadeEl.style.opacity = '1';
    setTimeout(() => {
      doApply();
      this.fadeEl.style.opacity = '0';
    }, 450);
  }

  /** @returns {string} current time-block id */
  get block() { return this.current; }

  /** @returns {object} current preset */
  get preset() { return TIME_BLOCKS[this.current]; }
}
