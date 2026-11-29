/**
 * Crowds (P2 life system): cheap instanced pedestrians walking the road
 * graph. Two InstancedMeshes (bodies + heads) = 2 draw calls for the
 * whole city. Low: 40 walkers, High: 120. They walk node to node on a
 * sidewalk offset and pause when the player is right in front of them.
 */
import * as THREE from 'three';

const BODY_COLS = [0xd62828, 0x2a9d8f, 0x3a6ea5, 0xf4d35e, 0x7fb069, 0x9b5de5, 0xe36414, 0xef476f];
const SKIN_COLS = [0xc68e5e, 0x8d5524, 0xe0ac69, 0x6b4226];
/** Road-graph nodes pedestrians must never walk to (interiors, doors, rooftops). */
const NO_WALK = new Set([
  'loc_lift', 'loc_flat_7b', 'loc_tower_door', 'loc_tower',
  'loc_school', 'loc_clinic', 'loc_booking_hall', 'loc_rooftop',
]);

export class Crowds {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts { roads, quality }
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.roads = opts.roads;
    this.count = opts.quality?.tierId === 'low' ? 40 : 120;
    this.walkers = [];
    this.group = new THREE.Group();
    this.group.name = 'crowds';
    this._dummy = new THREE.Object3D();
  }

  init() {
    const bodyGeo = new THREE.CylinderGeometry(0.26, 0.3, 1.05, 8);
    const headGeo = new THREE.SphereGeometry(0.16, 8, 6);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const headMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    this.bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, this.count);
    this.heads = new THREE.InstancedMesh(headGeo, headMat, this.count);
    this.bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Instances span the whole city, so the default bounding sphere
    // would cull them wrongly — always draw (still 2 draw calls).
    this.bodies.frustumCulled = false;
    this.heads.frustumCulled = false;
    const nodes = new Map(this.roads.nodes.map((n) => [n.id, n]));
    const edges = this.roads.edges.filter(([a, b]) => !NO_WALK.has(a) && !NO_WALK.has(b));
    for (let i = 0; i < this.count; i++) {
      const [a, b] = edges[i % edges.length];
      this.walkers.push(this._walker(nodes.get(a), nodes.get(b), Math.random(), (i % 2 ? 1 : -1) * 2));
      this.bodies.setColorAt(i, new THREE.Color(BODY_COLS[i % BODY_COLS.length]));
      this.heads.setColorAt(i, new THREE.Color(SKIN_COLS[i % SKIN_COLS.length]));
    }
    this.bodies.instanceColor.needsUpdate = true;
    this.heads.instanceColor.needsUpdate = true;
    this.group.add(this.bodies);
    this.group.add(this.heads);
    this.scene.add(this.group);
    this._layout(0);
    return this;
  }

  _walker(a, b, t, side) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    return { a, b, t, len, dirX: dx / len, dirZ: dz / len, speed: 0.8 + Math.random() * 0.5, side };
  }

  /** Position a walker on its edge (sidewalk offset to the left/right). */
  _pos(w) {
    const x = w.a.x + (w.b.x - w.a.x) * w.t + w.dirZ * w.side;
    const z = w.a.z + (w.b.z - w.a.z) * w.t - w.dirX * w.side;
    return { x, z };
  }

  /** Place every instance matrix (called once at init, then per frame). */
  _layout(dt) {
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      const p = this._pos(w);
      const yaw = Math.atan2(w.dirX, w.dirZ);
      this._dummy.position.set(p.x, 0.88, p.z);
      this._dummy.rotation.set(0, yaw, 0);
      this._dummy.updateMatrix();
      this.bodies.setMatrixAt(i, this._dummy.matrix);
      this._dummy.position.set(p.x, 1.58, p.z);
      this._dummy.updateMatrix();
      this.heads.setMatrixAt(i, this._dummy.matrix);
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
  }

  /** @param {number} dt @param {{x:number,z:number}} player */
  update(dt, player) {
    const nodes = this._nodes || (this._nodes = new Map(this.roads.nodes.map((n) => [n.id, n])));
    const edges = this._edges || (this._edges = this.roads.edges.filter(([a, b]) => !NO_WALK.has(a) && !NO_WALK.has(b)));
    for (const w of this.walkers) {
      const p = this._pos(w);
      // Pause when the player is right in front (about an arm's length).
      if (player && Math.hypot(player.x - p.x, player.z - p.z) < 1.2) continue;
      w.t += (w.speed * dt) / w.len;
      if (w.t >= 1) {
        // Pick a new edge out of the arrival node (not the one we came on).
        const next = edges.filter(([a, b]) => (a === w.b.id || b === w.b.id) && a !== w.a.id && b !== w.a.id);
        const pick = (next.length ? next : edges)[Math.floor(Math.random() * (next.length ? next.length : edges.length))];
        const [na, nb] = pick[0] === w.b.id ? [nodes.get(pick[0]), nodes.get(pick[1])] : [nodes.get(pick[1]), nodes.get(pick[0])];
        Object.assign(w, this._walker(na, nb, 0, w.side));
      }
    }
    this._layout(dt);
  }

  dispose() { this.group.removeFromParent(); }
}
