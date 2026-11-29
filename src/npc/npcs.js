/**
 * NPC runtime: named NPCs + crowd walkers (BRIEF section 5.1, GDD §5).
 * Loads each NPC's rigged model fresh (SkeletonUtils.clone breaks these
 * models), applies look overrides when the model's materials are named,
 * and walks waypoints from config/npcs/*.json placements.
 * Animation LOD: only NPCs within 30 m animate, at most 14 at once (P1
 * has 8 named + 2 crowd walkers, so all animate). NPCs with no model in
 * the pack get a procedural capsule fallback so they still exist and talk.
 */
import * as THREE from 'three';
import { findClip, normalizeModel } from '../core/assets.js';

const ANIM_DIST = 30;
const MAX_ANIMATED = 14;
/** Beyond this distance an NPC renders as a 2-mesh capsule impostor
 * (P7: the man GLB is 6 meshes, the woman 9 — measured 7.1 avg; in a
 * long view nearly all 27 NPCs are far, costing 65–84 draw calls). */
const IMPOSTOR_DIST = 100;
/** Shared impostor geometry/materials: one body + one head mesh per NPC. */
const IMPOSTOR_BODY_GEO = new THREE.CapsuleGeometry(0.22, 0.8, 4, 8);
const IMPOSTOR_HEAD_GEO = new THREE.SphereGeometry(0.16, 12, 10);
const IMPOSTOR_CLOTH = new THREE.MeshStandardMaterial({ color: 0x4a6a8a, roughness: 0.9 });
const IMPOSTOR_SKIN = new THREE.MeshStandardMaterial({ color: 0xc9a07a, roughness: 0.8 });

/** A cheap 2-mesh stand-in for a far-away NPC (same shape as the fallback). */
function makeImpostor() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(IMPOSTOR_BODY_GEO, IMPOSTOR_CLOTH);
  body.position.y = 0.95;
  const head = new THREE.Mesh(IMPOSTOR_HEAD_GEO, IMPOSTOR_SKIN);
  head.position.y = 1.62;
  g.add(body, head);
  g.visible = false;
  return g;
}
const WALK_SPEED = 1.2;
/** Escort walk speed (m_z3_boat_escort): a slow, safe walk with Grandma. */
const ESCORT_SPEED = 2.0;
/** The escort only walks while the player stays within this distance. */
const ESCORT_NEAR_M = 8;

/** Map a look.base name to a pack model name. */
function modelFor(look) {
  const base = (look?.base || '').toLowerCase();
  if (base.startsWith('woman') || base.startsWith('girl')) return 'woman';
  if (base.startsWith('man') || base.startsWith('boy')) return 'man';
  return base || 'man';
}

/** Apply skin/shirt/hair colour overrides when materials are named. */
function applyLook(scene, look) {
  if (!look) return;
  const wanted = { skin: look.skin, shirt: look.shirt, hair: look.hair };
  scene.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.isMeshStandardMaterial) return;
    const name = (o.material.name || '').toLowerCase();
    for (const [part, value] of Object.entries(wanted)) {
      if (value === undefined || value === null) continue;
      if (!name.includes(part)) continue;
      const hex = typeof value === 'number' ? value : colourFor(value);
      if (hex !== null) o.material = o.material.clone(), o.material.color.setHex(hex);
    }
  });
}

function colourFor(name) {
  const map = {
    blue: 0x3a6ea5, green: 0x4a7a4a, red: 0xa53a3a, white: 0xf2f2f2,
    black: 0x222222, brown: 0x6b4a2f, grey: 0x777777, yellow: 0xd8b53a,
    short_black: 0x1a1a1a, short_brown: 0x4a2f1a, grey_hair: 0x9a9a9a,
  };
  if (typeof name === 'string' && name.startsWith('#')) return parseInt(name.slice(1), 16);
  return map[String(name).toLowerCase()] ?? null;
}

function proceduralPerson() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xc9a07a, roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x4a6a8a, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.8, 4, 8), cloth);
  body.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skin);
  head.position.y = 1.62;
  g.add(body, head);
  return g;
}

export class Npcs {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts { assets, locations: Map<id,{x,z}>, tower }
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.assets = opts.assets;
    this.locations = opts.locations; // Map loc id -> { x, z }
    this.tower = opts.tower;
    this.list = []; // { def, group, mixer, clips, pos, yaw, state, wpIndex, wpList, floor }
    this.byId = new Map();
  }

  /** Load NPC definitions (array of parsed JSON) and spawn them. */
  async load(defs) {
    for (const def of defs) {
      const modelName = modelFor(def.look);
      let entry = null;
      if (this.assets.has(modelName)) entry = await this.assets.loadFresh(modelName);
      let group; let clips = []; let mixer = null;
      if (entry) {
        group = entry.scene;
        clips = entry.clips;
        applyLook(group, def.look);
      } else {
        console.warn(`[npc] no model "${modelName}" for ${def.id} — procedural fallback`);
        group = proceduralPerson();
      }
      // The 'man' GLB is natively ~4.8 m tall (the 'woman' is 1.8 m) —
      // normalize every NPC to 1.8 m so men stop towering through roofs.
      group = normalizeModel(group, [0.8, 1.8, 0.8]);
      group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
      const npc = {
        def, group, clips, mixer: null,
        pos: new THREE.Vector3(), yaw: 0, state: 'idle',
        wpIndex: 0, wpList: [], floor: 0, met: false,
        _idleAction: null, _walkAction: null, _talkAction: null,
      };
      if (clips.length) {
        mixer = new THREE.AnimationMixer(group);
        npc.mixer = mixer;
        const idle = findClip(clips, 'idle');
        const walk = findClip(clips, 'walk');
        const talk = findClip(clips, 'talk', 'gesture', 'wave');
        if (idle) npc._idleAction = mixer.clipAction(idle);
        if (walk) npc._walkAction = mixer.clipAction(walk);
        if (talk) npc._talkAction = mixer.clipAction(talk);
        if (npc._idleAction) npc._idleAction.play();
      }
      this.scene.add(group);
      // P7 distance impostor: a 2-mesh capsule shown instead of the
      // 6–9-mesh skinned model when the NPC is far from the player.
      npc.impostor = makeImpostor();
      this.scene.add(npc.impostor);
      this.list.push(npc);
      this.byId.set(def.id, npc);
    }
  }

  /** Place every NPC at its current time-block placement. */
  applyBlock(block) {
    for (const npc of this.list) {
      const p = npc.def.placements?.[block] || npc.def.placements?.morning;
      if (!p) continue;
      const loc = this.locations.get(p.location);
      if (!loc) { console.warn(`[npc] ${npc.def.id}: unknown location ${p.location}`); continue; }
      npc.floor = p.floor ?? 0;
      npc.pos.set(loc.x, npc.floor * 3.05, loc.z);
      npc.group.position.copy(npc.pos);
      npc.wpList = (p.waypoints || []).map((id) => this.locations.get(id)).filter(Boolean);
      npc.wpIndex = 0;
      npc.state = npc.wpList.length > 1 ? 'walk' : 'idle';
    }
  }

  /** NPC the player can talk to (within 2.5 m, same floor). */
  interactables() {
    return this.list.map((npc) => ({
      id: npc.def.id, kind: 'npc', x: npc.pos.x, z: npc.pos.z, floor: npc.floor,
      name: npc.def.name, prompt: 'talkTo', promptVars: { name: npc.def.name.en },
    }));
  }

  get(id) { return this.byId.get(id) || null; }

  /** Start an escort: the NPC walks to dest (see update()). */
  startEscort(npcId, dest) {
    const npc = this.byId.get(npcId);
    if (!npc) return;
    npc.escortDest = { x: dest.x, z: dest.z };
    npc.state = 'walk';
  }

  /** True while the NPC is mid-escort (used to re-start after load). */
  isEscorting(npcId) {
    return !!this.byId.get(npcId)?.escortDest;
  }

  /** True once the escorted NPC reached the destination. */
  escortArrived(npcId, dest, radius) {
    const npc = this.byId.get(npcId);
    if (!npc || npc.escortDest) return false;
    return Math.hypot(npc.pos.x - dest.x, npc.pos.z - dest.z) <= radius;
  }

  /** Face the player and play the talk gesture while dialogue is open. */
  facePlayer(id, playerPos) {
    const npc = this.byId.get(id);
    if (!npc) return;
    const dx = playerPos.x - npc.pos.x;
    const dz = playerPos.z - npc.pos.z;
    npc.yaw = Math.atan2(dx, dz);
    npc.group.rotation.y = npc.yaw;
    // Dialogue only opens within talk range, so the full model must
    // show even if the impostor LOD was active a frame ago.
    npc.group.visible = true;
    if (npc.impostor) npc.impostor.visible = false;
    if (npc._talkAction) { npc._talkAction.reset().play(); }
  }

  /** Return to idle after dialogue closes. */
  endTalk(id) {
    const npc = this.byId.get(id);
    if (!npc) return;
    if (npc._talkAction) npc._talkAction.stop();
    if (npc._idleAction) npc._idleAction.reset().play();
  }

  /** @param {number} dt @param {{x:number,z:number}} playerPos */
  update(dt, playerPos) {
    let animated = 0;
    for (const npc of this.list) {
      const dist = Math.hypot(npc.pos.x - playerPos.x, npc.pos.z - playerPos.z);
      const near = dist < ANIM_DIST && animated < MAX_ANIMATED;
      // P7 distance LOD: beyond 100 m the skinned model hides and the
      // 2-mesh impostor shows instead (saves ~5 calls per far NPC in
      // long views). The impostor tracks the NPC's walk/escort position.
      if (npc.impostor) {
        const far = dist > IMPOSTOR_DIST;
        npc.group.visible = !far;
        npc.impostor.visible = far;
        if (far) {
          npc.impostor.position.copy(npc.pos);
          npc.impostor.rotation.y = npc.yaw;
        }
      }
      // Escort: walk toward the destination, but only while the player
      // stays close — the escorted NPC waits when the player runs off.
      let escortMoving = false;
      if (npc.escortDest) {
        const dx = npc.escortDest.x - npc.pos.x;
        const dz = npc.escortDest.z - npc.pos.z;
        const dDest = Math.hypot(dx, dz);
        if (dDest < 0.5) {
          npc.escortDest = null;
          npc.state = 'idle';
        } else if (dist < ESCORT_NEAR_M) {
          const step = Math.min(dDest, ESCORT_SPEED * dt);
          npc.pos.x += (dx / dDest) * step;
          npc.pos.z += (dz / dDest) * step;
          npc.yaw = Math.atan2(dx, dz);
          npc.group.position.copy(npc.pos);
          npc.group.rotation.y = npc.yaw;
          escortMoving = true;
        }
      }
      if (npc.state === 'walk' && npc.wpList.length > 1) {
        const target = npc.wpList[npc.wpIndex];
        const dx = target.x - npc.pos.x;
        const dz = target.z - npc.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.3) {
          npc.wpIndex = (npc.wpIndex + 1) % npc.wpList.length;
        } else {
          const step = Math.min(d, WALK_SPEED * dt);
          npc.pos.x += (dx / d) * step;
          npc.pos.z += (dz / d) * step;
          npc.yaw = Math.atan2(dx, dz);
          npc.group.position.copy(npc.pos);
          npc.group.rotation.y = npc.yaw;
        }
      }
      if (npc.mixer && near) {
        animated++;
        const walking = (npc.state === 'walk' && npc.wpList.length > 1) || escortMoving;
        if (walking && npc._walkAction && !npc._walkAction.isRunning()) {
          npc._idleAction?.stop();
          npc._walkAction.reset().play();
        } else if (!walking && npc._idleAction && !npc._idleAction.isRunning()) {
          npc._walkAction?.stop();
          npc._idleAction.reset().play();
        }
        npc.mixer.update(dt);
      }
    }
  }

  dispose() {
    for (const npc of this.list) {
      npc.group.removeFromParent();
      npc.impostor?.removeFromParent();
    }
    this.list.length = 0;
    this.byId.clear();
  }
}
