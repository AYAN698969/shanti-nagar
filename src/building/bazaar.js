/**
 * Bazaar (Zone 2): the main market road at z = -400 with three open
 * stalls on the south side, three walk-in shops + a pharmacy on the
 * north side, a rickshaw stand up the lane and an old generator.
 * Procedural walls + a few real GLB props (sweets_box, medicine_bottle,
 * veg_crate, auto_rickshaw) — no new downloads, Z2 reuses the Z1 pack.
 * The player walks into the shops through the south door gaps, exactly
 * like the Z1 grocery. One Collider2D covers the whole bazaar.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Collider2D } from './collider.js';
import { normalizeModel } from '../core/assets.js';
import { signTexture } from './materials.js';

/** Bazaar area (world coords) — also the heroRect in config/world.json. */
export const BAZAAR = { x0: -140, z0: -435, x1: 170, z1: -260 };

const SHOPS = [
  { id: 'sweets', x0: 52, x1: 68, z0: -390, z1: -382, door: [58, 62], sign: ['মিষ্টির দোকান', 'SWEETS', '#B03A2E'], props: 'sweets' },
  { id: 'cloth', x0: -48, x1: -32, z0: -390, z1: -382, door: [-42, -38], sign: ['কাপড়ের দোকান', 'CLOTH', '#7A3A5A'], props: 'cloth' },
  { id: 'electric', x0: 102, x1: 118, z0: -390, z1: -382, door: [108, 112], sign: ['বৈদ্যুতিক দোকান', 'ELECTRIC', '#3A6EA5'], props: 'electric' },
  { id: 'pharmacy', x0: 142, x1: 158, z0: -312, z1: -304, door: [148, 152], sign: ['ফার্মেসি', 'PHARMACY', '#1F6F3B'], props: 'pharmacy' },
];

const STALLS = [
  { id: 'veg', loc: 'loc_stall_veg', x: -20, z: -406, stripe: ['#2E7D32', '#F5F5F2'], kind: 'veg' },
  { id: 'cloth', loc: 'loc_stall_cloth', x: -70, z: -406, stripe: ['#B03A2E', '#F5F5F2'], kind: 'cloth' },
  { id: 'flower', loc: 'loc_stall_flower', x: 100, z: -406, stripe: ['#C2185B', '#F5F5F2'], kind: 'flower' },
];

/** Striped canopy texture (canvas, two colours). */
function stripeTexture(c1, c2) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c1 : c2; g.fillRect(i * 16, 0, 16, 128); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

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
/** Fill a geometry's vertex-colour attribute with one colour. */
function colorize(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
/** Merge colourised geometries into ONE mesh with vertex colours
 * (P7: the bazaar's fruit/bolts/flowers were 1 mesh per piece). */
function mergedColored(geos) {
  if (!geos.length) return null;
  const m = new THREE.Mesh(mergeGeometries(geos, false),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export class Bazaar {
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
    this.group.name = 'bazaar';
    this._medicineMesh = null;
    this._basketMesh = null;
    this._ceilGeos = []; // P7: warm ceiling panels (one merged mesh)
  }

  init() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
    const tinMat = new THREE.MeshStandardMaterial({ color: 0x5a6a7a, roughness: 0.6, metalness: 0.4 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 0.9 });
    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    // Bazaar road (asphalt) + footpaths on both sides.
    const road = add(new THREE.PlaneGeometry(380, 8), this.mats.road, 10, 0.01, -400);
    road.rotation.x = -Math.PI / 2;
    const pathN = add(new THREE.PlaneGeometry(380, 6), this.mats.footpath, 10, 0.015, -393);
    pathN.rotation.x = -Math.PI / 2;
    const pathS = add(new THREE.PlaneGeometry(380, 4), this.mats.footpath, 10, 0.015, -408);
    pathS.rotation.x = -Math.PI / 2;

    for (const s of SHOPS) this._buildShop(s, { add, woodMat, tinMat });
    for (const s of STALLS) this._buildStall(s, { add, woodMat, postMat });
    this._buildStand({ add, woodMat, postMat });
    this._buildGenerator({ add });
    this._buildBasket({ add });
    // P7: warm ceiling panels for the four walk-in shops, merged into
    // ONE mesh (the tin underside read as a dark band at grazing angles).
    const ceil = merged(this._ceilGeos,
      new THREE.MeshStandardMaterial({ color: 0xf2e8d5, emissive: 0x3a2a12, roughness: 0.9, side: THREE.DoubleSide }));
    if (ceil) this.group.add(ceil);
    this.scene.add(this.group);
    return this;
  }

  /** One walk-in shop: walls with a south door gap, roof, sign, counter, shelves, props.
   * P7: walls + lintel merged into ONE mesh per shop (was 7); counter +
   * shelf merged into one wood mesh (was 2). */
  _buildShop(s, { add, woodMat, tinMat }) {
    const { x0, z0, x1, z1, door } = s;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const wallMat = this.mats.plaster;
    const wallGeos = [];
    const wall = (x, z, w, d) => {
      boxAt(wallGeos, w, 3, d, x, 1.5, z);
      this.collider.addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    };
    wall(cx, z0 + 0.15, x1 - x0, 0.3);
    wall(x1 - 0.15, cz, 0.3, z1 - z0);
    wall(x0 + 0.15, cz, 0.3, z1 - z0);
    wall((x0 + door[0]) / 2, z1 - 0.15, door[0] - x0, 0.3);
    wall((door[1] + x1) / 2, z1 - 0.15, x1 - door[1], 0.3);
    boxAt(wallGeos, door[1] - door[0], 0.9, 0.3, cx, 2.55, z1 - 0.15);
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
    sign.position.set(cx, 3.6, z1 + 0.2);
    this.group.add(sign);
    // P7: warm tile floor (was the grey-green paver).
    const floor = add(new THREE.PlaneGeometry(x1 - x0, z1 - z0), this.mats.floorTile, cx, 0.02, cz);
    floor.rotation.x = -Math.PI / 2;
    // Counter near the door (east side) + a long shelf on the north wall.
    const woodGeos = [];
    boxAt(woodGeos, 3, 1, 0.8, cx + 4, 0.5, z1 - 1.2);
    this.collider.addBox(cx + 2.5, z1 - 1.6, cx + 5.5, z1 - 0.8);
    boxAt(woodGeos, 8, 1.8, 0.5, cx, 0.9, z0 + 0.6);
    this.collider.addBox(cx - 4, z0 + 0.35, cx + 4, z0 + 0.85);
    const wood = merged(woodGeos, woodMat);
    if (wood) this.group.add(wood);
    if (s.props === 'sweets') this._sweetsProps(cx, z0, z1);
    else if (s.props === 'cloth') this._clothProps(cx, z0, z1);
    else if (s.props === 'electric') this._electricProps(cx, z0, z1);
    else if (s.props === 'pharmacy') this._pharmacyProps(cx, z0, z1);
  }

  _sweetsProps(cx, z0, z1) {
    // Boxes of sweets on the counter and the shelf.
    for (let i = 0; i < 3; i++) {
      const b = this.assets.clone('sweets_box');
      if (!b) break;
      const wrap = normalizeModel(b, [0.55, 0.35, 0.35]);
      wrap.position.set(cx + 3 + i * 0.9, 1.0, z1 - 1.2);
      this.group.add(wrap);
    }
    for (let i = 0; i < 2; i++) {
      const b = this.assets.clone('sweets_box');
      if (!b) break;
      const wrap = normalizeModel(b, [0.6, 0.4, 0.4]);
      wrap.position.set(cx - 2 + i * 2.5, 1.8, z0 + 0.6);
      this.group.add(wrap);
    }
  }

  _clothProps(cx, z0, z1) {
    // Bolts of cloth (bright boxes) stacked on the shelf + counter —
    // P7: merged into ONE vertex-coloured mesh (was 8 meshes).
    const cols = [0xd62828, 0x2a9d8f, 0xf4d35e, 0x9b5de5, 0x3a6ea5, 0xe36414];
    const geos = [];
    for (let i = 0; i < 6; i++) {
      const g = new THREE.BoxGeometry(0.9, 0.22, 0.4);
      g.translate(cx - 3 + (i % 3) * 1.6, 1.9 + Math.floor(i / 3) * 0.25, z0 + 0.6);
      geos.push(colorize(g, cols[i % cols.length]));
    }
    for (let i = 0; i < 2; i++) {
      const g = new THREE.BoxGeometry(0.9, 0.22, 0.4);
      g.translate(cx + 3.2 + i * 1.1, 1.12, z1 - 1.2);
      geos.push(colorize(g, cols[(i + 2) % cols.length]));
    }
    const bolts = mergedColored(geos);
    if (bolts) this.group.add(bolts);
  }

  _electricProps(cx, z0, z1) {
    // Small appliances (boxes) on the shelf + a ceiling fan on display —
    // P7: the 4 boxes merged into ONE vertex-coloured mesh.
    const cols = [0x8a8f93, 0x2e2a26, 0xb03a2e, 0x3a6ea5];
    const geos = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.BoxGeometry(0.5, 0.35, 0.35);
      g.translate(cx - 3 + i * 1.8, 1.98, z0 + 0.6);
      geos.push(colorize(g, cols[i]));
    }
    const boxes = mergedColored(geos);
    if (boxes) this.group.add(boxes);
    const fan = this.assets.clone('ceiling_fan');
    if (fan) {
      const wrap = normalizeModel(fan, [1.0, 0.3, 1.0]);
      wrap.position.set(cx - 3, 2.7, z1 - 3);
      this.group.add(wrap);
    }
  }

  _pharmacyProps(cx, z0, z1) {
    // Medicine bottles on the shelf; the collectable bottle sits on the
    // counter's front edge so the player can reach it from the doorway.
    for (let i = 0; i < 3; i++) {
      const b = this.assets.clone('medicine_bottle');
      if (!b) break;
      const wrap = normalizeModel(b, [0.3, 0.45, 0.3]);
      wrap.position.set(cx - 2.5 + i * 1.8, 1.8, z0 + 0.6);
      this.group.add(wrap);
    }
    const med = this.assets.clone('medicine_bottle');
    if (med) {
      const wrap = normalizeModel(med, [0.3, 0.45, 0.3]);
      wrap.position.set(cx, 1.0, z1 - 1.55);
      this.group.add(wrap);
      this._medicineMesh = wrap;
    }
  }

  /** One open market stall: 4 posts, striped canopy, counter, goods.
   * P7: the 4 posts merged into ONE mesh; the small coloured goods
   * (fruit / bolts / stems + blooms) merged into ONE vertex-coloured
   * mesh each (was 1 mesh per piece). */
  _buildStall(s, { add, woodMat, postMat }) {
    const { x, z } = s;
    const postGeos = [];
    for (const [px, pz] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) {
      boxAt(postGeos, 0.12, 2.2, 0.12, x + px, 1.1, z + pz);
    }
    const posts = merged(postGeos, postMat);
    if (posts) this.group.add(posts);
    const canopy = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 2.6),
      new THREE.MeshStandardMaterial({ map: stripeTexture(s.stripe[0], s.stripe[1]), roughness: 0.9, side: THREE.DoubleSide })
    );
    canopy.rotation.x = -Math.PI / 2 + 0.12;
    canopy.position.set(x, 2.25, z);
    this.group.add(canopy);
    add(new THREE.BoxGeometry(3.2, 0.9, 0.8), woodMat, x, 0.45, z);
    this.collider.addBox(x - 1.6, z - 0.4, x + 1.6, z + 0.4);
    if (s.kind === 'veg') {
      for (let i = 0; i < 2; i++) {
        const crate = this.assets.clone('veg_crate');
        if (!crate) break;
        const wrap = normalizeModel(crate, [0.8, 0.45, 0.5]);
        wrap.position.set(x - 0.7 + i * 1.4, 0.9, z);
        this.group.add(wrap);
      }
      const cols = [0x7fb069, 0xe36414, 0xd62828, 0xf4d35e];
      const fruitGeos = [];
      for (let i = 0; i < 6; i++) {
        const g = new THREE.SphereGeometry(0.09, 8, 6);
        g.translate(x - 1.1 + i * 0.45, 0.99, z + (i % 2 ? 0.15 : -0.15));
        fruitGeos.push(colorize(g, cols[i % cols.length]));
      }
      const fruit = mergedColored(fruitGeos);
      if (fruit) this.group.add(fruit);
    } else if (s.kind === 'cloth') {
      const cols = [0xd62828, 0x2a9d8f, 0xf4d35e, 0x9b5de5];
      const boltGeos = [];
      for (let i = 0; i < 4; i++) {
        const g = new THREE.BoxGeometry(0.7, 0.2, 0.45);
        g.translate(x - 1 + i * 0.7, 1.0, z);
        boltGeos.push(colorize(g, cols[i]));
      }
      const bolts = mergedColored(boltGeos);
      if (bolts) this.group.add(bolts);
    } else {
      // Flower stall: stems + coloured blooms in a row on the counter.
      const cols = [0xd62828, 0xf4d35e, 0xe36414, 0x9b5de5, 0xef476f, 0xff8fa3];
      const stemGeos = [];
      const bloomGeos = [];
      for (let i = 0; i < 6; i++) {
        const stem = new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6);
        stem.translate(x - 1.2 + i * 0.48, 1.05, z);
        stemGeos.push(stem);
        const bloom = new THREE.SphereGeometry(0.1, 8, 6);
        bloom.translate(x - 1.2 + i * 0.48, 1.24, z);
        bloomGeos.push(colorize(bloom, cols[i]));
      }
      const stems = merged(stemGeos, new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.9 }));
      if (stems) this.group.add(stems);
      const blooms = mergedColored(bloomGeos);
      if (blooms) this.group.add(blooms);
    }
  }

  /** Rickshaw stand up the lane: shelter, two parked rickshaws, bench, sign.
   * P7: the 4 shelter posts merged into ONE mesh (was 4). */
  _buildStand({ add, woodMat, postMat }) {
    const cx = -100, cz = -270;
    const postGeos = [];
    for (const [px, pz] of [[-2, -1.5], [2, -1.5], [-2, 1.5], [2, 1.5]]) {
      boxAt(postGeos, 0.12, 2.4, 0.12, cx + px, 1.2, cz + pz);
    }
    const posts = merged(postGeos, postMat);
    if (posts) this.group.add(posts);
    add(new THREE.BoxGeometry(4.6, 0.1, 3.6), woodMat, cx, 2.5, cz);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 1),
      new THREE.MeshStandardMaterial({ map: signTexture('রিকশা স্ট্যান্ড', 'RICKSHAW STAND', '#1F6F3B'), roughness: 0.9 })
    );
    sign.position.set(cx, 2.9, cz + 1.9);
    this.group.add(sign);
    for (const [rx, rz] of [[-102.5, -272.5], [-97.5, -267.5]]) {
      const rick = this.assets.clone('auto_rickshaw');
      if (!rick) break;
      const wrap = normalizeModel(rick, [2.2, 1.4, 1.4]);
      wrap.position.set(rx, 0, rz);
      wrap.rotation.y = Math.PI / 2;
      this.group.add(wrap);
      this.collider.addBox(rx - 1.1, rz - 0.7, rx + 1.1, rz + 0.7);
    }
    const bench = this.assets.clone('bench');
    if (bench) {
      const wrap = normalizeModel(bench, [1.6, 0.8, 0.6]);
      wrap.position.set(cx, 0, cz - 2.6);
      this.group.add(wrap);
      this.collider.addBox(cx - 0.8, cz - 2.9, cx + 0.8, cz - 2.3);
    }
  }

  /** The old generator behind the stalls (m_z2_generator). */
  _buildGenerator({ add }) {
    const x = 30, z = -425;
    const body = new THREE.MeshStandardMaterial({ color: 0x2e5d43, roughness: 0.5, metalness: 0.5 });
    add(new THREE.BoxGeometry(1.2, 1.0, 0.8), body, x, 0.5, z);
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a8f93, roughness: 0.4, metalness: 0.7 }), x + 0.4, 1.3, z);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 0.5),
      new THREE.MeshStandardMaterial({ map: signTexture('জেনারেটর', 'GENERATOR', '#2E2A26'), roughness: 0.9 })
    );
    sign.position.set(x, 1.9, z + 0.6);
    this.group.add(sign);
    this.collider.addBox(x - 0.6, z - 0.4, x + 0.6, z + 0.4);
  }

  /** Nasrin's lost basket (m_z2_missing_basket) — hidden on collect.
   * P7: body + rim merged (one mesh), the 3 fruit merged (one
   * vertex-coloured mesh) — was 5 meshes. */
  _buildBasket({ add }) {
    const x = -120, z = -408;
    const basketMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 1, side: THREE.DoubleSide });
    const g = new THREE.Group();
    const basketGeos = [];
    const bodyGeo = new THREE.CylinderGeometry(0.35, 0.28, 0.25, 10, 1, true);
    bodyGeo.translate(0, 0.13, 0);
    basketGeos.push(bodyGeo);
    const rimGeo = new THREE.TorusGeometry(0.35, 0.03, 8, 16);
    rimGeo.rotateX(Math.PI / 2);
    rimGeo.translate(0, 0.26, 0);
    basketGeos.push(rimGeo);
    const basket = merged(basketGeos, basketMat);
    if (basket) g.add(basket);
    const cols = [0x7fb069, 0xe36414, 0xf4d35e];
    const fruitGeos = [];
    for (let i = 0; i < 3; i++) {
      const f = new THREE.SphereGeometry(0.09, 8, 6);
      f.translate(-0.1 + i * 0.1, 0.3, (i % 2 ? 0.08 : -0.08));
      fruitGeos.push(colorize(f, cols[i]));
    }
    const fruit = mergedColored(fruitGeos);
    if (fruit) g.add(fruit);
    g.position.set(x, 0, z);
    this.group.add(g);
    this._basketMesh = g;
  }

  /** True inside the bazaar area (or on the bazaar road west of it). */
  inside(x, z) {
    return (x >= BAZAAR.x0 && x <= BAZAAR.x1 && z >= BAZAAR.z0 && z <= BAZAAR.z1)
      || (x >= -180 && x <= 200 && z >= -412 && z <= -388);
  }

  /** Move the player around the bazaar (world coords). */
  move(x, z, dx, dz, r) {
    return this.collider.move(x, z, dx, dz, r);
  }

  /** Interactables: stall uses, generator + electric-shop uses, two items. */
  interactables() {
    const out = [
      { id: 'stall_veg_use', kind: 'use', target: 'loc_stall_veg', x: -20, z: -404.3, floor: 0, prompt: 'helpStall' },
      { id: 'stall_cloth_use', kind: 'use', target: 'loc_stall_cloth', x: -70, z: -404.3, floor: 0, prompt: 'helpStall' },
      { id: 'stall_flower_use', kind: 'use', target: 'loc_stall_flower', x: 100, z: -404.3, floor: 0, prompt: 'helpStall' },
      { id: 'generator_use', kind: 'use', target: 'loc_generator', item: 'item_generator_part', x: 30, z: -423.6, floor: 0, prompt: 'useItem', promptVars: { item: 'item_generator_part' } },
      { id: 'electric_use', kind: 'use', target: 'loc_electric_shop', x: 110, z: -381.5, floor: 0, prompt: 'getPart' },
    ];
    if (this._medicineMesh?.visible !== false) {
      out.push({ id: 'item_medicine', kind: 'item', item: 'item_medicine', x: 150, z: -304.7, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_medicine' } });
    }
    if (this._basketMesh?.visible !== false) {
      out.push({ id: 'item_basket', kind: 'item', item: 'item_basket', x: -120, z: -408, floor: 0, prompt: 'pickUp', promptVars: { item: 'item_basket' } });
    }
    return out;
  }

  /** Hide a collected prop (medicine bottle / basket). */
  onCollected(itemId) {
    if (itemId === 'item_medicine' && this._medicineMesh) this._medicineMesh.visible = false;
    if (itemId === 'item_basket' && this._basketMesh) this._basketMesh.visible = false;
  }

  dispose() { this.group.removeFromParent(); }
}
