/**
 * Interact handler (P1): gathers every interactable near the player
 * (tower, grocery, tea stall, NPCs), shows the prompt, and dispatches
 * the action. Talk flow: a mission's talk step opens its dialogue first;
 * the step completes when the dialogue closes. Deliver steps complete
 * immediately on talk (no dialogue). Choice steps auto-open their
 * dialogue when they become current (main.js watches mission:step).
 */
import { bus } from '../core/events.js';

const INTERACT_RANGE = 1.8;
const NPC_RANGE = 2.5;

export class InteractHandler {
  /**
   * @param {object} opts { engine, npcs, tower, grocery, bazaar, ghat, park, station, i18n, dialogue, hud, showLiftPanel, sleep }
   */
  constructor(opts) {
    this.engine = opts.engine;
    this.npcs = opts.npcs;
    this.tower = opts.tower;
    this.grocery = opts.grocery;
    this.bazaar = opts.bazaar || null;
    this.ghat = opts.ghat || null;
    this.park = opts.park || null;
    this.station = opts.station || null;
    this.oldtown = opts.oldtown || null;
    this.i18n = opts.i18n;
    this.dialogue = opts.dialogue;
    this.hud = opts.hud;
    this.showLiftPanel = opts.showLiftPanel;
    this.sleep = opts.sleep;
    this._pendingTalk = null;
    bus.on('dialogue:closed', () => {
      if (this._pendingTalk) {
        this.engine.onTalk(this._pendingTalk, { dialogueShown: true });
        this._pendingTalk = null;
      }
    });
  }

  /** All interactables in range of the player, nearest first. */
  gather(player) {
    const out = [];
    const add = (it) => {
      const d = Math.hypot(it.x - player.x, it.z - player.z);
      const range = it.kind === 'npc' ? NPC_RANGE : INTERACT_RANGE;
      if (d > range) return;
      if (it.floor !== undefined && it.floor !== player.floor) return;
      // Must be roughly in front of the player.
      const dx = it.x - player.x;
      const dz = it.z - player.z;
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      if (d > 0.2 && (dx * fx + dz * fz) / d < -0.2) return;
      out.push({ ...it, dist: d });
    };
    for (const it of this.tower.interactables()) add(it);
    for (const it of this.npcs.interactables()) add(it);
    if (this.bazaar) for (const it of this.bazaar.interactables()) add(it);
    if (this.ghat) for (const it of this.ghat.interactables()) add(it);
    if (this.park) for (const it of this.park.interactables()) add(it);
    if (this.station) for (const it of this.station.interactables()) add(it);
    if (this.oldtown) for (const it of this.oldtown.interactables()) add(it);
    // Tea stall counter (use step of m_z1_tea_run, or a friendly toast).
    add({ id: 'tea_stall_use', kind: 'use', target: 'loc_tea_stall', x: -366, z: -368, floor: 0, prompt: 'useItem', promptVars: { item: 'item_tea_cup' } });
    // Lift panel: inside the car. Doors open -> choose a floor; doors
    // closed -> call the lift to reopen them (never a soft-lock).
    if (this.tower.playerInLift(player.x, player.z)) {
      add({ id: 'lift_panel', kind: 'lift-panel', x: player.x, z: player.z, floor: player.floor, prompt: 'liftChoose' });
    }
    // P8: a pending choice step whose dialogue was closed early (✕)
    // can be re-opened by pressing Interact with nothing else nearby
    // — e.g. the tin-box letter, which has no NPC to talk to. Only
    // when nothing else is in range, so it never shadows a real target.
    if (out.length === 0 && !this.dialogue?.open) {
      const active = this.engine.activeMission();
      const step = active?.def.steps[active.step];
      if (step?.type === 'choice' && typeof step.target === 'string' && step.target.startsWith('dlg_')) {
        out.push({ id: 'pending_choice', kind: 'choice-dialogue', target: step.target, x: player.x, z: player.z, floor: player.floor, prompt: 'stepText' });
      }
    }
    out.sort((a, b) => a.dist - b.dist);
    return out;
  }

  /** Prompt text for an interactable (translated). */
  promptFor(it) {
    if (!it) return '';
    if (it.prompt === 'stepText') {
      // The pending choice step's own objective text (P8 re-open).
      const m = this.engine.activeMission();
      const step = m?.def.steps[m.step];
      return step?.text?.[this.i18n.lang] ?? step?.text?.en ?? '';
    }
    if (it.kind === 'npc') return this.i18n.t('talkTo', { name: it.name?.[this.i18n.lang] ?? it.name?.en ?? '' });
    if (it.promptVars) {
      const vars = {};
      for (const [k, v] of Object.entries(it.promptVars)) {
        vars[k] = v.startsWith('item_') || v.startsWith('time') ? this.i18n.t(v) : v;
      }
      return this.i18n.t(it.prompt, vars);
    }
    return this.i18n.t(it.prompt);
  }

  /** Act on the nearest interactable (or show the nothing-here prompt). */
  act(player) {
    const list = this.gather(player);
    if (!list.length) {
      this.hud.setPrompt('');
      return null;
    }
    const it = list[0];
    switch (it.kind) {
      case 'npc': this.talkTo(it.id); break;
      case 'lift-call': this.tower.lift.call(player.floor); break;
      case 'lift-panel':
        if (this.tower.lift.state === 'open') this.showLiftPanel();
        else this.tower.lift.call(player.floor);
        break;
      case 'flat7b-door': this._flat7bDoor(); break;
      case 'item': this._collect(it); break;
      case 'choice-dialogue': bus.emit('dialogue:start', { id: it.target }); break;
      case 'light-switch': this.tower.toggleFlat7bLight(); break;
      case 'bed': this.sleep(); break;
      case 'use': this._use(it); break;
      case 'stairs-closed': this.hud.setPrompt(this.i18n.t('stairsClosed')); break;
      default: break;
    }
    return it;
  }

  _flat7bDoor() {
    const result = this.tower.toggleFlat7bDoor();
    if (result === 'locked') {
      this.hud.setPrompt(this.i18n.t('needKeys'));
      setTimeout(() => this.hud.setPrompt(''), 2000);
      return;
    }
    if (result === 'opened') {
      // Unlocking with the keys completes m_z1_tin_box step s2 (use keys).
      this.engine.onUse('item_flat_keys', 'item_flat_keys');
    }
  }

  _collect(it) {
    if (it.item === 'item_tin_box') {
      this.tower.tinBoxTaken = true;
      if (this.tower.tinBoxMesh) this.tower.tinBoxMesh.visible = false;
    }
    if (this.bazaar) this.bazaar.onCollected(it.item);
    if (this.ghat) this.ghat.onCollected(it.item);
    if (this.park) this.park.onCollected(it.item);
    if (this.station) this.station.onCollected(it.item);
    if (this.oldtown) this.oldtown.onCollected(it.item);
    this.engine.onCollect(it.item);
    bus.emit('audio:click');
  }

  _use(it) {
    const active = this.engine.activeMission();
    const step = active?.def.steps[active.step];
    if (step?.type === 'use' && step.target === it.target) {
      // A use step that needs an item (e.g. the generator part) only
      // works while the player carries it — otherwise say so.
      if (step.item && !this.engine.hasItem(step.item)) {
        this.hud.setPrompt(this.i18n.t('needItem', { item: this.i18n.t(step.item) }));
        setTimeout(() => this.hud.setPrompt(''), 2000);
        return;
      }
      this.engine.onUse(it.item ?? null, it.target);
      // The park reacts to a use (the bamboo pole drops Arif's kite).
      if (this.park) this.park.onUse(it.target);
      // The Old Town reacts to a use (the trunk reveals the last clue;
      // the pole drops Sakib's kite off the roof).
      if (this.oldtown) this.oldtown.onUse(it.target);
    } else {
      this.hud.setPrompt(this.i18n.t('teaBrewing'));
      setTimeout(() => this.hud.setPrompt(''), 1500);
    }
  }

  /** Talk to an NPC: mission giver / talk step / deliver / smalltalk. */
  talkTo(npcId) {
    const npc = this.npcs.get(npcId);
    if (!npc) return;
    const active = this.engine.activeMission();
    const step = active?.def.steps[active.step];
    // Deliver step: hand the item over immediately, no dialogue.
    if (step?.type === 'deliver' && step.target === npcId && this.engine.hasItem(step.item || '')) {
      this.engine.onDeliver(npcId, step.item);
      this.hud.setPrompt(this.i18n.t('missionComplete'));
      setTimeout(() => this.hud.setPrompt(''), 1500);
      return;
    }
    // A mission this NPC gives becomes active on first talk — but
    // ONLY when no mission is already active (P3 fix). The engine
    // tracks a single active mission: starting a second one mid-
    // mission used to strand the first (it stayed 'active' but was no
    // longer the _activeId, so its steps could never complete).
    // With an active mission, talking to another giver just opens
    // their default dialogue (smalltalk / stand).
    const active0 = this.engine.activeMission();
    if (!active0) {
      for (const m of this.engine.missions.values()) {
        if (m.state === 'available' && m.def.giver === npcId) {
          this.engine.startMission(m.def.id);
          break;
        }
      }
    }
    const now = this.engine.activeMission();
    const nowStep = now?.def.steps[now.step];
    // Minigame step: talking to its NPC reopens the panel (retry after
    // a lost round) — routed by the step's game id (fishing vs cricket
    // vs bargain).
    if (nowStep?.type === 'minigame' && nowStep.target === npcId) {
      if (String(nowStep.game || '').startsWith('fishing')) bus.emit('fishing:open');
      else if (String(nowStep.game || '').startsWith('cricket')) bus.emit('cricket:open', { game: nowStep.game });
      else bus.emit('bargain:open', { game: nowStep.game });
      return;
    }
    // Choice step (P8): talking to the giver while a choice step is
    // current re-opens its dialogue — the retry path after a wrong pick
    // (the step auto-opens its dialogue only once, when it becomes
    // current). The dialogue's own choice click completes the step.
    if (nowStep?.type === 'choice' && typeof nowStep.target === 'string' && nowStep.target.startsWith('dlg_')
      && now?.def.giver === npcId) {
      this.npcs.facePlayer(npcId, { x: this._playerX, z: this._playerZ });
      bus.emit('dialogue:start', { id: nowStep.target });
      return;
    }
    let dialogueId = null;
    if (nowStep?.type === 'talk' && nowStep.target === npcId) {
      // The step's own dialogue (from onComplete) opens first.
      const sd = (nowStep.onComplete || []).find((e) => e.startDialogue);
      dialogueId = sd?.startDialogue || npc.def.dialogues?.[0] || null;
    } else {
      dialogueId = npc.def.dialogues?.[0] || null;
    }
    if (!dialogueId) {
      this.hud.setPrompt(this.i18n.t('talk'));
      return;
    }
    this._pendingTalk = npcId;
    this.npcs.facePlayer(npcId, { x: this._playerX, z: this._playerZ });
    bus.emit('dialogue:start', { id: dialogueId });
  }

  set playerPos(p) { this._playerX = p.x; this._playerZ = p.z; }
}
