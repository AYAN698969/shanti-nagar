/**
 * Old Town (Zone 6): narrow brick lanes, courtyard house, rooftops —
 * south-west quadrant (x -600..-200, z -200..200), on the Old Town Lane
 * (z = 0, x -560..-200).
 *
 * - Courtyard house (x -465..-435, z 8..28): walk-in interior, SOUTH door
 *   facing the courtyard yard and the lane (the P3/P4/P5 pattern). The
 *   old wooden trunk inside holds the last clue (m_z6_finale_box).
 * - Sakib's rooftop house (x -295..-265, z 88..108): walk-in, SOUTH door
 *   facing loc_rooftop; flat roof with parapet, water tank, roof planters
 *   and Sakib's red kite stuck on the roof edge (m_z6_rooftop_kite).
 * - Old home 2 (x -340..-310, z 12..32): walk-in, SOUTH door facing the lane.
 * - Rooftop garden beds (z 82, in front of Sakib's house) for
 *   m_z6_rooftop_garden; the roof above carries planters too.
 * - Brick facades with locked doors + lit windows along both sides of the
 *   lane, a plain neighbourhood mosque silhouette (no text, no symbols —
 *   BRIEF section 6 allows plain background architecture), tangled wires,
 *   signboards, palms and streetlights.
 *
 * The finale gathering happens in the courtyard (gatherNeighbours moves
 * the 12 neighbours into a ring around loc_old_courtyard when
 * m_z6_finale_festival starts). Roofs are visual only — like the P3 ghat
 * bridge and the P5 footbridge, this engine has no height regions, so the
 * kite drops to the ground when the bamboo pole is used (P4 school-roof
 * pattern). Procedural geometry + reused Z1-pack props; no new downloads,
 * 0 new MB. Static geometry merged per material, as in the station.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Collider2D } from './collider.js';
import { normalizeModel } from '../core/assets.js';
import { signTexture } from './materials.js';

/** Old Town area (world coords) — also the heroRect in config/world.json. */
export const OLD_TOWN = { x0: -600, z0: -200, x1: 200, z1: 200 };

/** The 12 neighbours from the uncle's list who gather for the finale. */
export const FINALE_NEIGHBOURS = [
  'npc_rahim', 'npc_karim', 'npc_salma', 'npc_mina',
  'npc_rina', 'npc_tanvir', 'npc_nasrin', 'npc_hasan',
  'npc_mithu', 'npc_jamal', 'npc_fatema', 'npc_babul',
];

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

const GARDEN_BEDS = [
  { id: 'loc_garden_bed_a', x: -292, z: 82 },
  { id: 'loc_garden_bed_b', x: -280, z: 82 },
  { id: 'loc_garden_bed_c', x: -268, z: 82 },
];

export class OldTown {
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
    this.group.name = 'oldtown';
    this._brickGeos = [];
    this._woodGeos = [];
    this._tinGeos = [];
    this._slabGeos = [];
    this._groundGeos = [];
    this._greenGeos = [];
    this._ceilGeos = []; // P7: warm ceiling panels (one merged mesh)
    this._floorGeos = []; // P7: warm tile room floors (one merged mesh)
    this._clueRevealed = false;
    this._clueMesh = null;
    this._kiteDown = false;
    this._kiteMesh = null;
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

    this._buildGround();
    this._buildCourtyardHouse({ add, woodMat, tinMat });
    this._buildSakibHouse({ add, woodMat, tinMat });
    this._buildHome2({ add, woodMat, tinMat });
    this._buildFacades({ add });
    this._buildMosque();
    this._buildLaneProps({ add, woodMat });
    this._buildGardenBeds({ add });
    this._buildGreenery();
    // One merged mesh per material for the collected static geometry.
    const buckets = [
      [this._brickGeos, new THREE.MeshStandardMaterial({ color: 0x9a5a3a, roughness: 1 })],
      [this._woodGeos, new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 })],
      [this._tinGeos, new THREE.MeshStandardMaterial({ color: 0x5a6a7a, roughness: 0.85, metalness: 0 })],
      [this._slabGeos, new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 1 })],
      [this._groundGeos, this.mats.footpath],
      [this._greenGeos, new THREE.MeshStandardMaterial({ color: 0x4a7a3a, roughness: 1 })],
      // P7: warm ceiling panels (slight emissive so the ceiling never
      // reads as a black band at grazing angles) + warm tile floors.
      [this._ceilGeos, new THREE.MeshStandardMaterial({ color: 0xf2e8d5, emissive: 0x3a2a12, roughness: 0.9, side: THREE.DoubleSide })],
      [this._floorGeos, this.mats.floorTile],
    ];
    for (const [geos, mat] of buckets) {
      const m = merged(geos, mat);
      if (m) this.group.add(m);
    }
    this.scene.add(this.group);
    return this;
  }

  /** Brick lane surfaces: the main lane, the cross lane to Sakib's house, the courtyard yard. */
  _buildGround() {
    planeAt(this._groundGeos, 360, 8, -380, 0.01, 0);
    planeAt(this._groundGeos, 8, 88, -280, 0.01, 44);
    planeAt(this._groundGeos, 44, 14, -450, 0.01, 1);
    planeAt(this._groundGeos, 30, 20, -280, 0.01, 78);
  }

  /**
   * One walk-in room. All three Z6 homes have their door in the SOUTH
   * wall (the smaller-z side), facing the lane / courtyard — the P3/P4/P5
   * pattern. The south wall is two segments plus a lintel over the door
   * gap; the gap itself has NO collider, so the player can walk in.
   * Two ceiling lights: the P5 ceiling fix (30 / 18 / 1).
   */
  _buildRoom(s, { add, woodMat, tinMat }) {
    const { x0, z0, x1, z1, door, sign } = s;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x9a5a3a, roughness: 1 });
    const wallGeos = [];
    const wall = (x, z, w, d, h = 3, y = 1.5) => {
      boxAt(wallGeos, w, h, d, x, y, z);
      this.collider.addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    };
    // North wall (z1) full; east + west walls full.
    wall(cx, z1 - 0.15, x1 - x0, 0.3);
    wall(x1 - 0.15, cz, 0.3, z1 - z0);
    wall(x0 + 0.15, cz, 0.3, z1 - z0);
    // South wall (z0): segments either side of the door gap + a lintel
    // above the gap (door height 2.1 m, lintel 2.1..3.0 m).
    wall((x0 + door[0]) / 2, z0 + 0.15, door[0] - x0, 0.3);
    wall((door[1] + x1) / 2, z0 + 0.15, x1 - door[1], 0.3);
    // Lintel above the gap: geometry only, NO collider (a 2D collider
    // here would seal the door — found by p6-smoke: walkers stopped
    // 0.3 m short of every Z6 door).
    boxAt(wallGeos, door[1] - door[0], 0.9, 0.3, cx, 2.55, z0 + 0.15);
    const walls = merged(wallGeos, wallMat);
    if (walls) this.group.add(walls);
    boxAt(this._tinGeos, x1 - x0 + 1, 0.12, z1 - z0 + 1, cx, 3.1, cz);
    // P7: a warm ceiling panel just under the tin roof — the tin
    // underside read as a dark band at grazing angles (P5/P6 known
    // issue). One merged mesh for all three rooms (see _ceilGeos).
    const ceilGeo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    ceilGeo.rotateX(Math.PI / 2); // face down
    ceilGeo.translate(cx, 2.98, cz);
    this._ceilGeos.push(ceilGeo);
    for (const lx of [cx - (x1 - x0) / 4, cx + (x1 - x0) / 4]) {
      const light = new THREE.PointLight(0xffe6b8, 30, 18, 1);
      light.position.set(lx, 2.6, cz);
      this.group.add(light);
    }
    // Sign on the south face, facing the road (rotation.y = PI faces -z).
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 1.2),
      new THREE.MeshStandardMaterial({ map: signTexture(sign[0], sign[1], sign[2]), roughness: 0.9 })
    );
    signMesh.position.set(cx, 3.6, z0 - 0.2);
    signMesh.rotation.y = Math.PI;
    this.group.add(signMesh);
    // P7: warm tile floor (was the grey-green paver — home 2 read
    // green-grey in the diagonal shot). One merged mesh (see _floorGeos).
    planeAt(this._floorGeos, x1 - x0, z1 - z0, cx, 0.02, cz);
    return { cx, cz };
  }

  /** P7: one small Z1-pack prop (plant / rug) — the Z6 interiors were
   * sparse (2–4 pieces per home). No collider: props sit against walls
   * or flat on the floor. */
  _putProp(model, size, x, z, ry = 0, y = 0) {
    const obj = this.assets.clone(model);
    if (!obj) return;
    const wrap = normalizeModel(obj, size);
    wrap.position.set(x, y, z);
    wrap.rotation.y = ry;
    this.group.add(wrap);
  }

  /** Courtyard house: charpai, table, the old trunk with the last clue. */
  _buildCourtyardHouse({ add, woodMat, tinMat }) {
    const { cx, cz } = this._buildRoom(
      { x0: -465, x1: -435, z0: 8, z1: 28, door: [-452, -448], sign: ['উঠোনের বাড়ি', 'COURTYARD HOUSE', '#7A3A2A'] },
      { add, woodMat, tinMat });
    // Charpai (rope bed) along the west wall + a wooden table + shelf.
    boxAt(this._woodGeos, 1.1, 0.4, 2.2, -462, 0.2, 18);
    this.collider.addBox(-462.6, 16.9, -461.4, 19.1);
    boxAt(this._woodGeos, 1.6, 0.08, 1, -440, 0.75, 24);
    for (const [lx, lz] of [[-440.7, 23.6], [-439.3, 23.6], [-440.7, 24.4], [-439.3, 24.4]]) {
      boxAt(this._woodGeos, 0.08, 0.75, 0.08, lx, 0.38, lz);
    }
    this.collider.addBox(-440.8, 23.5, -439.2, 24.5);
    boxAt(this._woodGeos, 0.4, 1.8, 3, -435.6, 0.9, 14);
    // The old wooden trunk (the last clue hides inside it).
    const trunk = new THREE.Group();
    const tBody = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x4a2f1a, roughness: 0.9 }));
    tBody.position.y = 0.3; tBody.castShadow = true;
    trunk.add(tBody);
    const tLid = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 0.75),
      new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 }));
    tLid.position.y = 0.66; tLid.castShadow = true;
    trunk.add(tLid);
    trunk.position.set(-450, 0, 20);
    this.group.add(trunk);
    this.collider.addBox(-450.6, 19.6, -449.4, 20.4);
    // The last clue (a folded letter): hidden until the trunk is searched.
    const clue = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.35),
      new THREE.MeshStandardMaterial({ color: 0xf5eeda, roughness: 0.9, side: THREE.DoubleSide }));
    clue.rotation.x = -Math.PI / 2;
    clue.position.set(-450, 0.75, 20);
    clue.visible = false;
    this.group.add(clue);
    this._clueMesh = clue;
    // Clay pots by the door + a clothes line across the courtyard yard.
    for (const [px, pz] of [[-444, 10], [-442.5, 10]]) {
      const pot = add(new THREE.CylinderGeometry(0.25, 0.18, 0.5, 10),
        new THREE.MeshStandardMaterial({ color: 0xa85a2a, roughness: 1 }), px, 0.25, pz);
      void pot;
    }
    this.collider.addBox(-444.3, 9.7, -442.2, 10.3);
    boxAt(this._woodGeos, 0.06, 0.06, 20, -468, 2.2, 1);
    // P7: a potted plant by the east wall + a rug between trunk and table.
    this._putProp('plant', [0.6, 0.9, 0.6], -438, 11);
    this._putProp('rug', [2.5, 0.1, 3.5], -455, 25, 0, 0.03);
    // Yard light so the evening gathering reads warm.
    const yardLight = new THREE.PointLight(0xffe6b8, 30, 18, 1);
    yardLight.position.set(-450, 2.6, 0);
    this.group.add(yardLight);
    void cx; void cz;
  }

  /** Sakib's rooftop house: bed, table, flat roof + parapet + tank + planters + kite. */
  _buildSakibHouse({ add, woodMat, tinMat }) {
    const { cx, cz } = this._buildRoom(
      { x0: -295, x1: -265, z0: 88, z1: 108, door: [-282, -278], sign: ['ছাদের বাড়ি', 'ROOFTOP HOUSE', '#2E5A3A'] },
      { add, woodMat, tinMat });
    boxAt(this._woodGeos, 1.1, 0.4, 2.2, -292, 0.2, 98);
    this.collider.addBox(-292.6, 96.9, -291.4, 99.1);
    boxAt(this._woodGeos, 1.6, 0.08, 1, -270, 0.75, 104);
    this.collider.addBox(-270.8, 103.5, -269.2, 104.5);
    // Flat roof: parapet rim, water tank, roof planters (the rooftop garden).
    const parGeos = [];
    boxAt(parGeos, 31, 0.6, 0.4, -280, 3.4, 88.2);
    boxAt(parGeos, 31, 0.6, 0.4, -280, 3.4, 107.8);
    boxAt(parGeos, 0.4, 0.6, 20, -294.8, 3.4, 98);
    boxAt(parGeos, 0.4, 0.6, 20, -265.2, 3.4, 98);
    const parapet = merged(parGeos, new THREE.MeshStandardMaterial({ color: 0x9a5a3a, roughness: 1 }));
    if (parapet) this.group.add(parapet);
    const tank = add(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 12),
      new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 }), -290, 3.9, 104);
    void tank;
    for (const [px, pz] of [[-272, 92], [-268, 92], [-272, 104], [-268, 104]]) {
      boxAt(this._woodGeos, 1.2, 0.4, 0.6, px, 3.3, pz);
      boxAt(this._greenGeos, 1, 0.3, 0.45, px, 3.6, pz);
    }
    // Sakib's red kite, stuck on the roof edge above the door.
    const kite = new THREE.Group();
    const kd = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9),
      new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.8, side: THREE.DoubleSide }));
    kd.rotation.z = Math.PI / 4;
    kite.add(kd);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xf4d35e, roughness: 0.8 }));
    tail.position.y = -0.8;
    kite.add(tail);
    kite.position.set(-274, 3.4, 88.6);
    this.group.add(kite);
    this._kiteMesh = kite;
    // Bamboo pole leaning by the door (the kite hook).
    const pole = add(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xc9b458, roughness: 0.9 }), -283, 1.6, 86.5);
    pole.rotation.z = 0.15;
    // P7: a potted plant by the east wall + a rug in the middle of the room.
    this._putProp('plant', [0.6, 0.9, 0.6], -268, 92);
    this._putProp('rug', [2.5, 0.1, 3.5], -280, 98, 0, 0.03);
    void cx; void cz;
  }

  /** Old home 2: bed, table, shelf — a quiet second interior. */
  _buildHome2({ add, woodMat, tinMat }) {
    const { cx, cz } = this._buildRoom(
      { x0: -340, x1: -310, z0: 12, z1: 32, door: [-327, -323], sign: ['পুরনো বাড়ি', 'OLD HOME', '#7A3A2A'] },
      { add, woodMat, tinMat });
    boxAt(this._woodGeos, 1.1, 0.4, 2.2, -337, 0.2, 22);
    this.collider.addBox(-337.6, 20.9, -336.4, 23.1);
    boxAt(this._woodGeos, 1.6, 0.08, 1, -315, 0.75, 28);
    this.collider.addBox(-315.8, 27.5, -314.2, 28.5);
    boxAt(this._woodGeos, 0.4, 1.8, 3, -310.6, 0.9, 18);
    // P7: a potted plant by the east wall + a rug in the middle of the room.
    this._putProp('plant', [0.6, 0.9, 0.6], -313, 14);
    this._putProp('rug', [2.5, 0.1, 3.5], -325, 22, 0, 0.03);
    void cx; void cz;
  }

  /** Solid brick facades with locked doors + lit windows along the lane. */
  _buildFacades({ add }) {
    const segs = [
      // North side (z -16..-8).
      [-560, -480], [-420, -350], [-300, -240],
      // South side (z 8..16) — split around the cross lane (x -284..-276).
      [-560, -500], [-420, -360], [-300, -288], [-272, -240],
    ];
    for (const [x0, x1] of segs) {
      const w = x1 - x0;
      const cx = (x0 + x1) / 2;
      const h = 4 + ((x0 * 7) % 3 + 3) % 3;
      boxAt(this._brickGeos, w, h, 8, cx, h / 2, -12);
      this.collider.addBox(x0, -16, x1, -8);
      // Lit windows on the lane face.
      for (let wx = x0 + 4; wx < x1 - 2; wx += 8) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.6),
          new THREE.MeshStandardMaterial({ color: 0xffe6b8, emissive: 0xffdf80, emissiveIntensity: 0.5, roughness: 0.6 }));
        win.position.set(wx, 2, -7.9);
        this.group.add(win);
      }
      // Locked door (dark plane + step).
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.4),
        new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.9 }));
      door.position.set(cx, 1.2, -7.9);
      this.group.add(door);
      boxAt(this._slabGeos, 2, 0.15, 1, cx, 0.08, -7.4);
    }
    for (const [x0, x1] of [[-560, -500], [-420, -360], [-300, -288], [-272, -240]]) {
      const w = x1 - x0;
      const cx = (x0 + x1) / 2;
      const h = 5;
      boxAt(this._brickGeos, w, h, 8, cx, h / 2, 12);
      this.collider.addBox(x0, 8, x1, 16);
      for (let wx = x0 + 4; wx < x1 - 2; wx += 8) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.6),
          new THREE.MeshStandardMaterial({ color: 0xffe6b8, emissive: 0xffdf80, emissiveIntensity: 0.5, roughness: 0.6 }));
        win.position.set(wx, 2, 7.9);
        win.rotation.y = Math.PI;
        this.group.add(win);
      }
    }
    // OLD TOWN arch sign over the lane at the east entrance.
    const arch = new THREE.Mesh(
      new THREE.PlaneGeometry(7, 1.6),
      new THREE.MeshStandardMaterial({ map: signTexture('পুরনো শহর', 'OLD TOWN', '#7A3A2A'), roughness: 0.9 })
    );
    arch.position.set(-210, 4.2, 0);
    arch.rotation.y = -Math.PI / 2;
    this.group.add(arch);
    boxAt(this._brickGeos, 0.5, 4.2, 0.5, -210, 2.1, -4.5);
    boxAt(this._brickGeos, 0.5, 4.2, 0.5, -210, 2.1, 4.5);
    this.collider.addBox(-210.3, -4.8, -209.7, -4.2);
    this.collider.addBox(-210.3, 4.2, -209.7, 4.8);
  }

  /** Plain neighbourhood mosque silhouette (BRIEF §6: plain background
   * architecture, no text, no symbols, no missions). */
  _buildMosque() {
    boxAt(this._brickGeos, 20, 8, 14, -565, 4, -60);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x3a6a4a, roughness: 0.7 }));
    dome.position.set(-565, 8, -60);
    dome.castShadow = true;
    this.group.add(dome);
    const minaret = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.2, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 1 }));
    minaret.position.set(-552, 7, -52);
    minaret.castShadow = true;
    this.group.add(minaret);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x3a6a4a, roughness: 0.7 }));
    cap.position.set(-552, 14, -52);
    this.group.add(cap);
    this.collider.addBox(-575, -67, -555, -53);
    this.collider.addBox(-553.2, -53.2, -550.8, -50.8);
  }

  /** Wires on poles + the courtyard yard's low brick walls. */
  _buildLaneProps({ add, woodMat }) {
    // Low yard walls around the courtyard (gap at the south, onto the lane).
    boxAt(this._brickGeos, 20, 1.2, 0.6, -462, 0.6, -6);
    boxAt(this._brickGeos, 20, 1.2, 0.6, -438, 0.6, -6);
    this.collider.addBox(-472, -6.3, -452, -5.7);
    this.collider.addBox(-448, -6.3, -428, -5.7);
    boxAt(this._brickGeos, 0.6, 1.2, 14, -472, 0.6, 1);
    boxAt(this._brickGeos, 0.6, 1.2, 14, -428, 0.6, 1);
    this.collider.addBox(-472.3, -6, -471.7, 8);
    this.collider.addBox(-428.3, -6, -427.7, 8);
    // Wire poles + sagging wires along the main lane.
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 1 });
    let prevX = null;
    for (const px of [-520, -440, -360, -280, -220]) {
      boxAt(this._woodGeos, 0.18, 5, 0.18, px, 2.5, -5);
      this.collider.addBox(px - 0.2, -5.2, px + 0.2, -4.8);
      if (prevX !== null) {
        const span = px - prevX;
        const wire = new THREE.Mesh(new THREE.BoxGeometry(span, 0.05, 0.05), wireMat);
        wire.position.set((prevX + px) / 2, 4.6, -5);
        this.group.add(wire);
      }
      prevX = px;
    }
  }

  /** Three watering beds in front of Sakib's house (m_z6_rooftop_garden). */
  _buildGardenBeds({ add }) {
    for (const b of GARDEN_BEDS) {
      boxAt(this._woodGeos, 3, 0.4, 1.4, b.x, 0.2, b.z);
      boxAt(this._greenGeos, 2.7, 0.35, 1.1, b.x, 0.45, b.z);
      this.collider.addBox(b.x - 1.5, b.z - 0.7, b.x + 1.5, b.z + 0.7);
    }
  }

  /** Palms + leafy trees, streetlights along the lane. */
  _buildGreenery() {
    for (const [tx, tz] of [[-468, -4], [-432, -4], [-520, 10], [-240, -10], [-290, 70]]) {
      const palm = this.assets.clone('tree_palm');
      if (!palm) break;
      const wrap = normalizeModel(palm, [2.5, 5, 2.5]);
      wrap.position.set(tx, 0, tz);
      this.group.add(wrap);
      this.collider.addBox(tx - 0.3, tz - 0.3, tx + 0.3, tz + 0.3);
    }
    for (const [lx, lz] of [[-500, 5], [-400, 5], [-300, 5], [-240, 5], [-280, 40]]) {
      const lamp = this.assets.clone('streetlight');
      if (!lamp) break;
      const wrap = normalizeModel(lamp, [0.8, 3.2, 0.8]);
      wrap.position.set(lx, 0, lz);
      this.group.add(wrap);
      this.collider.addBox(lx - 0.3, lz - 0.3, lx + 0.3, lz + 0.3);
    }
  }

  /** True inside the Old Town area (Zone 6). */
  inside(x, z) {
    return x >= OLD_TOWN.x0 && x <= OLD_TOWN.x1 && z >= OLD_TOWN.z0 && z <= OLD_TOWN.z1;
  }

  /** Move the player around the Old Town (world coords). */
  move(x, z, dx, dz, r) {
    return this.collider.move(x, z, dx, dz, r);
  }

  /**
   * The finale gathering: move the 12 neighbours from the uncle's list
   * into a ring around the courtyard centre so the evening gathering
   * reads as a crowd in-engine (called when m_z6_finale_festival starts).
   */
  gatherNeighbours(npcs) {
    const cx = -450, cz = 0;
    FINALE_NEIGHBOURS.forEach((id, i) => {
      const npc = npcs.byId.get(id);
      if (!npc) return;
      const a = (i / FINALE_NEIGHBOURS.length) * Math.PI * 2;
      const x = cx + Math.cos(a) * 7;
      const z = cz + Math.sin(a) * 7;
      npc.pos.set(x, npc.pos.y, z);
      npc.group.position.copy(npc.pos);
      npc.wpList = [{ x, z }];
      npc.wpIndex = 0;
    });
  }

  /** Interactables: trunk, pole, kite, clue, garden beds. */
  interactables() {
    const out = [];
    if (!this._clueRevealed) {
      out.push({ id: 'courtyard_trunk_use', kind: 'use', target: 'loc_courtyard_house', x: -450, z: 20, floor: 0, prompt: 'searchTrunk' });
    }
    if (!this._kiteDown) {
      out.push({ id: 'rooftop_pole_use', kind: 'use', target: 'loc_rooftop', x: -283, z: 86.5, floor: 0, prompt: 'kitePole' });
    }
    for (const b of GARDEN_BEDS) {
      // The use step requires the watering can (BRIEF §4 / P5 lesson):
      // the interactable must carry the same item.
      out.push({ id: `garden_bed_${b.id.slice(-1)}_use`, kind: 'use', target: b.id, item: 'item_watering_can', x: b.x, z: b.z + 1.5, floor: 0, prompt: 'waterGarden' });
    }
    if (this._clueRevealed && this._clueMesh?.visible !== false) {
      out.push({ id: 'item_last_clue', kind: 'item', item: 'item_last_clue', x: -450, z: 20, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_last_clue' } });
    }
    if (this._kiteDown && this._kiteMesh?.visible !== false) {
      out.push({ id: 'item_kite', kind: 'item', item: 'item_kite', x: -277, z: 84, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_kite' } });
    }
    return out;
  }

  /** Hide a collected prop (the last clue, the kite). */
  onCollected(itemId) {
    if (itemId === 'item_last_clue' && this._clueMesh) this._clueMesh.visible = false;
    if (itemId === 'item_kite' && this._kiteMesh) this._kiteMesh.visible = false;
  }

  /** The trunk reveals the clue; the pole drops the kite to the ground. */
  onUse(target) {
    if (target === 'loc_courtyard_house' && !this._clueRevealed && this._clueMesh) {
      this._clueRevealed = true;
      this._clueMesh.visible = true;
    }
    if (target === 'loc_rooftop' && !this._kiteDown && this._kiteMesh) {
      this._kiteDown = true;
      this._kiteMesh.position.set(-277, 0.15, 84);
      this._kiteMesh.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    }
  }

  dispose() { this.group.removeFromParent(); }
}
