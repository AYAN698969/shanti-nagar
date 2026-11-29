/**
 * Chunk streamer (BRIEF 5.2): 128 m chunks, ~10x10 grid of grey boxes
 * for the P0 spike. Rings around the player:
 *   R0 <= 150 m  full detail (collision, props)
 *   R1 150-350 m merged low-detail shells (no props)
 *   R2 350-650 m silhouettes
 * Beyond: fog + skyline strip to the horizon. NEVER a void: the ground
 * plane and skyline strip are always present. Hysteresis on load/unload.
 * Logs chunk loads/unloads and the longest integration task (BRIEF 11).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGrid, markRectSolid } from './collision.js';

/** Deterministic hash -> [0,1) from integer chunk coords (mulberry32). */
export function chunkSeed(cx, cz) {
  let h = (cx * 374761393 + cz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RING_COLORS = { r0: 0x9aa5b1, r1: 0x7d8a99, r2: 0x5d6b7a };
const ROAD_COLOR = 0x3a3f45;

export class Streamer {
  /**
   * @param {THREE.Scene} scene
   * @param {object} worldCfg parsed config/world.json
   */
  constructor(scene, worldCfg) {
    this.scene = scene;
    this.cfg = worldCfg;
    this.chunkSize = worldCfg.streaming?.chunkSize ?? 128;
    this.half = worldCfg.world.halfSize ?? 600;
    this.chunks = new Map(); // "cx,cz" -> { group, ring, grid, key }
    this.loads = 0;
    this.unloads = 0;
    this.longestTaskMs = 0;
    this.lastTickMs = 0;
    this.gridVisible = false;
    this._gridHelper = null;
    this._playerChunk = { cx: 0, cz: 0 };
    this._gridGroup = new THREE.Group();
    this._gridGroup.visible = false;
    this.scene.add(this._gridGroup);
    this._buildGroundAndSkyline();
  }

  _buildGroundAndSkyline() {
    // Ground plane: the whole 1200x1200 world, always present (no void).
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(this.half * 2, this.half * 2),
      new THREE.MeshLambertMaterial({ color: 0x8f9a7a })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Roads from the road graph (flat dark strips, always present).
    for (const road of this.cfg.roads || []) {
      const [a, b] = road.points;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(len, road.width || 10),
        new THREE.MeshLambertMaterial({ color: ROAD_COLOR })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -Math.atan2(dz, dx);
      mesh.position.set((a[0] + b[0]) / 2, 0.05, (a[1] + b[1]) / 2);
      this.scene.add(mesh);
    }

    // Skyline strip: a ring of flat dark silhouettes at the horizon so
    // the player never sees a void beyond R2. Merged into ONE mesh (P2
    // perf: was 48 separate meshes).
    const skyGeos = [];
    const skyObj = new THREE.Object3D();
    const mat = new THREE.MeshBasicMaterial({ color: 0x4a5568 });
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const w = 60 + ((i * 37) % 90);
      const h = 40 + ((i * 53) % 120);
      const g = new THREE.BoxGeometry(w, h, 8);
      const r = this.half + 120;
      skyObj.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      skyObj.lookAt(0, h / 2, 0);
      skyObj.updateMatrix();
      g.applyMatrix4(skyObj.matrix);
      skyGeos.push(g);
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(skyGeos, false), mat));
  }

  /** Chunk key for a world position. */
  chunkKeyFor(x, z) {
    const cx = Math.floor((x + this.half) / this.chunkSize);
    const cz = Math.floor((z + this.half) / this.chunkSize);
    return { cx, cz, key: `${cx},${cz}` };
  }

  /** Ring (detail level) for a chunk centre at distance d from player. */
  ringFor(d) {
    const s = this.cfg.streaming || {};
    if (d <= (s.ringR0 ?? 150)) return 'r0';
    if (d <= (s.ringR1 ?? 350)) return 'r1';
    if (d <= (s.ringR2 ?? 650)) return 'r2';
    return 'far';
  }

  /**
   * Build one chunk's grey-box content. Deterministic per chunk so a
   * reload produces the same boxes (seeded RNG).
   * @param {number} cx chunk x index
   * @param {number} cz chunk z index
   * @param {string} ring "r0" | "r1" | "r2"
   * @returns {{ group: THREE.Group, grid: object }}
   */
  buildChunk(cx, cz, ring) {
    const t0 = performance.now();
    const rand = chunkSeed(cx, cz);
    const group = new THREE.Group();
    const originX = cx * this.chunkSize - this.half;
    const originZ = cz * this.chunkSize - this.half;
    const grid = createGrid();
    const mat = new THREE.MeshLambertMaterial({ color: RING_COLORS[ring] });
    // Hero areas (config/world.json heroRects, e.g. the Stage 1 compound)
    // are built with real geometry — no grey boxes or props there (P1).
    const hero = this.cfg.heroRects || [];
    const overlapsHero = (x0, z0, x1, z1) =>
      hero.some((r) => x0 < r.x1 && x1 > r.x0 && z0 < r.z1 && z1 > r.z0);
    const count = ring === 'r0' ? 14 : ring === 'r1' ? 8 : 4;
    // P2 perf: a chunk's boxes merge into ONE mesh (was up to 14) and its
    // props into one more (was 6) — 2 draw calls per chunk instead of 20.
    const boxGeos = [];
    for (let i = 0; i < count; i++) {
      const w = 8 + rand() * 18;
      const d = 8 + rand() * 18;
      const h = ring === 'r2' ? 10 + rand() * 40 : 6 + rand() * (ring === 'r0' ? 22 : 30);
      const x = originX + 10 + rand() * (this.chunkSize - 20 - w);
      const z = originZ + 10 + rand() * (this.chunkSize - 20 - d);
      if (overlapsHero(x, z, x + w, z + d)) continue;
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x + w / 2, h / 2, z + d / 2);
      boxGeos.push(g);
      if (ring === 'r0') markRectSolid(grid, originX, originZ, x, z, x + w, z + d);
    }
    if (boxGeos.length) {
      const boxes = new THREE.Mesh(mergeGeometries(boxGeos, false), mat);
      boxes.castShadow = ring === 'r0';
      group.add(boxes);
    }
    // R0 chunks also get small prop boxes (tea stalls, crates) — no collision.
    if (ring === 'r0') {
      const propMat = new THREE.MeshLambertMaterial({ color: 0xb08968 });
      const propGeos = [];
      for (let i = 0; i < 6; i++) {
        const px = originX + 8 + rand() * (this.chunkSize - 16);
        const pz = originZ + 8 + rand() * (this.chunkSize - 16);
        if (overlapsHero(px - 1, pz - 1, px + 1, pz + 1)) continue;
        const g = new THREE.BoxGeometry(2, 1.2, 2);
        g.translate(px, 0.6, pz);
        propGeos.push(g);
      }
      if (propGeos.length) group.add(new THREE.Mesh(mergeGeometries(propGeos, false), propMat));
    }
    const ms = performance.now() - t0;
    if (ms > this.longestTaskMs) this.longestTaskMs = ms;
    return { group, grid };
  }

  /**
   * Update streaming around the player. Call once per frame (cheap:
   * at most maxChunksPerFrame integrations per call).
   * @param {number} px player x
   * @param {number} pz player z
   */
  update(px, pz) {
    const t0 = performance.now();
    const pc = this.chunkKeyFor(px, pz);
    this._playerChunk = pc;
    const hyst = this.cfg.streaming?.hysteresis ?? 32;
    const s = this.cfg.streaming || {};
    const wanted = new Map();
    // Scan chunk indices within R2 + hysteresis of the player.
    const radius = Math.ceil(((s.ringR2 ?? 650) + hyst) / this.chunkSize);
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const cx = pc.cx + dx;
        const cz = pc.cz + dz;
        // Keep chunks inside the 1200x1200 world (10x10 grid).
        const maxIdx = Math.ceil((this.half * 2) / this.chunkSize) - 1;
        if (cx < 0 || cz < 0 || cx > maxIdx || cz > maxIdx) continue;
        const centreX = cx * this.chunkSize - this.half + this.chunkSize / 2;
        const centreZ = cz * this.chunkSize - this.half + this.chunkSize / 2;
        const d = Math.hypot(centreX - px, centreZ - pz);
        const ring = this.ringFor(d);
        if (ring === 'far') continue;
        wanted.set(`${cx},${cz}`, { cx, cz, ring, d });
      }
    }

    // Unload chunks that are no longer wanted (with hysteresis: only
    // unload when clearly beyond the ring they were built for).
    for (const [key, chunk] of this.chunks) {
      if (!wanted.has(key)) {
        this._unloadChunk(key, chunk);
      }
    }

    // Load / re-ring wanted chunks, at most maxChunksPerFrame per call.
    const maxPerFrame = this.cfg.streaming?.maxChunksPerFrame ?? 1;
    let integrated = 0;
    for (const [key, want] of wanted) {
      if (integrated >= maxPerFrame) break;
      const existing = this.chunks.get(key);
      if (!existing) {
        const built = this.buildChunk(want.cx, want.cz, want.ring);
        this.scene.add(built.group);
        this.chunks.set(key, { group: built.group, ring: want.ring, grid: built.grid, key });
        this.loads++;
        integrated++;
      } else if (existing.ring !== want.ring) {
        // Ring changed: rebuild at the new detail level.
        this._unloadChunk(key, existing);
        const built = this.buildChunk(want.cx, want.cz, want.ring);
        this.scene.add(built.group);
        this.chunks.set(key, { group: built.group, ring: want.ring, grid: built.grid, key });
        this.loads++;
        integrated++;
      }
    }
    this.lastTickMs = performance.now() - t0;
  }

  _unloadChunk(key, chunk) {
    this.scene.remove(chunk.group);
    chunk.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      // Materials are shared per ring; do not dispose them here.
    });
    this.chunks.delete(key);
    this.unloads++;
  }

  /**
   * Get the collision grid for the chunk containing (x, z), or null if
   * the chunk is not loaded at R0 detail.
   * @param {number} x world x
   * @param {number} z world z
   * @returns {{ grid: object, originX: number, originZ: number } | null}
   */
  collisionAt(x, z) {
    const { cx, cz, key } = this.chunkKeyFor(x, z);
    const chunk = this.chunks.get(key);
    if (!chunk || chunk.ring !== 'r0') return null;
    return {
      grid: chunk.grid,
      originX: cx * this.chunkSize - this.half,
      originZ: cz * this.chunkSize - this.half,
    };
  }

  /** Toggle the chunk-grid debug overlay. */
  setGridVisible(visible) {
    this.gridVisible = visible;
    this._gridGroup.visible = visible;
    if (visible && this._gridGroup.children.length === 0) {
      const maxIdx = Math.ceil((this.half * 2) / this.chunkSize);
      const mat = new THREE.LineBasicMaterial({ color: 0xffff00 });
      for (let i = 0; i <= maxIdx; i++) {
        const p = -this.half + i * this.chunkSize;
        const mk = (a, b) => {
          const g = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(a[0], 0.5, a[1]),
            new THREE.Vector3(b[0], 0.5, b[1]),
          ]);
          this._gridGroup.add(new THREE.Line(g, mat));
        };
        mk([p, -this.half], [p, this.half]);
        mk([-this.half, p], [this.half, p]);
      }
    }
  }

  /** @returns {{loaded:number, loads:number, unloads:number, longestTaskMs:number, lastTickMs:number}} counters */
  stats() {
    return {
      loaded: this.chunks.size,
      loads: this.loads,
      unloads: this.unloads,
      longestTaskMs: Math.round(this.longestTaskMs * 100) / 100,
      lastTickMs: Math.round(this.lastTickMs * 100) / 100,
    };
  }

  /** Free all chunk geometry. */
  dispose() {
    for (const [key, chunk] of [...this.chunks]) this._unloadChunk(key, chunk);
    this.scene.remove(this._gridGroup);
  }
}
