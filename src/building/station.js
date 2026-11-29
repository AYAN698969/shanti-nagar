/**
 * Station (Zone 5): railway station, footbridge, bus stand — south-east
 * quadrant (x 200..600, z -200..200), on Station Road (x = 400).
 *
 * - Booking hall (x 310..340, z 108..128): walk-in interior, EAST door
 *   facing the road across the forecourt (the P2 shops-facing-away
 *   lesson, kept from the P3 ghat / P4 park pattern). Ticket counter,
 *   three ticket windows, queue spots, benches.
 * - Station hall / concourse (x 415..445, z -12..8): walk-in, WEST door
 *   facing the road. Benches, notice board, clock.
 * - Platform 1 (x 450..474) and platform 2 (x 498..522), tracks between
 *   them (x 478..494). The tracks are blocked except at the footbridge
 *   corridor (z 50..60) — same ground-level-deck trick as the P3 ghat
 *   bridge (this engine has no height regions, so the footbridge deck
 *   is at ground level with railings, pillars and steps at both ends).
 * - The evening train (3 carriages on track 1) is only visible in the
 *   evening — the m_z5_photo_train target. setTrainVisible() is called
 *   from the sky:changed wiring in main.js.
 * - Bus stand (x 300..390, z 150..190): shelter, parked bus, timetable
 *   board, three timetable shops.
 *
 * Procedural geometry + reused Z1-pack props (benches, streetlights,
 * trees, crates); no new downloads, 0 new MB. Static geometry merged
 * per material where it is cheap to do so.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Collider2D } from './collider.js';
import { normalizeModel } from '../core/assets.js';
import { signTexture } from './materials.js';

/** Station area (world coords) — also the heroRect in config/world.json. */
export const STATION = { x0: 200, z0: -200, x1: 600, z1: 200 };

/** Collect BoxGeometries (translated) for one merged mesh. */
function merged(geos, mat) {
  if (!geos.length) return null;
  const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function boxAt(geos, w, h, d, x, y, z, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  geos.push(g);
}
function planeAt(geos, w, d, x, y, z) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  geos.push(g);
}
function cylAt(geos, rt, rb, h, seg, x, y, z, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  geos.push(g);
}

/**
 * Merge a set of positioned GLB clones (same model) into one mesh per
 * material. P7: the station's 8 benches + 9 streetlights + 6 palms +
 * 3 crates were ~41 draw calls in the park-south view; the clones share
 * materials (SkeletonUtils.clone), so one merged mesh per material keeps
 * the look identical. Static props only — colliders are registered
 * separately and interactables never include these. Throws if the
 * geometries cannot merge; the caller falls back to adding the wraps.
 */
function mergeClones(wraps) {
  const buckets = new Map(); // material -> { geos, castShadow, receiveShadow }
  for (const w of wraps) {
    w.updateMatrixWorld(true);
    w.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      let b = buckets.get(o.material);
      if (!b) {
        b = { geos: [], castShadow: !!o.castShadow, receiveShadow: !!o.receiveShadow };
        buckets.set(o.material, b);
      }
      b.geos.push(g);
    });
  }
  const out = [];
  for (const [mat, b] of buckets) {
    if (!b.geos.length) continue;
    const m = new THREE.Mesh(mergeGeometries(b.geos, false), mat);
    m.castShadow = b.castShadow; m.receiveShadow = b.receiveShadow;
    out.push(m);
  }
  return out;
}

const BUS_SHOPS = [
  { id: 'loc_bus_shop_a', x: 315, z: 165 },
  { id: 'loc_bus_shop_b', x: 345, z: 165 },
  { id: 'loc_bus_shop_c', x: 375, z: 165 },
];

export class Station {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts { assets, mats }
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.assets = opts.assets;
    this.mats = opts.mats;
    this.collider = new Collider2D();
    this.group = new THREE.Group();
    this.group.name = 'station';
    this._train = null;
    this._trainVisible = false;
    // P8 arriving-train animation: when the evening block starts while
    // the player is near the station, the train slides in from 120 m
    // south (off the platform) at 20 m/s and stops AT the platform
    // (~6 s). Far away / on load-in-evening it simply stands at the
    // platform, as before — the photo mission only needs it there.
    this._trainArriving = false;
    this._trainArriveZ = 0;
    // Merge buckets: static boxes/planes collected per material across
    // all station builders, merged into one mesh each at the end of
    // init() (the station was 138 meshes; the park-south view showed
    // ~122 of them, on top of ~130 streamer + ~58 NPC calls).
    this._woodGeos = [];
    this._tinGeos = [];
    this._slabGeos = [];
    this._lineGeos = [];
    this._railGeos = [];
    this._groundGeos = [];
    this._wheelGeos = [];
    this._ceilGeos = []; // P7: warm ceiling panels (one merged mesh)
    this._floorGeos = []; // P7: warm tile room floors (one merged mesh)
    this._luggageMesh = null;
    this._porterBagMesh = null;
    // P7: GLB clone sets merged into one mesh per material at the end
    // of init() (benches / streetlights / palms / crates).
    this._benchWraps = [];
    this._lampWraps = [];
    this._palmWraps = [];
    this._crateWraps = [];
  }

  init() {
    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
    const tinMat = new THREE.MeshStandardMaterial({ color: 0x5a6a7a, roughness: 0.6, metalness: 0.4 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x8a8f93, roughness: 0.4, metalness: 0.7 });

    this._buildGround();
    this._buildBookingHall({ add, woodMat, tinMat });
    this._buildStationHall({ add, woodMat, tinMat });
    this._buildPlatforms({ add, woodMat, railMat });
    this._buildFootbridge({ add, woodMat });
    this._buildTrain({ add });
    this._buildBusStand({ add, woodMat, tinMat });
    this._buildLuggage({ add });
    this._buildGreenery();
    this._buildTrackColliders();
    // One merged mesh per material for the collected static geometry.
    const buckets = [
      [this._woodGeos, new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 })],
      [this._tinGeos, new THREE.MeshStandardMaterial({ color: 0x5a6a7a, roughness: 0.85, metalness: 0 })],
      [this._slabGeos, new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 1 })],
      [this._lineGeos, new THREE.MeshStandardMaterial({ color: 0xf4d35e, roughness: 0.9 })],
      [this._railGeos, new THREE.MeshStandardMaterial({ color: 0x8a8f93, roughness: 0.4, metalness: 0.7 })],
      [this._groundGeos, this.mats.footpath],
      [this._wheelGeos, new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 })],
      // P7: warm ceiling panels (slight emissive so the ceiling never
      // reads as a black band at grazing angles) + warm tile floors.
      [this._ceilGeos, new THREE.MeshStandardMaterial({ color: 0xf2e8d5, emissive: 0x3a2a12, roughness: 0.9, side: THREE.DoubleSide })],
      [this._floorGeos, this.mats.floorTile],
    ];
    for (const [geos, mat] of buckets) {
      const m = merged(geos, mat);
      if (m) this.group.add(m);
    }
    // P7: merge the GLB clone sets (benches / streetlights / palms /
    // crates) into one mesh per material. On any merge failure the
    // original wraps are added instead, so the station still builds.
    for (const [set, label] of [
      [this._benchWraps, 'bench'], [this._lampWraps, 'streetlight'],
      [this._palmWraps, 'tree_palm'], [this._crateWraps, 'veg_crate'],
    ]) {
      try {
        for (const m of mergeClones(set)) this.group.add(m);
      } catch (e) {
        console.warn(`[station] ${label} clone merge failed, using wraps`, e);
        for (const w of set) this.group.add(w);
      }
    }
    this.scene.add(this.group);
    return this;
  }

  /** Forecourt, plaza, platform aprons and the bus-stand yard. */
  _buildGround() {
    planeAt(this._groundGeos, 60, 42, 370, 0.01, 110);
    planeAt(this._groundGeos, 18, 64, 407, 0.01, 0);
    planeAt(this._groundGeos, 95, 42, 345, 0.01, 170);
    planeAt(this._groundGeos, 80, 145, 486, 0.01, 0);
  }

  /**
   * One walk-in room. doorSide: 'south' (gap in the south wall, as in
   * the park rooms), 'east' (gap in the east wall) or 'west' (gap in
   * the west wall). Two ceiling lights: the P4 school/clinic ceilings
   * rendered near-black with a single light.
   */
  _buildRoom(s, { add, woodMat, tinMat }) {
    const { x0, z0, x1, z1, door, doorSide, sign, signRy } = s;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const wallMat = this.mats.plaster;
    const wallGeos = [];
    const wall = (x, z, w, d) => {
      boxAt(wallGeos, w, 3, d, x, 1.5, z);
      this.collider.addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    };
    if (doorSide === 'south') {
      wall(cx, z0 + 0.15, x1 - x0, 0.3);
      wall(x1 - 0.15, cz, 0.3, z1 - z0);
      wall(x0 + 0.15, cz, 0.3, z1 - z0);
      wall((x0 + door[0]) / 2, z1 - 0.15, door[0] - x0, 0.3);
      wall((door[1] + x1) / 2, z1 - 0.15, x1 - door[1], 0.3);
      boxAt(wallGeos, door[1] - door[0], 0.9, 0.3, cx, 2.55, z1 - 0.15);
    } else if (doorSide === 'east') {
      // North + south walls full; west wall full; east wall split by the door gap.
      wall(cx, z0 + 0.15, x1 - x0, 0.3);
      wall(cx, z1 - 0.15, x1 - x0, 0.3);
      wall(x0 + 0.15, cz, 0.3, z1 - z0);
      wall(x1 - 0.15, (z0 + door[0]) / 2, 0.3, door[0] - z0);
      wall(x1 - 0.15, (door[1] + z1) / 2, 0.3, z1 - door[1]);
      boxAt(wallGeos, 0.3, 0.9, door[1] - door[0], x1 - 0.15, 2.55, cz);
    } else {
      // West door (station hall): mirror of the east-door case.
      wall(cx, z0 + 0.15, x1 - x0, 0.3);
      wall(cx, z1 - 0.15, x1 - x0, 0.3);
      wall(x1 - 0.15, cz, 0.3, z1 - z0);
      wall(x0 + 0.15, (z0 + door[0]) / 2, 0.3, door[0] - z0);
      wall(x0 + 0.15, (door[1] + z1) / 2, 0.3, z1 - door[1]);
      boxAt(wallGeos, 0.3, 0.9, door[1] - door[0], x0 + 0.15, 2.55, cz);
    }
    const walls = merged(wallGeos, wallMat);
    if (walls) this.group.add(walls);
    boxAt(this._tinGeos, x1 - x0 + 1, 0.12, z1 - z0 + 1, cx, 3.1, cz);
    // P7: warm ceiling panel just under the tin roof (see _ceilGeos).
    const ceilGeo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    ceilGeo.rotateX(Math.PI / 2); // face down
    ceilGeo.translate(cx, 2.98, cz);
    this._ceilGeos.push(ceilGeo);
    for (const lx of [cx - (x1 - x0) / 4, cx + (x1 - x0) / 4]) {
      // P5 probe: intensity 8 + decay 2 left the ceiling near-black
      // (physical falloff: ~8/56 at the room centre). 30 / 18 / 1
      // lights the whole room; the fixture reads as a ceiling light.
      const light = new THREE.PointLight(0xffe6b8, 30, 18, 1);
      light.position.set(lx, 2.6, cz);
      this.group.add(light);
    }
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 1.2),
      new THREE.MeshStandardMaterial({ map: signTexture(sign[0], sign[1], sign[2]), roughness: 0.9 })
    );
    if (doorSide === 'east') signMesh.position.set(x1 + 0.2, 3.6, cz);
    else if (doorSide === 'west') signMesh.position.set(x0 - 0.2, 3.6, cz);
    else signMesh.position.set(cx, 3.6, z1 + 0.2);
    if (signRy) signMesh.rotation.y = signRy;
    this.group.add(signMesh);
    // P7: warm tile floor (was the grey-green paver).
    planeAt(this._floorGeos, x1 - x0, z1 - z0, cx, 0.02, cz);
    return { cx, cz };
  }

  /** Booking hall: counter, three ticket windows, queue spots, benches. */
  _buildBookingHall({ add, woodMat, tinMat }) {
    const { cx, cz } = this._buildRoom(
      { x0: 310, x1: 340, z0: 108, z1: 128, door: [114, 118], doorSide: 'east', sign: ['টিকিট', 'TICKETS', '#1F6F3B'], signRy: Math.PI / 2 },
      { add, woodMat, tinMat });
    // Ticket counter along the west wall (Aziz stands behind it).
    boxAt(this._woodGeos, 1, 1.1, 10, 312, 0.55, cz);
    this.collider.addBox(311.5, cz - 5, 312.5, cz + 5);
    // Three ticket windows on the north wall (frames + glass).
    const winGeos = [];
    for (const wx of [318, 325, 332]) {
      boxAt(winGeos, 2.4, 0.06, 0.06, wx, 2.2, 108.4);
      boxAt(winGeos, 2.4, 0.06, 0.06, wx, 1.2, 108.4);
      boxAt(winGeos, 0.06, 1.06, 0.06, wx - 1.2, 1.7, 108.4);
      boxAt(winGeos, 0.06, 1.06, 0.06, wx + 1.2, 1.7, 108.4);
    }
    const wins = merged(winGeos, new THREE.MeshStandardMaterial({ color: 0x3a6ea5, roughness: 0.6 }));
    if (wins) this.group.add(wins);
    // Queue spots: three pale floor markers leading to the counter.
    const qGeos = [];
    for (const [qx, qz] of [[320, 120], [324, 120], [328, 120]]) boxAt(qGeos, 1, 0.02, 1, qx, 0.04, qz);
    const queue = merged(qGeos, new THREE.MeshStandardMaterial({ color: 0xf4d35e, roughness: 0.9 }));
    if (queue) this.group.add(queue);
    // Benches along the south wall (door corridor x 336-340 stays clear
    // on the east side; benches sit west of it).
    for (const bx of [316, 322]) {
      const bench = this.assets.clone('bench');
      if (!bench) break;
      const wrap = normalizeModel(bench, [1.6, 0.8, 0.6]);
      wrap.position.set(bx, 0, 126);
      this._benchWraps.push(wrap);
      this.collider.addBox(bx - 0.8, 125.7, bx + 0.8, 126.3);
    }
    // Timetable board on the south wall.
    add(new THREE.PlaneGeometry(4, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x2e4a3a, roughness: 0.9 }), 330, 1.8, 127.6).rotation.y = Math.PI;
  }

  /** Station hall / concourse: benches, notice board, clock. */
  _buildStationHall({ add, woodMat, tinMat }) {
    const { cx, cz } = this._buildRoom(
      { x0: 415, x1: 445, z0: -12, z1: 8, door: [-4, 0], doorSide: 'west', sign: ['স্টেশন', 'STATION', '#3A6EA5'], signRy: -Math.PI / 2 },
      { add, woodMat, tinMat });
    // Benches along the east wall.
    for (const bz of [-8, -2, 4]) {
      const bench = this.assets.clone('bench');
      if (!bench) break;
      const wrap = normalizeModel(bench, [1.6, 0.8, 0.6]);
      wrap.position.set(442, 0, bz);
      wrap.rotation.y = Math.PI / 2;
      this._benchWraps.push(wrap);
      this.collider.addBox(441.7, bz - 0.8, 442.3, bz + 0.8);
    }
    // Notice board on the north wall (faces south into the room) + a
    // round clock above the west door (faces north into the room).
    add(new THREE.PlaneGeometry(4, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x2e4a3a, roughness: 0.9 }), cx, 1.8, -11.6);
    const clock = add(new THREE.CircleGeometry(0.7, 24),
      new THREE.MeshStandardMaterial({ color: 0xf5f5f2, roughness: 0.6 }), 430, 2.4, 7.6);
    clock.rotation.y = Math.PI;
    add(new THREE.BoxGeometry(0.08, 0.5, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 }), 430, 2.4, 7.55);
  }

  /** Platforms (raised slabs with a yellow safety line), tracks, rails. */
  _buildPlatforms({ add, woodMat, railMat }) {
    for (const px of [462, 510]) {
      boxAt(this._slabGeos, 24, 0.3, 140, px, 0.15, 0);
      boxAt(this._lineGeos, 0.4, 0.02, 140, px - 11, 0.32, 0);
      // Platform sign on a post at each end.
      for (const sz of [-60, 60]) {
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(4, 1),
          new THREE.MeshStandardMaterial({ map: signTexture(px === 462 ? 'প্ল্যাটফর্ম ১' : 'প্ল্যাটফর্ম ২', px === 462 ? 'PLATFORM 1' : 'PLATFORM 2', '#1F6F3B'), roughness: 0.9 })
        );
        sign.position.set(px, 2.6, sz);
        this.group.add(sign);
        boxAt(this._woodGeos, 0.15, 2.6, 0.15, px - 1.8, 1.3, sz);
        boxAt(this._woodGeos, 0.15, 2.6, 0.15, px + 1.8, 1.3, sz);
      }
      // Benches + lamps on each platform.
      for (const bz of [-40, 40]) {
        const bench = this.assets.clone('bench');
        if (bench) {
          const wrap = normalizeModel(bench, [1.6, 0.8, 0.6]);
          wrap.position.set(px + 6, 0.3, bz);
          this._benchWraps.push(wrap);
          this.collider.addBox(px + 5.2, bz - 0.3, px + 6.8, bz + 0.3);
        }
      }
      for (const lz of [-50, 0, 50]) {
        const lamp = this.assets.clone('streetlight');
        if (lamp) {
          const wrap = normalizeModel(lamp, [0.8, 3.2, 0.8]);
          wrap.position.set(px + 8, 0.3, lz);
          this._lampWraps.push(wrap);
          this.collider.addBox(px + 7.7, lz - 0.3, px + 8.3, lz + 0.3);
        }
      }
    }
    // Ballast strip + two steel rails (track 1, x 478..494).
    add(new THREE.BoxGeometry(16, 0.12, 140),
      new THREE.MeshStandardMaterial({ color: 0x6a655c, roughness: 1 }), 486, 0.06, 0);
    for (const rx of [482, 490]) {
      boxAt(this._railGeos, 0.15, 0.12, 140, rx, 0.18, 0);
    }
    // Sleepers, merged (1 call).
    const slGeos = [];
    for (let z = -68; z <= 68; z += 4) boxAt(slGeos, 15, 0.06, 0.8, 486, 0.1, z);
    const sleepers = merged(slGeos, new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 1 }));
    if (sleepers) this.group.add(sleepers);
  }

  /** Footbridge over the tracks at z 50..60: deck, railings, pillars, steps. */
  _buildFootbridge({ add, woodMat }) {
    boxAt(this._woodGeos, 88, 0.25, 10, 484, 0.15, 55);
    const railGeos = [];
    boxAt(railGeos, 88, 1, 0.3, 484, 0.8, 50.2);
    boxAt(railGeos, 88, 1, 0.3, 484, 0.8, 59.8);
    boxAt(railGeos, 1.2, 3, 1.2, 448, -1.2, 52);
    boxAt(railGeos, 1.2, 3, 1.2, 448, -1.2, 58);
    boxAt(railGeos, 1.2, 3, 1.2, 520, -1.2, 52);
    boxAt(railGeos, 1.2, 3, 1.2, 520, -1.2, 58);
    const rails = merged(railGeos, new THREE.MeshStandardMaterial({ color: 0x3a6ea5, roughness: 0.6 }));
    if (rails) this.group.add(rails);
    // Steps up to the deck at both ends (visual — the deck itself is
    // ground level, like the P3 ghat bridge).
    const stepGeos = [];
    for (let i = 0; i < 4; i++) {
      boxAt(stepGeos, 2, 0.12, 10, 441 - i * 0.6, 0.1 + i * 0.08, 55);
      boxAt(stepGeos, 2, 0.12, 10, 527 + i * 0.6, 0.1 + i * 0.08, 55);
    }
    const steps = merged(stepGeos, new THREE.MeshStandardMaterial({ color: 0x9c917f, roughness: 1 }));
    if (steps) this.group.add(steps);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 1),
      new THREE.MeshStandardMaterial({ map: signTexture('ফুটব্রিজ', 'FOOTBRIDGE', '#3A6EA5'), roughness: 0.9 })
    );
    sign.position.set(484, 2.6, 50);
    sign.rotation.y = Math.PI;
    this.group.add(sign);
    // Railings keep the player on the deck corridor.
    this.collider.addBox(440, 49.8, 528, 50.2);
    this.collider.addBox(440, 59.8, 528, 60.2);
  }

  /** The evening train: 3 carriages on track 1, hidden until evening. */
  _buildTrain({ add }) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2e6b34, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8a8f93, roughness: 0.5, metalness: 0.4 });
    const winMat = new THREE.MeshStandardMaterial({ color: 0xbfe3f0, roughness: 0.2, metalness: 0.3 });
    for (const cz of [-26, 0, 26]) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 24), bodyMat);
      body.position.set(486, 1.6, cz);
      body.castShadow = true; body.receiveShadow = true;
      g.add(body);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 24.2), roofMat);
      roof.position.set(486, 3, cz);
      roof.castShadow = true;
      g.add(roof);
      const wins = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.8, 22), winMat);
      wins.position.set(486, 2.1, cz);
      g.add(wins);
      // Headlight on the front carriage (south end).
      if (cz === 26) {
        const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16),
          new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffdf80, emissiveIntensity: 0.8 }));
        lamp.position.set(486, 1.2, 38.2);
        g.add(lamp);
      }
    }
    g.visible = false;
    this.group.add(g);
    this._train = g;
  }

  /** Bus stand: shelter, parked bus, timetable board, three shops. */
  _buildBusStand({ add, woodMat, tinMat }) {
    // Shelter roof on four posts.
    for (const [px, pz] of [[330, 158], [360, 158], [330, 178], [360, 178]]) {
      boxAt(this._woodGeos, 0.15, 2.6, 0.15, px, 1.3, pz);
    }
    boxAt(this._tinGeos, 34, 0.12, 24, 345, 2.7, 168);
    // Light under the shelter: the roof underside gets no sun and read
    // as a pure black band in the bus-stand screenshot. Same values
    // as the interior room lights (P5 ceiling fix).
    const shelterLight = new THREE.PointLight(0xffe6b8, 30, 18, 1);
    shelterLight.position.set(345, 2.2, 168);
    this.group.add(shelterLight);
    const bench = this.assets.clone('bench');
    if (bench) {
      const wrap = normalizeModel(bench, [1.6, 0.8, 0.6]);
      wrap.position.set(345, 0, 176);
      this._benchWraps.push(wrap);
      this.collider.addBox(344.2, 175.7, 345.8, 176.3);
    }
    // Parked bus (procedural): body, window stripe, wheels, sign.
    const bus = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3a6ea5, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(3, 2.6, 10), bodyMat);
    body.position.y = 1.6;
    body.castShadow = true; body.receiveShadow = true;
    bus.add(body);
    const wins = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.8, 9), new THREE.MeshStandardMaterial({ color: 0xbfe3f0, roughness: 0.2 }));
    wins.position.y = 2.1;
    bus.add(wins);
    for (const [wx, wz] of [[-1.5, -3], [1.5, -3], [-1.5, 3], [1.5, 3]]) {
      cylAt(this._wheelGeos, 0.45, 0.45, 0.3, 12, 365 + wx, 0.45, 182 + wz, 0, Math.PI / 2);
    }
    bus.position.set(365, 0, 182);
    // No rotation: the merged wheel mesh is built in world coords.
    this.group.add(bus);
    this.collider.addBox(363, 176.5, 367.5, 187.5);
    // Timetable board by the shelter.
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 1.6),
      new THREE.MeshStandardMaterial({ map: signTexture('বাসের সময়', 'BUS TIMES', '#3A6EA5'), roughness: 0.9 })
    );
    board.position.set(330, 1.8, 156);
    this.group.add(board);
    boxAt(this._woodGeos, 0.15, 1.8, 0.15, 328.2, 0.9, 156);
    boxAt(this._woodGeos, 0.15, 1.8, 0.15, 331.8, 0.9, 156);
    // Three small timetable shops (stall + counter + crate) — P7: the
    // three teal canopies merged into ONE mesh (was 3).
    const canopyGeos = [];
    for (const s of BUS_SHOPS) {
      for (const [px, pz] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) {
        boxAt(this._woodGeos, 0.12, 2.2, 0.12, s.x + px, 1.1, s.z + pz);
      }
      boxAt(canopyGeos, 3.6, 0.08, 2.6, s.x, 2.25, s.z);
      boxAt(this._woodGeos, 3.2, 0.9, 0.8, s.x, 0.45, s.z);
      this.collider.addBox(s.x - 1.6, s.z - 0.4, s.x + 1.6, s.z + 0.4);
      const crate = this.assets.clone('veg_crate');
      if (crate) {
        const wrap = normalizeModel(crate, [0.8, 0.45, 0.5]);
        wrap.position.set(s.x + 2.4, 0, s.z + 0.5);
        this._crateWraps.push(wrap);
      }
    }
    const canopies = merged(canopyGeos,
      new THREE.MeshStandardMaterial({ color: 0x2a6f6f, roughness: 0.9, side: THREE.DoubleSide }));
    if (canopies) this.group.add(canopies);
  }

  /** Lost luggage (platform 1 bench) + the porter's bag (platform 2). */
  _buildLuggage({ add }) {
    const bag = (x, z, colour) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.35),
        new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85 }));
      body.position.y = 0.23;
      body.castShadow = true;
      g.add(body);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 }));
      handle.position.y = 0.5;
      g.add(handle);
      g.position.set(x, 0.3, z);
      g.rotation.y = 0.5;
      this.group.add(g);
      return g;
    };
    this._luggageMesh = bag(455, -30, 0x7a3a5a);
    this._porterBagMesh = bag(505, 10, 0x3a6ea5);
  }

  /** Palms + leafy trees on the forecourt, streetlights along the road. */
  _buildGreenery() {
    for (const [tx, tz] of [[350, 95], [390, 95], [350, 130], [390, 130], [310, 150], [390, 185]]) {
      const palm = this.assets.clone('tree_palm');
      if (!palm) break;
      const wrap = normalizeModel(palm, [2.5, 5, 2.5]);
      wrap.position.set(tx, 0, tz);
      this._palmWraps.push(wrap);
      this.collider.addBox(tx - 0.3, tz - 0.3, tx + 0.3, tz + 0.3);
    }
    for (const [lx, lz] of [[390, -60], [390, 60], [390, 150]]) {
      const lamp = this.assets.clone('streetlight');
      if (!lamp) break;
      const wrap = normalizeModel(lamp, [0.8, 3.2, 0.8]);
      wrap.position.set(lx, 0, lz);
      this._lampWraps.push(wrap);
      this.collider.addBox(lx - 0.3, lz - 0.3, lx + 0.3, lz + 0.3);
    }
  }

  /** Tracks are solid except at the footbridge corridor (z 50..60). */
  _buildTrackColliders() {
    this.collider.addBox(478, -70, 494, 50);
    this.collider.addBox(478, 60, 494, 70);
    // Station hall / booking hall surroundings are open ground; the
    // platforms themselves are walkable slabs (no edge colliders).
  }

  /** True inside the station area (Zone 5). */
  inside(x, z) {
    return x >= STATION.x0 && x <= STATION.x1 && z >= STATION.z0 && z <= STATION.z1;
  }

  /** Move the player around the station (world coords). */
  move(x, z, dx, dz, r) {
    return this.collider.move(x, z, dx, dz, r);
  }

  /** The evening train is only at the platform in the evening. */
  setTrainVisible(v, playerPos = null) {
    const show = !!v;
    if (!show) {
      this._trainVisible = false;
      this._trainArriving = false;
      this._trainArriveZ = 0;
      if (this._train) { this._train.visible = false; this._train.position.z = 0; }
      return;
    }
    if (this._trainVisible) return; // already there (or already arriving)
    this._trainVisible = true;
    if (!this._train) return;
    // Arrive visibly only if the player is close enough to see it:
    // within 220 m of the platform. Otherwise it stands at the
    // platform, exactly as before.
    const near = playerPos && Math.hypot(playerPos.x - 486, playerPos.z - 0) <= 220;
    if (near) {
      this._trainArriving = true;
      this._trainArriveZ = 120;
      this._train.position.z = 120;
    } else {
      this._trainArriving = false;
      this._trainArriveZ = 0;
      this._train.position.z = 0;
    }
    this._train.visible = true;
  }

  get trainVisible() { return this._trainVisible; }

  /** True while the train is still sliding into the platform. */
  get trainArriving() { return this._trainArriving; }

  /** Per-frame: slide an arriving train north until it stops at the platform. */
  update(dt) {
    if (!this._trainArriving || !this._train) return;
    this._trainArriveZ = Math.max(0, this._trainArriveZ - 20 * dt);
    this._train.position.z = this._trainArriveZ;
    if (this._trainArriveZ <= 0) this._trainArriving = false;
  }

  /** Interactables: booking counter, bus-shop timetable spots, luggage. */
  interactables() {
    const out = [
      { id: 'booking_counter_use', kind: 'use', target: 'loc_booking_hall', x: 318, z: 112, floor: 0, prompt: 'ticketCounter' },
    ];
    for (const s of BUS_SHOPS) {
      // The use step requires the timetable item (BRIEF §4): the
      // interactable must carry it, or Interact._use passes item=null
      // and the engine's onUse item check rejects the use.
      out.push({ id: `bus_shop_${s.id.slice(-1)}_use`, kind: 'use', target: s.id, item: 'item_bus_timetable', x: s.x, z: s.z + 1.5, floor: 0, prompt: 'timetableShop' });
    }
    if (this._luggageMesh?.visible !== false) {
      out.push({ id: 'item_luggage', kind: 'item', item: 'item_luggage', x: 455, z: -30, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_luggage' } });
    }
    // The porter's bag stays visible: the porter activity repeats, and
    // it is one bag among several on platform 2.
    out.push({ id: 'item_porter_bag', kind: 'item', item: 'item_porter_bag', x: 505, z: 10, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_porter_bag' } });
    return out;
  }

  /** Hide a collected prop (the lost luggage, a one-off mission item). */
  onCollected(itemId) {
    if (itemId === 'item_luggage' && this._luggageMesh) this._luggageMesh.visible = false;
  }

  dispose() { this.group.removeFromParent(); }
}
