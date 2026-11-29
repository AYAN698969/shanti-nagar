/**
 * Tower (Zone 1): Stage 1 building reused as-is, placed at the world
 * offset from config/world.json (tower.offset). Only adaptation: the
 * offset group + Shanti interaction wiring (mission items, lift panel,
 * flat 7B lock). The tower source in ~/workspace/tower-game/ is untouched.
 *
 * Local coords: the tower's own plan (x east, z south, y up, ground y=0).
 * World coords = local + offset. Player floor: 0 = ground, 7 = flat 7B.
 * P1 scope: lift serves Ground + Floor 7 only; other floors' doors stay
 * closed. Stairs ARE walkable (dog-leg, stairHeightAt) — the lift is the
 * recommended way up; the roof door stays locked.
 */
import * as THREE from 'three';
import { bus } from '../core/events.js';
import { createMaterials, directoryTexture } from './materials.js';
import { buildBuilding } from './plan.js';
import { buildFlatTemplates, instantiateFlat, toggleFlatLight } from './flat.js';
import { DoorSystem } from './doors.js';
import { Lift } from './lift.js';
import { buildStreet } from './street.js';
import { Vehicles } from './vehicles.js';
import { Collider2D, stairHeightAt, inStairwell } from './collider.js';

/** Compound area (world coords) where tower collision applies. */
export const COMPOUND = { x0: -420, z0: -395, x1: -330, z1: -360 };
/** Building footprint (world coords). */
export const TOWER_FOOTPRINT = { x0: -387, z0: -394.5, x1: -363, z1: -371 };

export class Tower {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts { worldCfg, building, floorplan, furniture, towerWorld, assets }
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.opts = opts;
    this.offset = opts.worldCfg.tower.offset; // { x, z }
    this.fh = opts.building.floorHeight;
    this.mats = createMaterials(opts.building);
    this.root = new THREE.Group();
    this.root.name = 'tower-root';
    this.root.position.set(this.offset.x, 0, this.offset.z);
    this.flat7bLocked = true;
    this.tinBoxTaken = false;
    this.flat7bLightOn = false;
    this._fans = [];
    this._lights = new Map(); // light id -> { light, lampMat }
  }

  toLocal(x, z) { return { x: x - this.offset.x, z: z - this.offset.z }; }
  toWorld(lx, lz) { return { x: lx + this.offset.x, z: lz + this.offset.z }; }
  inCompound(x, z) { return x >= COMPOUND.x0 && x <= COMPOUND.x1 && z >= COMPOUND.z0 && z <= COMPOUND.z1; }
  inBuilding(x, z) { return x >= TOWER_FOOTPRINT.x0 && x <= TOWER_FOOTPRINT.x1 && z >= TOWER_FOOTPRINT.z0 && z <= TOWER_FOOTPRINT.z1; }

  /** Build the building, street, lift, doors and flat 7B. */
  init() {
    const { building, floorplan: fp, furniture, towerWorld, assets } = this.opts;
    const built = buildBuilding({ building, floorplan: fp, mats: this.mats, assets });
    this.built = built;
    this.root.add(built.group);

    // Street: boundary wall, gate, nameplate, trees, lamps, road, signs.
    const street = buildStreet({ world: towerWorld, building: this.opts.building, mats: this.mats, assets });
    this.street = street;
    this.root.add(street.group);

    // Moving traffic on the road in front (car, CNG, bicycle).
    this.vehicles = new Vehicles({ world: towerWorld, assets });
    this.root.add(this.vehicles.group);

    // Doors: every floor + ground floor. Flat 7B's main door is locked
    // until the player has the flat keys (mission m_z1_welcome).
    const specs = { ...built.doorSpecsByFloor, 0: built.groundDoorSpecs };
    this.doors = new DoorSystem({ mats: this.mats }, specs);
    this.root.add(this.doors.mesh);
    // Stairs are visual-only in P1 (the stair door sits across both
    // flights, so walking them would jump the player): keep every stair
    // door closed and show a toast instead. The lift is the way up.
    for (const d of this.doors.doors) {
      if (Math.abs(d.x + 1.83) < 0.01 && Math.abs(d.z + 3.96) < 0.01 && d.axis === 'x') d.stairClosed = true;
    }
    this.flat7bDoor = this.doors.doors.find((d) => d.floor === 7 && Math.abs(d.x) < 0.01 && Math.abs(d.z) < 0.01) || null;

    // Lift: car + shaft doors + call buttons on every floor.
    this.lift = new Lift({ building, floorplan: fp, mats: this.mats, scene: this.scene });
    this.root.add(this.lift.group);

    // Flat 7B only (P1): furnished from the B template. Other flats'
    // shells exist but their doors stay closed and they are unfurnished.
    const templates = buildFlatTemplates({ furniture, assets, floorplan: fp, mats: this.mats });
    const f7b = instantiateFlat(templates.B, 7, 'B', new Map());
    built.flatGroups[7].add(f7b.group);
    this._fans = f7b.fans || [];
    this._lights.set('light_7B', { light: f7b.light, lampMat: f7b.lampMat });
    // Uncle's flat starts dark; the light switch turns it on.
    if (f7b.light) f7b.light.visible = false;
    if (f7b.lampMat) f7b.lampMat.color.setHex(0x3a3a3a);
    this.flat7bSwitchLocal = f7b.switchPos; // [x, z] local plan coords
    this.flat7bColliders = templates.B.colliders || [];

    // Lobby props: bench, plant, bin + the floor directory board.
    this._buildLobby();

    // The locked tin box on the flat 7B dining table (local 0, 4.9).
    this._buildTinBox();

    this.scene.add(this.root);
    return this;
  }

  _buildLobby() {
    const { assets } = this.opts;
    const put = (model, size, lx, lz, rotY = 0) => {
      const obj = assets.clone(model);
      if (!obj) return;
      obj.position.set(lx, 0, lz);
      obj.rotation.y = rotY;
      this.root.add(obj);
    };
    put('bench', [1.8, 0.5, 0.6], -1.5, -2.0, Math.PI / 2);
    put('potted_plant', [0.5, 0.8, 0.5], 2.35, -1.0);
    put('bin', [0.4, 0.7, 0.4], 2.35, -3.4);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 1.25),
      new THREE.MeshStandardMaterial({ map: directoryTexture(), roughness: 0.9 })
    );
    board.position.set(2.68, 1.6, -2.0);
    board.rotation.y = -Math.PI / 2;
    this.root.add(board);
  }

  _buildTinBox() {
    const g = new THREE.Group();
    g.name = 'tin-box';
    const tin = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.5, metalness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.3, metalness: 0.8 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.24), tin);
    body.position.y = 0.08;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.26), brass);
    lid.position.y = 0.185;
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.03), brass);
    lock.position.set(0, 0.12, 0.135);
    g.add(body, lid, lock);
    // On the dining table (local 0, 5.3), back where it belongs: P2
    // rearranged the living room (TV stand off the dining doorway,
    // narrower dining table, wardrobes off the bedroom doors), so the
    // table is walkable-to again — see docs/checkpoints/P2/REPORT.md.
    // The box sits on the tabletop (y 0.8).
    g.position.set(0, 0.8, 5.3);
    this.built.flatGroups[7].add(g);
    this.tinBoxMesh = g;
  }

  /** Toggle flat 7B's light. Returns the new state. */
  toggleFlat7bLight() {
    const on = toggleFlatLight(this._lights, 'light_7B');
    this.flat7bLightOn = on;
    return on;
  }

  /** Try to open flat 7B's main door. Returns 'locked' | 'opened' | 'closed' | 'none'. */
  toggleFlat7bDoor() {
    if (!this.flat7bDoor) return 'none';
    if (this.flat7bLocked && this.flat7bDoor.target < 0.5) return 'locked';
    this.doors.toggle(this.flat7bDoor);
    return this.flat7bDoor.target > 0.5 ? 'opened' : 'closed';
  }

  /** Is the player inside the lift car footprint? (world coords) */
  playerInLift(x, z) {
    const l = this.toLocal(x, z);
    return this.lift.containsPoint(l.x, l.z);
  }

  /** World position just outside the lift shaft door on `floor`. */
  liftExitWorld(floor) {
    return this.toWorld(this.lift.cx, this.lift.doorZ + 0.7);
  }

  /** Height of the floor under the player (stairs included). */
  groundYAt(x, z, floor) {
    const l = this.toLocal(x, z);
    if (inStairwell(l.x, l.z, this.opts.floorplan.stair)) {
      return floor * this.fh + stairHeightAt(l.x, l.z, this.opts.floorplan.stair);
    }
    return floor * this.fh;
  }

  /** True when the player is in the stairwell (local coords). */
  inStairwell(x, z) {
    const l = this.toLocal(x, z);
    return inStairwell(l.x, l.z, this.opts.floorplan.stair);
  }

  /**
   * Move the player inside the tower compound (world coords).
   * Static walls from the floor shell / ground core / street, plus
   * dynamic boxes (closed doors, lift shaft door, flat 7B furniture).
   * @returns {{x:number,z:number}}
   */
  move(x, z, dx, dz, r, floor) {
    const l = this.toLocal(x, z);
    const staticCol = floor === 0 ? this.built.groundCollider : this.built.shell.collider;
    const moved = staticCol.move(l.x, l.z, dx, dz, r);
    let nx = moved.x; let nz = moved.z;
    // Street compound colliders (ground level only): push out of any
    // street box the static move landed in (least penetration, so the
    // player slides along walls instead of sticking to them).
    if (floor === 0 && this.street?.collider?.boxes.length) {
      const sm = this.street.collider.move(nx, nz, 0, 0, r);
      nx = sm.x; nz = sm.z;
    }
    // Dynamic boxes: closed doors + lift shaft door + flat 7B furniture.
    // Same push-out (P2): the old hits() + axis-fallback trapped the
    // player exactly on a box's expanded face — hits() is
    // boundary-inclusive, so both fallbacks re-tested the same stuck
    // point. Pressed against the flat 7B coffee table the player could
    // not slide sideways around it at all.
    const dyn = new Collider2D();
    for (const b of this.doors.getClosedBoxes(floor)) dyn.addBox(b.x0, b.z0, b.x1, b.z1);
    if (this.lift.currentFloor !== floor || this.lift.doorT < 0.5) {
      dyn.addBox(this.lift.doorX - 0.45, this.lift.doorZ - 0.08, this.lift.doorX + 0.45, this.lift.doorZ + 0.08);
    }
    if (floor === 7) {
      for (const [x0, z0, x1, z1] of this.flat7bColliders) dyn.addBox(x0, z0, x1, z1);
    }
    if (dyn.boxes.length) {
      const dm = dyn.move(nx, nz, 0, 0, r);
      nx = dm.x; nz = dm.z;
    }
    return this.toWorld(nx, nz);
  }

  /** Interactables in the tower (world coords). main.js filters by range. */
  interactables() {
    const out = [];
    const W = (lx, lz) => this.toWorld(lx, lz);
    // Lift call buttons (ground + floor 7; P1 serves G and 7 only).
    for (const f of [0, 7]) {
      const p = W(this.lift.doorX + 0.85, this.lift.doorZ + 0.1);
      out.push({ id: `lift_call_${f}`, kind: 'lift-call', floor: f, x: p.x, z: p.z, prompt: 'liftCall' });
    }
    // Flat 7B main door — only when it is closed. Once open, the
    // prompt must not follow the player around inside the flat (P1
    // known issue 5: "Open the door" showed inside flat 7B).
    if (this.flat7bDoor && this.flat7bDoor.target < 0.5) {
      const p = W(this.flat7bDoor.x, this.flat7bDoor.z);
      out.push({ id: 'flat7b_door', kind: 'flat7b-door', floor: 7, x: p.x, z: p.z, prompt: 'openDoor' });
    }
    // Tin box (flat 7B, on the dining table — see _buildTinBox) — until taken.
    if (!this.tinBoxTaken) {
      const p = W(0, 5.3);
      out.push({ id: 'tin_box', kind: 'item', item: 'item_tin_box', floor: 7, x: p.x, z: p.z, prompt: 'pickUp', promptVars: { item: 'item_tin_box' } });
    }
    // Light switch (flat 7B living room wall).
    if (this.flat7bSwitchLocal) {
      const p = W(this.flat7bSwitchLocal[0], this.flat7bSwitchLocal[1]);
      out.push({ id: 'flat7b_light', kind: 'light-switch', floor: 7, x: p.x, z: p.z, prompt: 'switchLight' });
    }
    // Stair door (ground lobby + floor 7): closed in P1, toast instead.
    for (const f of [0, 7]) {
      const p = W(-1.83, -3.96);
      out.push({ id: `stairs_closed_${f}`, kind: 'stairs-closed', floor: f, x: p.x, z: p.z, prompt: 'stairsClosed' });
    }
    // Bed (flat 7B bedroom 1) — sleep until the next time block.
    // The prompt names no fixed block: sleep now cycles all four
    // blocks (morning -> afternoon -> evening -> night).
    const bed = W(3.2, 1.8);
    out.push({ id: 'flat7b_bed', kind: 'bed', floor: 7, x: bed.x, z: bed.z, prompt: 'sleepNext' });
    // Stair door (ground lobby): stairs are walkable in P1 — no interactable.
    return out;
  }

  /** Per-frame update. @param {{x:number,z:number}} playerWorldPos @param {number} floor */
  update(dt, playerWorldPos, floor) {
    const l = this.toLocal(playerWorldPos.x, playerWorldPos.z);
    this.doors.update(dt, l, floor);
    this.lift.update(dt);
    this.vehicles.update(dt, l);
    for (const fan of this._fans) fan.rotation.y += dt * 2;
    // P7 interior LOD (measured by tools/p7-profile.mjs): flat 7B
    // furniture is 108 meshes, the lift group 39, the door panels 1
    // instanced mesh — all interior, invisible from outside the tower,
    // yet they rendered in every long view (the 474-call Old Town
    // north view spent 256 calls on the tower). Hide them when the
    // player is far from the tower; show them near the compound or on
    // an upper floor. The tin box lives in flatGroups[7] and hides
    // with it — it is only interactable within 2.5 m anyway.
    const dx = playerWorldPos.x - this.offset.x;
    const dz = playerWorldPos.z - this.offset.z;
    const nearTower = floor > 0 || this.inCompound(playerWorldPos.x, playerWorldPos.z) || (dx * dx + dz * dz) < 80 * 80;
    const f7 = this.built.flatGroups[7];
    if (f7) f7.visible = nearTower;
    if (this.lift.group) this.lift.group.visible = nearTower;
    if (this.doors.mesh) this.doors.mesh.visible = nearTower;
  }

  dispose() {
    this.root.removeFromParent();
    bus.emit('tower:disposed');
  }
}
