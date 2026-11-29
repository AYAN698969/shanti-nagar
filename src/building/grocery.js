/**
 * Grocery shop (Zone 1): a walk-in shop at loc_grocery, built from
 * procedural walls + a few real GLB props (fridge, shelf, bin).
 * No fade, no separate interior pack — the player walks in through the
 * south door gap. Salma (the shopkeeper) stands outside the door.
 * Buying is NOT in P1 (shop system is a P2+ system); the shop is a
 * place to visit, meet Salma and pick up the tea-run mission.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Collider2D } from '../building/collider.js';
import { normalizeModel } from '../core/assets.js';
import { signTexture } from '../building/materials.js';

/** Collect geometries for one merged mesh. */
function merged(geos, mat) {
  if (!geos.length) return null;
  const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function boxAt(geos, w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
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
/** Merge colourised geometries into ONE vertex-coloured mesh. */
function mergedColored(geos) {
  if (!geos.length) return null;
  const m = new THREE.Mesh(mergeGeometries(geos, false),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/** Footprint (world coords, from config/world/zones.json bld_grocery). */
export const GROCERY = { x0: -278, z0: -264, x1: -262, z1: -258 };
const DOOR = { x0: -271, x1: -269 }; // door gap in the south wall (z = -258)

export class Grocery {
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
    this.group.name = 'grocery';
  }

  init() {
    const { x0, z0, x1, z1 } = GROCERY;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const wallMat = this.mats.plaster;
    const tinMat = new THREE.MeshStandardMaterial({ color: 0x5a6a7a, roughness: 0.6, metalness: 0.4 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    const wallGeos = [];
    const wall = (x, z, w, d) => {
      boxAt(wallGeos, w, 3, d, x, 1.5, z);
      this.collider.addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    };
    // North + east + west walls; south wall split around the door gap.
    wall(cx, z0 + 0.15, x1 - x0, 0.3);
    wall(x1 - 0.15, cz, 0.3, z1 - z0);
    wall(x0 + 0.15, cz, 0.3, z1 - z0);
    wall((x0 + DOOR.x0) / 2, z1 - 0.15, DOOR.x0 - x0, 0.3);
    wall((DOOR.x1 + x1) / 2, z1 - 0.15, x1 - DOOR.x1, 0.3);
    // Lintel above the door.
    boxAt(wallGeos, DOOR.x1 - DOOR.x0, 0.9, 0.3, (DOOR.x0 + DOOR.x1) / 2, 2.55, z1 - 0.15);
    // P7: walls + lintel merged into ONE mesh (was 6).
    const walls = merged(wallGeos, wallMat);
    if (walls) this.group.add(walls);
    // Tin roof (slight overhang) + a warm light inside.
    add(new THREE.BoxGeometry(x1 - x0 + 1, 0.12, z1 - z0 + 1), tinMat, cx, 3.1, cz);
    // P7: warm ceiling panel just under the tin roof (the tin underside
    // read as a dark band at grazing angles).
    const ceil = add(new THREE.PlaneGeometry(x1 - x0, z1 - z0),
      new THREE.MeshStandardMaterial({ color: 0xf2e8d5, emissive: 0x3a2a12, roughness: 0.9, side: THREE.DoubleSide }), cx, 2.98, cz);
    ceil.rotation.x = Math.PI / 2;
    const light = new THREE.PointLight(0xffe6b8, 8, 10, 2);
    light.position.set(cx, 2.6, cz);
    this.group.add(light);
    // Sign board above the door.
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 1),
      new THREE.MeshStandardMaterial({ map: signTexture('মুদি দোকান', 'GROCERY', '#8A5A2B'), roughness: 0.9 })
    );
    sign.position.set(cx, 3.6, z1 + 0.2);
    this.group.add(sign);
    // Floor — P7: warm tile (was the grey-green paver).
    add(new THREE.PlaneGeometry(x1 - x0, z1 - z0), this.mats.floorTile, cx, 0.02, cz).rotation.x = -Math.PI / 2;
    // Counter (south-east) + shelves (north wall) — P7: merged into
    // ONE wood mesh (was 4).
    const woodGeos = [];
    boxAt(woodGeos, 4, 1, 0.8, cx + 3, 0.5, z1 - 1);
    this.collider.addBox(cx + 1, z1 - 1.4, cx + 5, z1 - 0.6);
    // Shelves (north wall) — P2: filled with produce (P1: empty brown
    // boxes). Crates + loose fruit/veg sit on top of each shelf and in
    // crates on the floor in front, so the shop reads as stocked from
    // the doorway.
    const shelfTops = [];
    for (let i = 0; i < 3; i++) {
      boxAt(woodGeos, 3, 1.8, 0.5, x0 + 2.5 + i * 4, 0.9, z0 + 0.6);
      this.collider.addBox(x0 + 1 + i * 4, z0 + 0.35, x0 + 4 + i * 4, z0 + 0.85);
      shelfTops.push(x0 + 2.5 + i * 4);
    }
    const wood = merged(woodGeos, woodMat);
    if (wood) this.group.add(wood);
    // Produce on the shelves: a veg crate + loose fruit on each shelf —
    // P7: the 12 fruit merged into ONE vertex-coloured mesh.
    const produceCols = [0x7fb069, 0xe36414, 0xd62828, 0xf4d35e, 0x9b5de5];
    const fruitGeos = [];
    for (let i = 0; i < 3; i++) {
      const crate = this.assets.clone('veg_crate');
      if (crate) {
        const wrap = normalizeModel(crate, [0.8, 0.45, 0.5]);
        wrap.position.set(shelfTops[i] - 0.8, 1.8, z0 + 0.6);
        this.group.add(wrap);
      }
      for (let j = 0; j < 4; j++) {
        const f = new THREE.SphereGeometry(0.09, 8, 6);
        f.translate(shelfTops[i] - 0.2 + j * 0.35, 1.89, z0 + 0.55 + (j % 2) * 0.12);
        fruitGeos.push(colorize(f, produceCols[(i * 4 + j) % produceCols.length]));
      }
    }
    const fruit = mergedColored(fruitGeos);
    if (fruit) this.group.add(fruit);
    // Two floor crates of produce in front of the shelves.
    for (let i = 0; i < 2; i++) {
      const crate = this.assets.clone('veg_crate');
      if (!crate) break;
      const wrap = normalizeModel(crate, [0.9, 0.5, 0.6]);
      wrap.position.set(x0 + 4 + i * 5, 0, z0 + 2.6);
      wrap.rotation.y = (i - 0.5) * 0.4;
      this.group.add(wrap);
      this.collider.addBox(x0 + 3.5 + i * 5, z0 + 2.3, x0 + 4.5 + i * 5, z0 + 2.9);
    }
    const put = (model, lx, lz, rotY = 0) => {
      const obj = this.assets.clone(model);
      if (!obj) return;
      obj.position.set(lx, 0, lz);
      obj.rotation.y = rotY;
      this.group.add(obj);
    };
    // Fridge normalised to its real size (P1: the raw clone could read
    // as a dark slab — same class of bug as the bookshelf below).
    const fridge = this.assets.clone('fridge');
    if (fridge) {
      const wrap = normalizeModel(fridge, [0.7, 1.8, 0.7]);
      wrap.position.set(x0 + 1, 0, z0 + 1.6);
      wrap.rotation.y = Math.PI / 2;
      this.group.add(wrap);
    }
    this.collider.addBox(x0 + 0.5, z0 + 1.1, x0 + 1.5, z0 + 2.1);
    // Bookshelf on the east wall, normalised to its real size (P1: the
    // raw clone read as a dark slab hanging at the ceiling).
    const shelf = this.assets.clone('bookshelf');
    if (shelf) {
      const wrap = normalizeModel(shelf, [0.9, 1.8, 0.35]);
      wrap.position.set(x1 - 1.0, 0, z0 + 0.6);
      wrap.rotation.y = Math.PI;
      this.group.add(wrap);
    }
    put('bin', x1 - 0.8, z1 - 0.8);
    // Rice/dal sacks (procedural): three soft sacks by the counter —
    // P7: merged into ONE vertex-coloured mesh (was 3).
    const sackCols = [0xd8cdb8, 0xc9a227, 0xb08968];
    const sackGeos = [];
    for (let i = 0; i < 3; i++) {
      const s = new THREE.SphereGeometry(0.45, 10, 8);
      s.scale(1, 0.75, 1);
      s.translate(cx - 4 + i * 1.1, 0.34, z1 - 1.2);
      sackGeos.push(colorize(s, sackCols[i]));
      this.collider.addBox(cx - 4.45 + i * 1.1, z1 - 1.65, cx - 3.55 + i * 1.1, z1 - 0.75);
    }
    const sacks = mergedColored(sackGeos);
    if (sacks) this.group.add(sacks);
    this.scene.add(this.group);
    return this;
  }

  inside(x, z) {
    return x >= GROCERY.x0 - 1 && x <= GROCERY.x1 + 1 && z >= GROCERY.z0 - 1 && z <= GROCERY.z1 + 1;
  }

  /** Move the player around the shop (world coords). */
  move(x, z, dx, dz, r) {
    return this.collider.move(x, z, dx, dz, r);
  }

  dispose() { this.group.removeFromParent(); }
}
