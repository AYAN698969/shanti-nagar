/**
 * Riverside Ghat (Zone 3): the river along the south edge, ghat steps,
 * fish market, a bridge to the far bank, ferry stand + boats, and two
 * walk-in interiors (boat shed, tea house) whose doors face NORTH onto
 * the ghat road — the P2 bazaar shops faced away from their road, these
 * do not. Procedural geometry + reused Z1-pack props (kettle, tea cups,
 * crates, benches, streetlights, palms); no new downloads, 0 new MB.
 * The river is visual only: colliders keep the player on the bank, the
 * steps pocket, the bridge deck and the far-bank strip. No height
 * regions — the player stays at y = 0 (first person, no visible body).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Collider2D } from './collider.js';
import { normalizeModel } from '../core/assets.js';
import { signTexture } from './materials.js';

/** Ghat area (world coords) — also the heroRect in config/world.json. */
export const GHAT = { x0: -600, z0: 200, x1: 600, z1: 600 };

const FISH_STALLS = [
  { x: -180, z: 354 },
  { x: -150, z: 354 },
  { x: -120, z: 354 },
];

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

export class Ghat {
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
    this.group.name = 'ghat';
    this._bagMesh = null;
    this._netMesh = null;
    this._ceilGeos = []; // P7: warm ceiling panels (one merged mesh)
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
    const riverMat = new THREE.MeshStandardMaterial({ color: 0x2e6b5e, roughness: 0.25, metalness: 0.1 });
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xc2a878, roughness: 1 });
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x7a4a22, roughness: 0.85 });
    const hullMat2 = new THREE.MeshStandardMaterial({ color: 0x4a6a8a, roughness: 0.85 });

    // River (south of the bank) + sand bank + far-bank strip + promenade.
    const river = add(new THREE.PlaneGeometry(1200, 180), riverMat, 0, -0.25, 510);
    river.rotation.x = -Math.PI / 2;
    const sand = add(new THREE.PlaneGeometry(1200, 40), sandMat, 0, 0.02, 400);
    sand.rotation.x = -Math.PI / 2;
    const farBank = add(new THREE.PlaneGeometry(1200, 35), sandMat, 0, 0.02, 542.5);
    farBank.rotation.x = -Math.PI / 2;
    const prom = add(new THREE.PlaneGeometry(960, 36), this.mats.footpath, -80, 0.015, 362);
    prom.rotation.x = -Math.PI / 2;

    this._buildSteps({ add });
    this._buildBridge({ add, woodMat, hullMat });
    this._buildMarket({ woodMat });
    this._buildFerryStand({ add, woodMat });
    this._buildBoats({ hullMat, hullMat2 });
    this._buildShed({ add, woodMat, tinMat, hullMat });
    this._buildTeaHouse({ add, woodMat, tinMat });
    this._buildGreenery();
    this._buildBagAndNet({ add });
    this._buildWaterColliders();
    // P7: warm ceiling panels for the two walk-in rooms, merged into
    // ONE mesh (the tin underside read as a dark band at grazing angles).
    const ceil = merged(this._ceilGeos,
      new THREE.MeshStandardMaterial({ color: 0xf2e8d5, emissive: 0x3a2a12, roughness: 0.9, side: THREE.DoubleSide }));
    if (ceil) this.group.add(ceil);
    this.scene.add(this.group);
    return this;
  }

  /** Five wide steps descending from the promenade into the river. */
  _buildSteps({ add }) {
    const geos = [];
    for (let i = 0; i < 5; i++) {
      boxAt(geos, 40, 0.14, 6.4, -400, -0.02 - i * 0.05, 384 + i * 6.2);
    }
    const steps = merged(geos, new THREE.MeshStandardMaterial({ color: 0x9c917f, roughness: 1 }));
    if (steps) this.group.add(steps);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 1.4),
      new THREE.MeshStandardMaterial({ map: signTexture('নদীর ঘাট', 'RIVERSIDE GHAT', '#1F6F3B'), roughness: 0.9 })
    );
    sign.position.set(-400, 2.6, 379);
    sign.rotation.y = Math.PI;
    this.group.add(sign);
    // The sign post is the only solid thing on the steps.
    this.collider.addBox(-401, 378.5, -399, 379.5);
  }

  /** Bridge over the river at x = 200: deck, railings, pillars, sign. */
  _buildBridge({ add, woodMat, hullMat }) {
    add(new THREE.BoxGeometry(10, 0.12, 110), woodMat, 200, 0.06, 470);
    const railGeos = [];
    boxAt(railGeos, 0.4, 1, 110, 194.8, 0.6, 470);
    boxAt(railGeos, 0.4, 1, 110, 205.2, 0.6, 470);
    boxAt(railGeos, 1.2, 3, 1.2, 197, -1.2, 445);
    boxAt(railGeos, 1.2, 3, 1.2, 203, -1.2, 445);
    boxAt(railGeos, 1.2, 3, 1.2, 197, -1.2, 495);
    boxAt(railGeos, 1.2, 3, 1.2, 203, -1.2, 495);
    const rails = merged(railGeos, hullMat);
    if (rails) this.group.add(rails);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 1),
      new THREE.MeshStandardMaterial({ map: signTexture('সেতু', 'BRIDGE', '#3A6EA5'), roughness: 0.9 })
    );
    sign.position.set(200, 2.4, 412);
    sign.rotation.y = Math.PI;
    this.group.add(sign);
    this.collider.addBox(194.6, 415, 195.4, 525);
    this.collider.addBox(204.6, 415, 205.4, 525);
  }

  /** Fish market: three stalls south of the ghat road, facing north. */
  _buildMarket({ woodMat }) {
    const postGeos = [];
    const canopyGeos = [];
    const fishGeos = [];
    const stripe = new THREE.MeshStandardMaterial({ color: 0x2a6f6f, roughness: 0.9, side: THREE.DoubleSide });
    const fishMat = new THREE.MeshStandardMaterial({ color: 0xb8c4c8, roughness: 0.4, metalness: 0.5 });
    for (const s of FISH_STALLS) {
      for (const [px, pz] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) {
        boxAt(postGeos, 0.12, 2.2, 0.12, s.x + px, 1.1, s.z + pz);
      }
      boxAt(canopyGeos, 3.6, 0.08, 2.6, s.x, 2.25, s.z);
      boxAt(postGeos, 3.2, 0.9, 0.8, s.x, 0.45, s.z);
      // A pile of fish on the counter (one merged box per stall).
      boxAt(fishGeos, 2.2, 0.18, 0.5, s.x, 0.98, s.z, 0.1);
      this.collider.addBox(s.x - 1.6, s.z - 0.4, s.x + 1.6, s.z + 0.4);
      const crate = this.assets.clone('veg_crate');
      if (crate) {
        const wrap = normalizeModel(crate, [0.8, 0.45, 0.5]);
        wrap.position.set(s.x + 2.4, 0, s.z + 0.5);
        this.group.add(wrap);
      }
    }
    const posts = merged(postGeos, woodMat);
    if (posts) this.group.add(posts);
    const canopies = merged(canopyGeos, stripe);
    if (canopies) this.group.add(canopies);
    const fish = merged(fishGeos, fishMat);
    if (fish) this.group.add(fish);
  }

  /** Ferry stand at (100, 340): shelter, bench, sign. */
  _buildFerryStand({ add, woodMat }) {
    const cx = 100, cz = 340;
    // P7: posts + roof merged into one wood mesh (was 5 meshes).
    const woodGeos = [];
    for (const [px, pz] of [[-2, -1.5], [2, -1.5], [-2, 1.5], [2, 1.5]]) {
      boxAt(woodGeos, 0.12, 2.4, 0.12, cx + px, 1.2, cz + pz);
    }
    boxAt(woodGeos, 4.6, 0.1, 3.6, cx, 2.5, cz);
    const shelter = merged(woodGeos, woodMat);
    if (shelter) this.group.add(shelter);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 1),
      new THREE.MeshStandardMaterial({ map: signTexture('ফেরি ঘাট', 'FERRY STAND', '#1F6F3B'), roughness: 0.9 })
    );
    sign.position.set(cx, 2.9, cz - 1.9);
    this.group.add(sign);
    const bench = this.assets.clone('bench');
    if (bench) {
      const wrap = normalizeModel(bench, [1.6, 0.8, 0.6]);
      wrap.position.set(cx, 0, cz + 2.6);
      this.group.add(wrap);
      this.collider.addBox(cx - 0.8, cz + 2.3, cx + 0.8, cz + 2.9);
    }
  }

  /** One wooden boat: hull, benches, canopy; optional mast + sail.
   * P7: hull + bow merged (one mesh), benches + mast merged (one
   * wood mesh) — was 5–6 meshes per boat, 5 boats on the bank. */
  _boat(x, z, len, mat, withMast) {
    const g = new THREE.Group();
    const hullGeos = [];
    boxAt(hullGeos, len, 0.6, 2, 0, 0.1, 0);
    const bowGeo = new THREE.CylinderGeometry(0.9, 0.2, 1.6, 4);
    bowGeo.rotateZ(Math.PI / 2);
    bowGeo.rotateY(Math.PI / 4);
    bowGeo.translate(len / 2 + 0.6, 0.1, 0);
    hullGeos.push(bowGeo);
    const hull = merged(hullGeos, mat);
    if (hull) g.add(hull);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
    const woodGeos = [];
    for (const bx of [-len / 4, len / 4]) {
      boxAt(woodGeos, 0.5, 0.08, 1.7, bx, 0.45, 0);
    }
    if (withMast) {
      const mastGeo = new THREE.CylinderGeometry(0.05, 0.05, 4, 6);
      mastGeo.translate(0, 2.2, 0);
      woodGeos.push(mastGeo);
    }
    const wood = merged(woodGeos, woodMat);
    if (wood) g.add(wood);
    if (withMast) {
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.4),
        new THREE.MeshStandardMaterial({ color: 0xf5f5f2, roughness: 0.9, side: THREE.DoubleSide }));
      sail.position.set(0.6, 2.4, 0);
      g.add(sail);
    }
    g.position.set(x, 0, z);
    this.group.add(g);
    return g;
  }

  /** Ferry boat + Jalil's boat + three moored boats along the bank. */
  _buildBoats({ hullMat, hullMat2 }) {
    this._boat(100, 366, 8, hullMat2, false);
    this.collider.addBox(95, 363, 105, 369);
    this._boat(-385, 415, 5, hullMat, true);
    this.collider.addBox(-388.5, 412.5, -381.5, 417.5);
    for (const [bx, bz, mat] of [[-300, 410, hullMat], [-60, 412, hullMat2], [250, 410, hullMat]]) {
      this._boat(bx, bz, 5, mat, false);
      this.collider.addBox(bx - 3, bz - 1.2, bx + 3, bz + 1.2);
    }
  }

  /** One walk-in room: walls with a NORTH door gap (faces the road),
   * tin roof, sign on the north wall, warm light. Returns the centre.
   * P7: the six wall boxes + lintel merge into ONE mesh (was 7 meshes
   * per room); colliders are unchanged. */
  _buildRoom(s, { add, woodMat, tinMat }) {
    const { x0, z0, x1, z1, door } = s;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const wallMat = this.mats.plaster;
    const wallGeos = [];
    const wall = (x, z, w, d) => {
      boxAt(wallGeos, w, 3, d, x, 1.5, z);
      this.collider.addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    };
    // South wall full; east/west full; north wall split by the door gap.
    wall(cx, z1 - 0.15, x1 - x0, 0.3);
    wall(x1 - 0.15, cz, 0.3, z1 - z0);
    wall(x0 + 0.15, cz, 0.3, z1 - z0);
    wall((x0 + door[0]) / 2, z0 + 0.15, door[0] - x0, 0.3);
    wall((door[1] + x1) / 2, z0 + 0.15, x1 - door[1], 0.3);
    boxAt(wallGeos, door[1] - door[0], 0.9, 0.3, cx, 2.55, z0 + 0.15);
    const walls = merged(wallGeos, wallMat);
    if (walls) this.group.add(walls);
    add(new THREE.BoxGeometry(x1 - x0 + 1, 0.12, z1 - z0 + 1), tinMat, cx, 3.1, cz);
    // P7: warm ceiling panel just under the tin roof (see _ceilGeos).
    const ceilGeo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    ceilGeo.rotateX(Math.PI / 2); // face down
    ceilGeo.translate(cx, 2.98, cz);
    this._ceilGeos.push(ceilGeo);
    const light = new THREE.PointLight(0xffe6b8, 8, 10, 2);
    light.position.set(cx, 2.6, cz);
    this.group.add(light);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 1.2),
      new THREE.MeshStandardMaterial({ map: signTexture(s.sign[0], s.sign[1], s.sign[2]), roughness: 0.9 })
    );
    sign.position.set(cx, 3.6, z0 - 0.2);
    sign.rotation.y = Math.PI;
    this.group.add(sign);
    // P7: warm tile floor (was the grey-green paver).
    const floor = add(new THREE.PlaneGeometry(x1 - x0, z1 - z0), this.mats.floorTile, cx, 0.02, cz);
    floor.rotation.x = -Math.PI / 2;
    return { cx, cz };
  }

  /** Boat shed interior: a hull on trestles, coiled nets, oars. */
  _buildShed({ add, woodMat, tinMat, hullMat }) {
    const { cx, cz } = this._buildRoom(
      { x0: -380, x1: -360, z0: 350, z1: 370, door: [-372, -368], sign: ['নৌকার ঘর', 'BOAT SHED', '#3A6EA5'] },
      { add, woodMat, tinMat });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6, 0.8, 2), hullMat);
    hull.position.set(cx, 0.9, cz);
    hull.castShadow = true;
    this.group.add(hull);
    this.collider.addBox(cx - 3, cz - 1, cx + 3, cz + 1);
    // P7: trestles + oars merged (one wood mesh), nets merged (one mesh).
    const woodGeos = [];
    for (const tx of [-2, 2]) {
      boxAt(woodGeos, 0.3, 0.5, 1.8, cx + tx, 0.25, cz);
    }
    for (const [ox, oz, ry] of [[-378.5, 355, 0.4], [-361.5, 355, -0.4]]) {
      const oarGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6);
      oarGeo.rotateZ(ry);
      oarGeo.translate(ox, 1.1, oz);
      woodGeos.push(oarGeo);
    }
    const shedWood = merged(woodGeos, woodMat);
    if (shedWood) this.group.add(shedWood);
    const netMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 1 });
    const netGeos = [];
    for (const [nx, nz] of [[-376, 367], [-364, 367]]) {
      const netGeo = new THREE.TorusGeometry(0.4, 0.12, 8, 16);
      netGeo.rotateX(Math.PI / 2);
      netGeo.translate(nx, 0.12, nz);
      netGeos.push(netGeo);
    }
    const nets = merged(netGeos, netMat);
    if (nets) this.group.add(nets);
  }

  /** Tea house interior: counter + kettle + cups, tables, stools. */
  _buildTeaHouse({ add, woodMat, tinMat }) {
    const { cx, cz } = this._buildRoom(
      { x0: -258, x1: -242, z0: 344, z1: 352, door: [-252, -248], sign: ['আমিনার চায়ের ঘর', 'TEA HOUSE', '#7A3A5A'] },
      { add, woodMat, tinMat });
    // Counter along the south wall; the brew-tea use point is its front.
    add(new THREE.BoxGeometry(6, 1, 0.8), woodMat, cx, 0.5, 351);
    this.collider.addBox(cx - 3, 350.6, cx + 3, 351.4);
    const kettle = this.assets.clone('kettle');
    if (kettle) {
      const wrap = normalizeModel(kettle, [0.35, 0.3, 0.35]);
      wrap.position.set(cx - 1, 1.0, 351);
      this.group.add(wrap);
    }
    for (let i = 0; i < 2; i++) {
      const cup = this.assets.clone('tea_cup');
      if (!cup) break;
      const wrap = normalizeModel(cup, [0.18, 0.12, 0.18]);
      wrap.position.set(cx + 0.5 + i * 0.5, 1.0, 351);
      this.group.add(wrap);
    }
    // Two small tables with stools on the shop floor — merged into
    // one mesh per table (top + leg + 2 stools share one material).
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.9 });
    for (const [tx, tz] of [[-254, 347.5], [-246, 347.5]]) {
      const tableGeos = [];
      const topGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.06, 12);
      topGeo.translate(tx, 0.75, tz);
      tableGeos.push(topGeo);
      const legGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.75, 6);
      legGeo.translate(tx, 0.38, tz);
      tableGeos.push(legGeo);
      for (const [sx, sz] of [[-0.9, 0], [0.9, 0]]) {
        const stoolGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.4, 8);
        stoolGeo.translate(tx + sx, 0.2, tz);
        tableGeos.push(stoolGeo);
      }
      const table = merged(tableGeos, tableMat);
      if (table) this.group.add(table);
      this.collider.addBox(tx - 0.7, tz - 0.7, tx + 0.7, tz + 0.7);
    }
  }

  /** Palms + leafy trees along the bank, benches, streetlights. */
  _buildGreenery() {
    for (const [tx, tz] of [[-500, 375], [-300, 375], [-100, 375], [150, 375], [300, 375], [450, 375]]) {
      const palm = this.assets.clone('tree_palm');
      if (!palm) break;
      const wrap = normalizeModel(palm, [2.5, 5, 2.5]);
      wrap.position.set(tx, 0, tz);
      this.group.add(wrap);
    }
    for (const [tx, tz] of [[-200, 375], [50, 375]]) {
      const tree = this.assets.clone('tree_leafy');
      if (!tree) break;
      const wrap = normalizeModel(tree, [2.5, 4, 2.5]);
      wrap.position.set(tx, 0, tz);
      this.group.add(wrap);
    }
    for (const [bx, bz] of [[-415, 378], [90, 346]]) {
      const bench = this.assets.clone('bench');
      if (!bench) break;
      const wrap = normalizeModel(bench, [1.6, 0.8, 0.6]);
      wrap.position.set(bx, 0, bz);
      this.group.add(wrap);
      this.collider.addBox(bx - 0.8, bz - 0.3, bx + 0.8, bz + 0.3);
    }
    for (const [lx, lz] of [[-350, 346], [-50, 346], [150, 346]]) {
      const lamp = this.assets.clone('streetlight');
      if (!lamp) break;
      const wrap = normalizeModel(lamp, [0.8, 3.2, 0.8]);
      wrap.position.set(lx, 0, lz);
      this.group.add(wrap);
      this.collider.addBox(lx - 0.3, lz - 0.3, lx + 0.3, lz + 0.3);
    }
    // P7: two more benches + a lamp on the promenade — the ghat wide
    // shot read flat and empty from the road (P3 known issue 3).
    for (const [bx, bz] of [[-200, 378], [250, 378]]) {
      const bench = this.assets.clone('bench');
      if (!bench) break;
      const wrap = normalizeModel(bench, [1.6, 0.8, 0.6]);
      wrap.position.set(bx, 0, bz);
      this.group.add(wrap);
      this.collider.addBox(bx - 0.8, bz - 0.3, bx + 0.8, bz + 0.3);
    }
    const promLamp = this.assets.clone('streetlight');
    if (promLamp) {
      const wrap = normalizeModel(promLamp, [0.8, 3.2, 0.8]);
      wrap.position.set(0, 0, 370);
      this.group.add(wrap);
      this.collider.addBox(-0.3, 369.7, 0.3, 370.3);
    }
  }

  /** The swapped bag (ferry mix-up) + the lost net, hidden on collect. */
  _buildBagAndNet({ add }) {
    const bag = add(new THREE.BoxGeometry(0.5, 0.35, 0.25),
      new THREE.MeshStandardMaterial({ color: 0xb03a2e, roughness: 0.8 }), 100, 0.18, 363);
    bag.rotation.y = 0.4;
    this._bagMesh = bag;
    const net = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.12, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 1 }));
    net.rotation.x = Math.PI / 2;
    net.position.set(-320, 0.12, 360);
    this.group.add(net);
    this._netMesh = net;
  }

  /** Keep the player out of deep water: the river is blocked except
   * the bridge deck corridor, the steps pocket and the far-bank strip. */
  _buildWaterColliders() {
    this.collider.addBox(-600, 415, 195, 525); // river west of the bridge
    this.collider.addBox(205, 415, 600, 525); // river east of the bridge
    this.collider.addBox(-600, 560, 600, 600); // far edge of the far bank
    this.collider.addBox(-420, 412, -380, 415); // water past the steps
  }

  /** True inside the ghat area (riverfront + far bank). */
  inside(x, z) {
    return x >= GHAT.x0 && x <= GHAT.x1 && z >= GHAT.z0 && z <= GHAT.z1;
  }

  /** Move the player around the ghat (world coords). */
  move(x, z, dx, dz, r) {
    return this.collider.move(x, z, dx, dz, r);
  }

  /** Interactables: the two collectable items + the tea counter use. */
  interactables() {
    const out = [
      { id: 'tea_house_use', kind: 'use', target: 'loc_tea_house', x: -250, z: 349.5, floor: 0, prompt: 'brewTea' },
    ];
    if (this._bagMesh?.visible !== false) {
      out.push({ id: 'item_swapped_bag', kind: 'item', item: 'item_swapped_bag', x: 100, z: 363, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_swapped_bag' } });
    }
    if (this._netMesh?.visible !== false) {
      out.push({ id: 'item_fishing_net', kind: 'item', item: 'item_fishing_net', x: -320, z: 360, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_fishing_net' } });
    }
    return out;
  }

  /** Hide a collected prop (swapped bag / fishing net). */
  onCollected(itemId) {
    if (itemId === 'item_swapped_bag' && this._bagMesh) this._bagMesh.visible = false;
    if (itemId === 'item_fishing_net' && this._netMesh) this._netMesh.visible = false;
  }

  dispose() { this.group.removeFromParent(); }
}
