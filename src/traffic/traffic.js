/**
 * Traffic (P2 life system): rickshaws, CNGs, motorbikes and bicycles
 * driving the road graph, left-hand rule (eastbound on the north side,
 * westbound on the south side). Low: <= 6 moving, High: 12. They stop
 * if the player is within 4 m ahead, like the tower street vehicles.
 * No driving physics — these are background traffic, never driven.
 */
import * as THREE from 'three';
import { normalizeModel } from '../core/assets.js';

const MODELS = [
  { model: 'auto_rickshaw', size: [1.4, 1.5, 2.4], speed: 6 },
  { model: 'motorbike', size: [0.6, 1.1, 1.9], speed: 8 },
  { model: 'bicycle', size: [0.5, 1.0, 1.7], speed: 4 },
  { model: 'car', size: [1.8, 1.5, 4.2], speed: 7 },
];
/** Road-graph nodes traffic must never drive to (interiors, doors, rooftops). */
const NO_DRIVE = new Set([
  'loc_lift', 'loc_flat_7b', 'loc_tower_door', 'loc_tower',
  'loc_school', 'loc_clinic', 'loc_booking_hall', 'loc_rooftop',
]);
const LANE = 2; // metres left of the direction of travel
const STOP_DIST = 4;

export class Traffic {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts { assets, roads, quality }
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.assets = opts.assets;
    this.roads = opts.roads;
    this.count = opts.quality?.tierId === 'low' ? 6 : 12;
    this.list = [];
    this.group = new THREE.Group();
    this.group.name = 'traffic';
  }

  init() {
    const nodes = new Map(this.roads.nodes.map((n) => [n.id, n]));
    const edges = this.roads.edges.filter(([a, b]) => !NO_DRIVE.has(a) && !NO_DRIVE.has(b));
    this._nodes = nodes;
    this._edges = edges;
    for (let i = 0; i < this.count; i++) {
      const m = MODELS[i % MODELS.length];
      const obj = this.assets.clone(m.model);
      if (!obj) continue;
      const wrap = normalizeModel(obj, m.size);
      wrap.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.group.add(wrap);
      const v = { mesh: wrap, speed: m.speed, model: m.model };
      this._placeOnRandomEdge(v);
      this.list.push(v);
    }
    this.scene.add(this.group);
    return this;
  }

  _placeOnRandomEdge(v) {
    const [a, b] = this._edges[Math.floor(Math.random() * this._edges.length)];
    const flip = Math.random() < 0.5;
    const from = flip ? this._nodes.get(b) : this._nodes.get(a);
    const to = flip ? this._nodes.get(a) : this._nodes.get(b);
    this._setEdge(v, from, to, Math.random());
  }

  _setEdge(v, from, to, t) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    v.from = from; v.to = to; v.t = t; v.len = len;
    v.dirX = dx / len; v.dirZ = dz / len;
    // Left-hand rule: keep left of the direction of travel.
    v.x = from.x + dx * t + v.dirZ * LANE;
    v.z = from.z + dz * t - v.dirX * LANE;
    v.mesh.position.set(v.x, 0, v.z);
    v.mesh.rotation.y = Math.atan2(v.dirX, v.dirZ);
  }

  /** @param {number} dt @param {{x:number,z:number}} player */
  update(dt, player) {
    for (const v of this.list) {
      // Stop if the player is within 4 m ahead.
      let blocked = false;
      if (player) {
        const dxp = player.x - v.x;
        const dzp = player.z - v.z;
        const ahead = dxp * v.dirX + dzp * v.dirZ;
        if (ahead > 0 && Math.hypot(dxp, dzp) < STOP_DIST) blocked = true;
      }
      if (!blocked) {
        v.t += (v.speed * dt) / v.len;
        if (v.t >= 1) {
          // Next edge out of the arrival node (not the one we came on).
          const next = this._edges.filter(([a, b]) => (a === v.to.id || b === v.to.id) && a !== v.from.id && b !== v.from.id);
          const pick = (next.length ? next : this._edges)[Math.floor(Math.random() * (next.length ? next.length : this._edges.length))];
          const [na, nb] = pick[0] === v.to.id
            ? [this._nodes.get(pick[0]), this._nodes.get(pick[1])]
            : [this._nodes.get(pick[1]), this._nodes.get(pick[0])];
          this._setEdge(v, na, nb, 0);
        } else {
          v.x = v.from.x + (v.to.x - v.from.x) * v.t + v.dirZ * LANE;
          v.z = v.from.z + (v.to.z - v.from.z) * v.t - v.dirX * LANE;
          v.mesh.position.set(v.x, 0, v.z);
        }
      }
    }
  }

  dispose() { this.group.removeFromParent(); }
}
