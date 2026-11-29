/**
 * Mission + dialogue engine (BRIEF section 4, DATA_SCHEMAS.md).
 * Data-driven: missions and dialogues are JSON; this engine only reads
 * them, tracks state, checks step completion and applies effects.
 * Never hard-fails: a failed timer/minigame retries from the last step.
 * A hint (the step text) shows in the journal after 2 minutes on a step.
 */
import { bus } from '../core/events.js';

const HINT_AFTER_S = 120;

export class MissionEngine {
  /**
   * @param {object} opts { locations: Map<id,{x,z}>, i18n }
   */
  constructor(opts) {
    this.locations = opts.locations;
    this.i18n = opts.i18n;
    this.missions = new Map(); // id -> { def, state, step, stepStartedAt, startedAt }
    this.dialogues = new Map(); // id -> def
    this.flags = new Set();
    this.items = new Map(); // item id -> count
    this.money = 0;
    this.markerLoc = null;
    this.notes = [];
    this.relaxed = false;
    this.timeBlock = 'morning';
    this._activeId = null;
  }

  load(missionDefs, dialogueDefs) {
    for (const def of missionDefs) {
      this.missions.set(def.id, { def, state: 'locked', step: 0, startedAt: 0, stepStartedAt: 0 });
    }
    for (const def of dialogueDefs) this.dialogues.set(def.id, def);
    this.refreshAvailability();
  }

  /** Missions whose requirements are met become available. Done
   * activity missions (tea run, stall help) become available again —
   * they are repeatable, so the player can do them as often as they like. */
  refreshAvailability() {
    for (const m of this.missions.values()) {
      if (m.state !== 'locked' && !(m.state === 'done' && m.def.kind === 'activity')) continue;
      const req = m.def.requires || {};
      const missionsOk = (req.missions || []).every((id) => this.missions.get(id)?.state === 'done');
      const flagsOk = (req.flags || []).every((f) => this.flags.has(f));
      const blocks = req.timeBlocks || [];
      const timeOk = blocks.length === 0 || blocks.includes(this.timeBlock || 'morning');
      if (missionsOk && flagsOk && timeOk) m.state = 'available';
    }
  }

  /** Start a mission (giver dialogue usually calls this). A done
   * activity mission can start again from step 0. */
  startMission(id) {
    const m = this.missions.get(id);
    if (!m || m.state === 'active') return false;
    if (m.state === 'done' && m.def.kind !== 'activity') return false;
    m.state = 'active';
    m.step = 0;
    m.startedAt = performance.now();
    m.stepStartedAt = performance.now();
    this._activeId = id;
    this.refreshAvailability();
    bus.emit('mission:started', { id });
    bus.emit('mission:objective');
    return true;
  }

  activeMission() { return this._activeId ? this.missions.get(this._activeId) : null; }

  /** Current objective for the HUD + minimap marker. */
  currentObjective() {
    const m = this.activeMission();
    if (!m) return null;
    const step = m.def.steps[m.step];
    if (!step) return null;
    return {
      missionId: m.def.id, stepId: step.id, step, text: step.text,
      targetLoc: step.target || null,
      hint: performance.now() - m.stepStartedAt > HINT_AFTER_S * 1000,
    };
  }

  /** Apply one effect object (see DATA_SCHEMAS.md). */
  applyEffects(effects) {
    for (const e of effects || []) {
      if (e.setFlag) this.flags.add(e.setFlag);
      if (e.giveItem) this.items.set(e.giveItem, (this.items.get(e.giveItem) || 0) + 1);
      if (e.takeItem) {
        const n = (this.items.get(e.takeItem) || 0) - 1;
        if (n <= 0) this.items.delete(e.takeItem); else this.items.set(e.takeItem, n);
      }
      if (e.addMoney) this.money += e.addMoney;
      if (e.startDialogue) bus.emit('dialogue:start', { id: e.startDialogue });
      if (e.playCutscene) bus.emit('ui:toast', { key: 'cutscene' });
      if (e.spawnNpc) bus.emit('npc:spawn', { id: e.spawnNpc });
      if (e.moveNpc) bus.emit('npc:move', { id: e.moveNpc.npc, location: e.moveNpc.location });
      if (e.setTimeBlock) bus.emit('sky:setBlock', { block: e.setTimeBlock });
      if (e.unlockStand || e.unlockZone) this.flags.add(e.unlockStand || e.unlockZone);
      if (e.setMarker) this.markerLoc = e.setMarker;
      if (e.journalNote) this.notes.push(e.journalNote);
      // Rickshaw fast travel (P2): a dialogue choice can send the
      // player riding as a passenger — Session handles the ride.
      if (e.fastTravel) bus.emit('fasttravel:go', { to: e.fastTravel, kind: 'rickshaw' });
      // Ferry fast travel (P3): same ride, different boat + captions.
      if (e.ferryTravel) bus.emit('fasttravel:go', { to: e.ferryTravel, kind: 'ferry' });
    }
    this.refreshAvailability();
  }

  _completeStep(m, opts = {}) {
    const step = m.def.steps[m.step];
    // When the step was completed by finishing a dialogue, the dialogue
    // was already shown — do not start it again from onComplete.
    const effects = opts.skipDialogue
      ? (step.onComplete || []).filter((e) => !e.startDialogue)
      : (step.onComplete || []);
    this.applyEffects(effects);
    m.step++;
    m.stepStartedAt = performance.now();
    if (m.step >= m.def.steps.length) {
      m.state = 'done';
      this.applyEffects((m.def.rewards ? [
        ...(m.def.rewards.items || []).map((it) => ({ giveItem: it })),
        ...(m.def.rewards.flags || []).map((f) => ({ setFlag: f })),
        ...(m.def.rewards.money ? [{ addMoney: m.def.rewards.money }] : []),
      ] : []));
      bus.emit('mission:done', { id: m.def.id });
      bus.emit('ui:toast', { key: 'missionComplete' });
      this._activeId = null;
      // Auto-start the next available main mission? No — the giver starts it.
      this.refreshAvailability();
    } else {
      bus.emit('mission:step', { id: m.def.id, step: m.step });
    }
    bus.emit('mission:objective');
  }

  /** Per-frame step checks for goto / wait / timer steps. */
  update(dt, ctx) {
    const m = this.activeMission();
    if (!m) return;
    const step = m.def.steps[m.step];
    if (!step) return;
    if (step.type === 'goto') {
      const loc = this.locations.get(step.target);
      if (!loc) return;
      const d = Math.hypot(ctx.player.x - loc.x, ctx.player.z - loc.z);
      const floorOk = step.floor === undefined || ctx.player.floor === step.floor;
      if (d <= (step.radius ?? 4) && floorOk) { this._completeStep(m); return; }
      // Timed walk-race legs (m_z2_rickshaw_race): the leg expires if
      // the player is too slow — retry the same leg from where they
      // stand. Relaxed mode disables the deadline (BRIEF section 4).
      if (step.deadlineSeconds && !this.relaxed
        && performance.now() - m.stepStartedAt >= step.deadlineSeconds * 1000) {
        m.stepStartedAt = performance.now();
        bus.emit('ui:toast', { key: 'missionFailedRetry' });
      }
    } else if (step.type === 'wait') {
      if (performance.now() - m.stepStartedAt >= (step.seconds ?? 3) * 1000) this._completeStep(m);
    } else if (step.type === 'escort') {
      // Escort (m_z3_boat_escort): the NPC walks to the destination
      // only while the player stays close (Npcs owns the walking).
      // isEscorting() re-starts after a save/load, so a reload mid-
      // escort never strands the NPC.
      // ORDER MATTERS (P3 bugfix): check arrival FIRST. Npcs clears
      // escortDest the moment the NPC gets within 0.5 m of the
      // destination, and missions.update runs after npcs.update in the
      // same frame — the old order re-started the escort on the very
      // next line (isEscorting() false again), so escortArrived() never
      // saw it cleared and the NPC froze at the ferry forever.
      const npcs = ctx.npcs;
      if (!npcs) return;
      const dest = this.locations.get(step.destination);
      if (!dest) return;
      if (npcs.escortArrived(step.target, dest, step.radius ?? 5)) this._completeStep(m);
      else if (!npcs.isEscorting(step.target)) npcs.startEscort(step.target, dest);
    } else if (step.type === 'timer') {
      const limit = this.relaxed ? (step.seconds ?? 60) * 2 : (step.seconds ?? 60);
      if (performance.now() - m.stepStartedAt >= limit * 1000) this._completeStep(m);
    }
  }

  /** Photo-mode check (m_z2_photo_stalls): the current photograph
   * step completes when the player photographs its target — within
   * 15 m and inside a 40° cone in front of the camera. */
  checkPhoto(player) {
    const m = this.activeMission();
    if (!m) return false;
    const step = m.def.steps[m.step];
    if (step?.type !== 'photograph') return false;
    const loc = this.locations.get(step.target);
    if (!loc) return false;
    const dx = loc.x - player.x;
    const dz = loc.z - player.z;
    const d = Math.hypot(dx, dz);
    if (d > 15) return false;
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    if ((dx * fx + dz * fz) / d < Math.cos((40 * Math.PI) / 180)) return false;
    this._completeStep(m);
    return true;
  }

  /** The player talked to an NPC (dialogue finished). */
  onTalk(npcId, opts = {}) {
    const m = this.activeMission();
    if (!m) return;
    const step = m.def.steps[m.step];
    if (step?.type === 'talk' && step.target === npcId) this._completeStep(m, { skipDialogue: opts.dialogueShown });
  }

  /** The player picked up an item in the world. */
  onCollect(itemId) {
    const m = this.activeMission();
    if (m) {
      const step = m.def.steps[m.step];
      if (step?.type === 'collect' && step.target === itemId) {
        // The step's onComplete gives the item — do not add it twice.
        this._completeStep(m);
        return;
      }
    }
    this.items.set(itemId, (this.items.get(itemId) || 0) + 1);
  }

  /** The player gave an item to an NPC. */
  onDeliver(npcId, itemId) {
    const m = this.activeMission();
    if (!m) return;
    const step = m.def.steps[m.step];
    if (step?.type === 'deliver' && step.target === npcId && (step.item === itemId || step.item === undefined)) {
      this.applyEffects([{ takeItem: itemId }]);
      this._completeStep(m);
    }
  }

  /** The player used an item at a target. */
  onUse(itemId, targetId) {
    const m = this.activeMission();
    if (!m) return;
    const step = m.def.steps[m.step];
    if (step?.type === 'use' && step.target === targetId && (step.item === itemId || step.item === undefined)) {
      this._completeStep(m);
    }
  }

  /**
   * A dialogue choice completed a choice step — but only a CORRECT
   * choice (P8). A wrong pick shows a friendly toast and leaves the
   * step active, so the player can talk to the giver again and retry
   * (BRIEF section 4: never hard-fail). `correct` defaults to true so
   * dialogues without a marked answer (e.g. the tin-box letter, which
   * has no choices at all and completes when read to the end — see the
   * dialogue:closed handler in main.js) keep working.
   */
  onChoice(stepId, correct = true) {
    const m = this.activeMission();
    if (!m) return;
    const step = m.def.steps[m.step];
    if (step?.type !== 'choice' || step.id !== stepId) return;
    if (correct) this._completeStep(m);
    else bus.emit('ui:toast', { key: 'wrongChoice' });
  }

  /** A minigame finished (result: 'win' | 'lose' — lose retries the step). */
  onMinigame(result) {
    const m = this.activeMission();
    if (!m) return;
    const step = m.def.steps[m.step];
    if (step?.type !== 'minigame') return;
    if (result === 'win') this._completeStep(m);
    else bus.emit('ui:toast', { key: 'missionFailedRetry' });
  }

  /** Journal data for the phone menu. */
  journal() {
    const out = [];
    for (const m of this.missions.values()) {
      if (m.state === 'locked') continue;
      const step = m.def.steps[m.step];
      out.push({
        id: m.def.id, title: m.def.title, kind: m.def.kind, state: m.state,
        step: step ? { id: step.id, text: step.text, type: step.type } : null,
        stepIndex: m.step, stepCount: m.def.steps.length,
        hint: m.state === 'active' && performance.now() - m.stepStartedAt > HINT_AFTER_S * 1000,
      });
    }
    return out;
  }

  /** Items the player carries, with counts. */
  itemList() { return [...this.items.entries()].map(([id, count]) => ({ id, count })); }

  hasItem(id) { return (this.items.get(id) || 0) > 0; }
  hasFlag(f) { return this.flags.has(f); }

  serialize() {
    return {
      missions: Object.fromEntries([...this.missions.entries()].map(([id, m]) => [id, { state: m.state, step: m.step }])),
      flags: [...this.flags], items: Object.fromEntries(this.items), money: this.money,
      markerLoc: this.markerLoc, notes: this.notes,
    };
  }

  restore(data) {
    if (!data) return;
    for (const [id, s] of Object.entries(data.missions || {})) {
      const m = this.missions.get(id);
      if (m) { m.state = s.state; m.step = s.step; m.stepStartedAt = performance.now(); }
    }
    this.flags = new Set(data.flags || []);
    this.items = new Map(Object.entries(data.items || {}));
    this.money = data.money || 0;
    this.markerLoc = data.markerLoc || null;
    this.notes = data.notes || [];
    this._activeId = [...this.missions.values()].find((m) => m.state === 'active')?.def.id || null;
  }
}
