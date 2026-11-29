/**
 * Park and School (Zone 4): the park lawn, cricket ground, school and
 * clinic — both walk-in interiors with SOUTH doors facing the road
 * (the P2 shops-facing-away lesson, kept from the P3 ghat pattern).
 * Procedural geometry + reused Z1-pack props (trees, benches,
 * streetlights, crows, bookshelf, bed, medicine bottles); no new
 * downloads, 0 new MB. The kite starts on the school roof and drops
 * to the ground when the bamboo pole is used (m_z4_kite).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Collider2D } from './collider.js';
import { normalizeModel } from '../core/assets.js';
import { signTexture } from './materials.js';

/** Park area (world coords) — also the heroRect in config/world.json. */
export const PARK = { x0: 200, z0: -600, x1: 600, z1: -200 };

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

const LITTER_SPOTS = [
  { id: 'item_litter_1', x: 380, z: -400 },
  { id: 'item_litter_2', x: 465, z: -445 },
  { id: 'item_litter_3', x: 420, z: -360 },
];
const BIRD_SPOTS = [
  { x: 360, z: -470 },
  { x: 480, z: -380 },
  { x: 420, z: -530 },
];

export class Park {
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
    this.group.name = 'park';
    this._kiteDown = false;
    this._kiteMesh = null;
    this._litterMeshes = new Map();
    this._bagMesh = null;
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
    const tinMat = new THREE.MeshStandardMaterial({ color: 0x5a6a7a, roughness: 0.85, metalness: 0 }); // P5: metalness 0 — the old metal roof rendered the interior ceilings near-black (no env map)

    // Lawn + footpaths (south path in front of school/clinic, north path into the park).
    const lawn = add(new THREE.PlaneGeometry(280, 260), this.mats.grass, 420, 0.01, -430);
    lawn.rotation.x = -Math.PI / 2;
    const pathS = add(new THREE.PlaneGeometry(230, 42), this.mats.footpath, 425, 0.015, -221);
    pathS.rotation.x = -Math.PI / 2;
    const pathN = add(new THREE.PlaneGeometry(10, 190), this.mats.footpath, 400, 0.015, -336);
    pathN.rotation.x = -Math.PI / 2;

    this._buildCricket({ add, woodMat });
    this._buildSchool({ add, woodMat, tinMat });
    this._buildClinic({ add, woodMat, tinMat });
    this._buildGreenery();
    this._buildBirds();
    this._buildKite({ add });
    this._buildLitterAndBag({ add });
    this._buildParkSign({ add });
    this.scene.add(this.group);
    return this;
  }

  /** Cricket ground: brown oval, pale pitch strip, crease lines, stumps. */
  _buildCricket({ add, woodMat }) {
    const ground = add(new THREE.CircleGeometry(28, 32),
      new THREE.MeshStandardMaterial({ color: 0x9a7b4f, roughness: 1 }), 440, 0.02, -430);
    ground.rotation.x = -Math.PI / 2;
    const ring = add(new THREE.RingGeometry(27.5, 28, 48),
      new THREE.MeshStandardMaterial({ color: 0xf5f5f2, roughness: 0.9, side: THREE.DoubleSide }), 440, 0.03, -430);
    ring.rotation.x = -Math.PI / 2;
    const pitch = add(new THREE.PlaneGeometry(20, 3.5),
      new THREE.MeshStandardMaterial({ color: 0xd8c49a, roughness: 1 }), 440, 0.04, -430);
    pitch.rotation.x = -Math.PI / 2;
    // Crease lines, stumps and bats are merged per material (1 call each).
    const lineGeos = [];
    for (const lx of [432, 448]) boxAt(lineGeos, 0.15, 0.02, 3.5, lx, 0.05, -430);
    const lines = merged(lineGeos, new THREE.MeshStandardMaterial({ color: 0xf5f5f2, roughness: 0.9 }));
    if (lines) this.group.add(lines);
    const stumpGeos = [];
    for (const sx of [432, 448]) {
      for (let i = -1; i <= 1; i++) {
        const g = new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6);
        g.translate(sx, 0.35, -430 + i * 0.12);
        stumpGeos.push(g);
      }
    }
    const stumps = merged(stumpGeos, new THREE.MeshStandardMaterial({ color: 0xf4d35e, roughness: 0.6 }));
    if (stumps) this.group.add(stumps);
    const batGeos = [];
    for (const [bx, bz, ry] of [[414, -408, 0.5], [466, -452, -0.5]]) {
      boxAt(batGeos, 0.12, 0.9, 0.04, bx, 0.45, bz, ry);
    }
    const bats = merged(batGeos, new THREE.MeshStandardMaterial({ color: 0xd8c49a, roughness: 0.8 }));
    if (bats) this.group.add(bats);
    add(new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xb03a2e, roughness: 0.5 }), 440, 0.09, -430);
  }

  /** One walk-in room: walls with a SOUTH door gap (faces the road),
   * tin roof, sign on the south wall, warm light. Returns the centre. */
  _buildRoom(s, { add, woodMat, tinMat }) {
    const { x0, z0, x1, z1, door } = s;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const wallMat = this.mats.plaster;
    // Walls merged into one mesh (1 draw call per room); colliders stay per wall.
    const wallGeos = [];
    const wall = (x, z, w, d) => {
      boxAt(wallGeos, w, 3, d, x, 1.5, z);
      this.collider.addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    };
    // North wall full; east/west full; south wall split by the door gap.
    wall(cx, z0 + 0.15, x1 - x0, 0.3);
    wall(x1 - 0.15, cz, 0.3, z1 - z0);
    wall(x0 + 0.15, cz, 0.3, z1 - z0);
    wall((x0 + door[0]) / 2, z1 - 0.15, door[0] - x0, 0.3);
    wall((door[1] + x1) / 2, z1 - 0.15, x1 - door[1], 0.3);
    boxAt(wallGeos, door[1] - door[0], 0.9, 0.3, cx, 2.55, z1 - 0.15);
    const walls = merged(wallGeos, wallMat);
    if (walls) this.group.add(walls);
    add(new THREE.BoxGeometry(x1 - x0 + 1, 0.12, z1 - z0 + 1), tinMat, cx, 3.1, cz);
    // P7: warm ceiling panel just under the tin roof — the tin underside
    // read as a dark band at grazing angles (P4/P5 known issue).
    const ceil = add(new THREE.PlaneGeometry(x1 - x0, z1 - z0),
      new THREE.MeshStandardMaterial({ color: 0xf2e8d5, emissive: 0x3a2a12, roughness: 0.9, side: THREE.DoubleSide }), cx, 2.98, cz);
    ceil.rotation.x = Math.PI / 2;
    // P5: same ceiling fix as the station rooms — 8 / 10 / 2 left the
    // school/clinic ceilings near-black (P4 known issue 4).
    const light = new THREE.PointLight(0xffe6b8, 30, 18, 1);
    light.position.set(cx, 2.6, cz);
    this.group.add(light);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 1.2),
      new THREE.MeshStandardMaterial({ map: signTexture(s.sign[0], s.sign[1], s.sign[2]), roughness: 0.9 })
    );
    sign.position.set(cx, 3.6, z1 + 0.2);
    this.group.add(sign);
    // P7: warm tile floor (was the grey-green paver).
    const floor = add(new THREE.PlaneGeometry(x1 - x0, z1 - z0), this.mats.floorTile, cx, 0.02, cz);
    floor.rotation.x = -Math.PI / 2;
    return { cx, cz };
  }

  /** School interior: blackboard, teacher desk, six pupil desks, shelf. */
  _buildSchool({ add, woodMat, tinMat }) {
    const { cx } = this._buildRoom(
      { x0: 310, x1: 340, z0: -262, z1: -242, door: [323, 327], sign: ['স্কুল', 'SCHOOL', '#1F6F3B'] },
      { add, woodMat, tinMat });
    // Blackboard on the north wall.
    add(new THREE.PlaneGeometry(6, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x2e4a3a, roughness: 0.9 }), cx, 1.7, -261.6);
    // Teacher desk by the blackboard.
    add(new THREE.BoxGeometry(2, 0.8, 0.8), woodMat, cx, 0.4, -259.5);
    this.collider.addBox(cx - 1, -259.9, cx + 1, -259.1);
    // Six pupil desks in two rows (door corridor x 323-327 stays clear),
    // merged into one mesh.
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.9 });
    const deskGeos = [];
    for (const [dx, dz] of [[316, -256], [322, -256], [330, -256], [316, -250], [322, -250], [330, -250]]) {
      boxAt(deskGeos, 1.2, 0.08, 0.6, dx, 0.75, dz);
      boxAt(deskGeos, 1.1, 0.7, 0.05, dx, 0.35, dz + 0.28);
      this.collider.addBox(dx - 0.6, dz - 0.3, dx + 0.6, dz + 0.3);
    }
    const desks = merged(deskGeos, deskMat);
    if (desks) this.group.add(desks);
    const shelf = this.assets.clone('bookshelf');
    if (shelf) {
      const wrap = normalizeModel(shelf, [1.2, 2, 0.5]);
      wrap.position.set(312, 0, -260.5);
      this.group.add(wrap);
      this.collider.addBox(311.4, -260.8, 312.6, -260.2);
    }
    // The long bamboo pole leans by the south wall, west of the door.
    const pole = add(new THREE.CylinderGeometry(0.04, 0.04, 3.2, 6), woodMat, 318, 1.5, -243);
    pole.rotation.z = 0.25;
  }

  /** Clinic interior: bed, desk + chair, medicine shelf, examination table. */
  _buildClinic({ add, woodMat, tinMat }) {
    const { cx, cz } = this._buildRoom(
      { x0: 510, x1: 540, z0: -262, z1: -242, door: [523, 527], sign: ['ক্লিনিক', 'CLINIC', '#B03A2E'] },
      { add, woodMat, tinMat });
    const bed = this.assets.clone('bed_double');
    if (bed) {
      const wrap = normalizeModel(bed, [1.2, 0.8, 2.2]);
      wrap.position.set(515, 0, -258);
      this.group.add(wrap);
      this.collider.addBox(514.4, -259.1, 515.6, -256.9);
    }
    // Desk + chair + medicine shelf + examination table, merged (1 call).
    const furnGeos = [];
    boxAt(furnGeos, 2, 0.8, 0.8, 532, 0.4, -258);
    this.collider.addBox(531, -258.4, 533, -257.6);
    boxAt(furnGeos, 0.5, 0.5, 0.5, 528, 0.25, -255);
    boxAt(furnGeos, 6, 0.08, 0.4, 525, 1.8, -261.6);
    this.collider.addBox(522, -261.8, 528, -261.4);
    boxAt(furnGeos, 1.8, 0.9, 0.7, cx, 0.45, cz + 2);
    this.collider.addBox(cx - 0.9, cz + 1.65, cx + 0.9, cz + 2.35);
    const furn = merged(furnGeos, woodMat);
    if (furn) this.group.add(furn);
    for (let i = 0; i < 4; i++) {
      const bottle = this.assets.clone('medicine_bottle');
      if (!bottle) break;
      const wrap = normalizeModel(bottle, [0.3, 0.45, 0.3]);
      wrap.position.set(523 + i * 1.4, 1.85, -261.6);
      this.group.add(wrap);
    }
  }

  /** Palms + leafy trees (one at each bird spot), benches, streetlights. */
  _buildGreenery() {
    for (const [tx, tz] of [[300, -480], [520, -500], [560, -350], [300, -350], [380, -540], [500, -560]]) {
      const palm = this.assets.clone('tree_palm');
      if (!palm) break;
      const wrap = normalizeModel(palm, [2.5, 5, 2.5]);
      wrap.position.set(tx, 0, tz);
      this.group.add(wrap);
      this.collider.addBox(tx - 0.3, tz - 0.3, tx + 0.3, tz + 0.3);
    }
    for (const b of BIRD_SPOTS) {
      const tree = this.assets.clone('tree_leafy');
      if (!tree) break;
      const wrap = normalizeModel(tree, [2.5, 4, 2.5]);
      wrap.position.set(b.x, 0, b.z);
      this.group.add(wrap);
      this.collider.addBox(b.x - 0.3, b.z - 0.3, b.x + 0.3, b.z + 0.3);
    }
    // P7: three more leafy trees on the south lawn (between the lawn
    // and the pitch) — the park wide shot read empty (P4 known issue 2).
    // They sit north of the park-south camera, so they cost nothing in
    // that profile view.
    for (const [tx, tz] of [[390, -412], [465, -418], [435, -398]]) {
      const tree = this.assets.clone('tree_leafy');
      if (!tree) break;
      const wrap = normalizeModel(tree, [2.5, 4, 2.5]);
      wrap.position.set(tx, 0, tz);
      this.group.add(wrap);
      this.collider.addBox(tx - 0.3, tz - 0.3, tx + 0.3, tz + 0.3);
    }
    for (const [bx, bz] of [[375, -405], [475, -375], [430, -500]]) {
      const bench = this.assets.clone('bench');
      if (!bench) break;
      const wrap = normalizeModel(bench, [1.6, 0.8, 0.6]);
      wrap.position.set(bx, 0, bz);
      this.group.add(wrap);
      this.collider.addBox(bx - 0.8, bz - 0.3, bx + 0.8, bz + 0.3);
    }
    for (const [lx, lz] of [[340, -210], [425, -210], [510, -210]]) {
      const lamp = this.assets.clone('streetlight');
      if (!lamp) break;
      const wrap = normalizeModel(lamp, [0.8, 3.2, 0.8]);
      wrap.position.set(lx, 0, lz);
      this.group.add(wrap);
      this.collider.addBox(lx - 0.3, lz - 0.3, lx + 0.3, lz + 0.3);
    }
  }

  /** One crow perched on each bird tree (the m_z4_photo_birds targets). */
  _buildBirds() {
    for (const b of BIRD_SPOTS) {
      const crow = this.assets.clone('crow');
      if (!crow) break;
      const wrap = normalizeModel(crow, [0.5, 0.3, 0.5]);
      wrap.position.set(b.x, 3.1, b.z);
      wrap.rotation.y = Math.random() * Math.PI * 2;
      this.group.add(wrap);
    }
  }

  /** Arif's red kite: stuck on the school roof above the door, with a
   * string tail. onUse() drops it to the ground by the door. */
  _buildKite({ add }) {
    const g = new THREE.Group();
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9),
      new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.8, side: THREE.DoubleSide }));
    cloth.rotation.z = Math.PI / 4;
    g.add(cloth);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.2, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 0.9 }));
    g.add(spine);
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xf4d35e, roughness: 0.8 });
    for (let i = 0; i < 3; i++) {
      const knot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.02), tailMat);
      knot.position.set(0, -0.7 - i * 0.3, 0);
      g.add(knot);
    }
    g.position.set(325, 3.4, -243.2);
    g.rotation.x = -0.3;
    this.group.add(g);
    this._kiteMesh = g;
  }

  /** Litter for the park cleanup + Arif's lost homework bag. */
  _buildLitterAndBag({ add }) {
    const litterMat = new THREE.MeshStandardMaterial({ color: 0x8a8f93, roughness: 1 });
    for (const s of LITTER_SPOTS) {
      const m = add(new THREE.BoxGeometry(0.3, 0.12, 0.25), litterMat, s.x, 0.06, s.z);
      m.rotation.y = Math.random();
      this._litterMeshes.set(s.id, m);
    }
    const bag = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x3a6ea5, roughness: 0.85 }));
    body.position.y = 0.18;
    bag.add(body);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x2a4a6a, roughness: 0.85 }));
    flap.position.y = 0.38;
    bag.add(flap);
    bag.position.set(390, 0, -410);
    bag.rotation.y = 0.6;
    this.group.add(bag);
    this._bagMesh = bag;
  }

  /** Park sign at the south path, facing the road. */
  _buildParkSign({ add }) {
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 1.4),
      new THREE.MeshStandardMaterial({ map: signTexture('পার্ক', 'PARK', '#1F6F3B'), roughness: 0.9 })
    );
    sign.position.set(400, 2.6, -300);
    this.group.add(sign);
    add(new THREE.BoxGeometry(0.15, 2.6, 0.15),
      new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 0.9 }), 397, 1.3, -300);
    add(new THREE.BoxGeometry(0.15, 2.6, 0.15),
      new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 0.9 }), 403, 1.3, -300);
    this.collider.addBox(396.9, -300.1, 397.1, -299.9);
    this.collider.addBox(402.9, -300.1, 403.1, -299.9);
  }

  /** True inside the park area (Zone 4). */
  inside(x, z) {
    return x >= PARK.x0 && x <= PARK.x1 && z >= PARK.z0 && z <= PARK.z1;
  }

  /** Move the player around the park (world coords). */
  move(x, z, dx, dz, r) {
    return this.collider.move(x, z, dx, dz, r);
  }

  /** Interactables: the bamboo pole, the kite (once it is down),
   * litter, and the homework bag. */
  interactables() {
    const out = [
      { id: 'school_pole_use', kind: 'use', target: 'loc_school', x: 320, z: -240, floor: 0, prompt: 'kitePole' },
    ];
    if (this._kiteDown && this._kiteMesh?.visible !== false) {
      out.push({ id: 'item_kite', kind: 'item', item: 'item_kite', x: 330, z: -238, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_kite' } });
    }
    for (const s of LITTER_SPOTS) {
      if (this._litterMeshes.get(s.id)?.visible !== false) {
        out.push({ id: s.id, kind: 'item', item: s.id, x: s.x, z: s.z, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_litter' } });
      }
    }
    if (this._bagMesh?.visible !== false) {
      out.push({ id: 'item_homework_bag', kind: 'item', item: 'item_homework_bag', x: 390, z: -410, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_homework_bag' } });
    }
    return out;
  }

  /** Hide a collected prop (litter / homework bag / kite). */
  onCollected(itemId) {
    if (this._litterMeshes.has(itemId)) this._litterMeshes.get(itemId).visible = false;
    if (itemId === 'item_homework_bag' && this._bagMesh) this._bagMesh.visible = false;
    if (itemId === 'item_kite' && this._kiteMesh) this._kiteMesh.visible = false;
  }

  /** The bamboo pole hooks the kite off the roof (m_z4_kite s2). */
  onUse(target) {
    if (target === 'loc_school' && !this._kiteDown && this._kiteMesh) {
      this._kiteDown = true;
      this._kiteMesh.position.set(330, 0.15, -238);
      this._kiteMesh.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    }
  }

  dispose() { this.group.removeFromParent(); }
}
