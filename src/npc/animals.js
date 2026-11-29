/**
 * Street animals (BRIEF A3): crows, a street cat and a street dog in Z1.
 * Procedural movement, no dialogue, no collision — they are ambience.
 * Crows circle above the tower; the cat sits by the tea stall; the dog
 * walks a small loop on the road in front of the tower. If a model is
 * missing from the pack, that animal is skipped (not faked).
 */
import * as THREE from 'three';
import { normalizeModel } from '../core/assets.js';

export class Animals {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts { assets }
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.assets = opts.assets;
    this.group = new THREE.Group();
    this.group.name = 'animals';
    this.crows = [];
    this.dog = null;
    this._t = 0;
  }

  init() {
    // Two crows circling the tower (world centre -375, -385).
    for (let i = 0; i < 2; i++) {
      const obj = this.assets.clone('crow');
      if (!obj) continue;
      const wrap = normalizeModel(obj, [0.5, 0.3, 0.5]);
      this.group.add(wrap);
      this.crows.push({ mesh: wrap, phase: i * Math.PI, radius: 14 + i * 4, height: 12 + i * 3, speed: 0.25 + i * 0.05 });
    }
    // Street cat sitting by the tea stall (-366, -368).
    const cat = this.assets.clone('cat');
    if (cat) {
      const wrap = normalizeModel(cat, [0.5, 0.35, 0.7]);
      wrap.position.set(-364.5, 0, -367);
      wrap.rotation.y = -Math.PI / 2;
      this.group.add(wrap);
    }
    // Street dog walking a loop on the road in front of the tower.
    const dog = this.assets.clone('dog');
    if (dog) {
      const wrap = normalizeModel(dog, [0.8, 0.6, 1.1]);
      this.group.add(wrap);
      this.dog = {
        mesh: wrap,
        path: [[-390, -366], [-360, -366], [-360, -363], [-390, -363]],
        seg: 0, speed: 1.0,
      };
      wrap.position.set(-390, 0, -366);
    }
    this.scene.add(this.group);
    return this;
  }

  /** @param {number} dt */
  update(dt) {
    this._t += dt;
    for (const c of this.crows) {
      const a = this._t * c.speed + c.phase;
      c.mesh.position.set(-375 + Math.cos(a) * c.radius, c.height + Math.sin(this._t * 0.7 + c.phase) * 1.5, -385 + Math.sin(a) * c.radius);
      c.mesh.rotation.y = -a;
    }
    if (this.dog) {
      const d = this.dog;
      const target = d.path[(d.seg + 1) % d.path.length];
      const dx = target[0] - d.mesh.position.x;
      const dz = target[1] - d.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.3) d.seg = (d.seg + 1) % d.path.length;
      else {
        const step = Math.min(dist, d.speed * dt);
        d.mesh.position.x += (dx / dist) * step;
        d.mesh.position.z += (dz / dist) * step;
        d.mesh.rotation.y = Math.atan2(dx, dz);
      }
    }
  }

  dispose() { this.group.removeFromParent(); }
}
