/**
 * Session helpers: toasts, time-block changes, sleeping, the lift panel,
 * the objective line, photo mode and save/load. Kept out of main.js so
 * the boot file stays under 400 lines (BRIEF section 2).
 */
import { bus } from '../core/events.js';
import { findRoute } from '../world/route.js';

const $ = (id) => document.getElementById(id);

export class Session {
  /**
   * @param {object} ctx { sky, hud, npcs, missions, tower, phone, engine, saves, player, state, i18n, roads, locations }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this._photoMode = false;
    this._toastTimer = null;
    $('btn-photo')?.addEventListener('click', () => this.capturePhoto());
  }

  toast(text) {
    const el = $('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.add('hidden'), 3000);
  }

  /** Switch time block: sky, HUD, NPC placements, mission availability. */
  setTimeBlock(block) {
    const { sky, hud, npcs, missions, state } = this.ctx;
    state.timeBlock = block;
    missions.timeBlock = block;
    sky.apply(block);
    hud.setTimeBlock(block);
    npcs.applyBlock(block);
    missions.refreshAvailability();
  }

  /** Sleep in flat 7B: cycles all four time blocks (P2 — P1 only
   * toggled morning/evening). The bed prompt uses the sleepNext string. */
  sleep() {
    const { i18n } = this.ctx;
    const order = ['morning', 'afternoon', 'evening', 'night'];
    const next = order[(order.indexOf(this.ctx.state.timeBlock) + 1) % order.length];
    this.setTimeBlock(next);
    const blockKey = { morning: 'timeMorning', afternoon: 'timeAfternoon', evening: 'timeEvening', night: 'timeNight' }[next];
    this.toast(i18n.t('slept', { block: i18n.t(blockKey) }));
    bus.emit('audio:bell');
  }

  showLiftPanel() {
    const panel = $('lift-panel');
    if (!panel) return;
    panel.classList.remove('hidden');
    panel.querySelectorAll('[data-floor]').forEach((b) => {
      b.onclick = () => {
        bus.emit('lift:select', { floor: Number(b.dataset.floor) });
        panel.classList.add('hidden');
      };
    });
    const close = panel.querySelector('#lift-close');
    if (close) close.onclick = () => panel.classList.add('hidden');
  }

  /** Refresh the HUD objective line + minimap route from the active mission. */
  refreshObjective() {
    const { missions, hud, i18n, roads, locations, player, phone } = this.ctx;
    const obj = missions.currentObjective();
    if (!obj) {
      hud.setObjective(i18n.t('noObjective'));
      hud.minimap.setRoute([]);
      return;
    }
    hud.setObjective(i18n.t('objective') + ': ' + (obj.text[i18n.lang] ?? obj.text.en));
    if (obj.targetLoc) {
      const target = locations.get(obj.targetLoc);
      if (target) {
        const route = findRoute(roads, player, target);
        hud.minimap.setRoute(route.length ? [obj.targetLoc] : []);
        phone.player = { x: player.x, z: player.z, yaw: player.yaw };
      }
    }
  }

  /** Finale thank-you screen (m_z6_finale_festival): a credits-style
   * overlay listing the 12 neighbours who gathered. Close returns to
   * the courtyard — the game keeps going after the story ends. */
  showFinale() {
    const el = $('finale-screen');
    if (!el) return;
    el.classList.remove('hidden');
    $('finale-close')?.addEventListener('click', () => el.classList.add('hidden'), { once: true });
  }

  enterPhotoMode() {
    this._photoMode = true;
    $('hud')?.classList.add('hidden');
    $('btn-photo')?.classList.remove('hidden');
    this.toast(this.ctx.i18n.t('photoHint'));
  }

  capturePhoto() {
    if (!this._photoMode) return;
    const { engine, missions, player } = this.ctx;
    // A photo of the current photograph step's target completes it.
    missions.checkPhoto(player);
    engine.renderer.render(engine.scene, engine.camera);
    const url = engine.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shanti-nagar-photo.png';
    a.click();
    this.toast(this.ctx.i18n.t('photoSaved'));
    this._photoMode = false;
    $('btn-photo')?.classList.add('hidden');
    $('hud')?.classList.remove('hidden');
  }

  /** Rickshaw / ferry ride as a passenger (P2/P3): fade out, a short
   * caption montage (<= 6 s), then arrive at the stand. Fare ৳10; the
   * first ride is free, and a player who cannot pay still rides (the
   * fare is waived with a toast) — never a soft-lock. `kind` picks the
   * captions: 'rickshaw' (Babul) or 'ferry' (Kader). */
  async fastTravel(toLocId, kind = 'rickshaw') {
    const { missions, locations, player, i18n, hud, streamer } = this.ctx;
    const dest = locations.get(toLocId);
    if (!dest) return;
    const keys = kind === 'ferry'
      ? { firstFree: 'ferryFirstFree', free: 'ferryFree', ride1: 'ferryRide1', ride2: 'ferryRide2', arrived: 'ferryArrived' }
      : { firstFree: 'rickshawFirstFree', free: 'rickshawFree', ride1: 'rickshawRide1', ride2: 'rickshawRide2', arrived: 'rickshawArrived' };
    const FARE = 10;
    if (!missions.hasFlag('fast_travel_used')) {
      this.toast(i18n.t(keys.firstFree));
    } else if (missions.money >= FARE) {
      missions.money -= FARE;
      hud.setTaka(missions.money);
    } else {
      this.toast(i18n.t(keys.free));
    }
    missions.flags.add('fast_travel_used');
    const fade = $('fade');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (fade) { fade.style.transition = 'opacity 0.4s'; fade.style.opacity = '1'; }
    await wait(450);
    this.toast(i18n.t(keys.ride1));
    await wait(1500);
    this.toast(i18n.t(keys.ride2));
    await wait(1500);
    player.x = dest.x; player.z = dest.z; player.floor = 0; player.yaw = Math.PI;
    // Let the streamer pull the destination chunks in behind the fade.
    if (streamer) streamer.update(player.x, player.z);
    await wait(1200);
    if (fade) fade.style.opacity = '0';
    this.toast(i18n.t(keys.arrived));
    this.refreshObjective();
  }

  async doSave(slot) {
    const { saves, missions, player, state, i18n } = this.ctx;
    const items = missions.itemList().flatMap((it) => Array(it.count).fill(it.id));
    const data = saves.buildSave({
      player: { x: player.x, z: player.z, yaw: player.yaw, floor: player.floor },
      timeBlock: state.timeBlock, money: missions.money,
      flags: Object.fromEntries([...missions.flags].map((f) => [f, true])),
      items, missions: missions.serialize().missions, npcs: {},
    });
    await saves.save(slot, data);
    this.toast(i18n.t('saveDone', { n: slot }));
  }

  async doLoad(slot) {
    const { saves, missions, player, tower, i18n, hud } = this.ctx;
    const data = await saves.load(slot);
    if (!data) { this.toast(i18n.t('noSave')); return; }
    player.x = data.player.x;
    player.z = data.player.z;
    player.yaw = data.player.yaw ?? 0;
    player.floor = data.player.floor ?? 0;
    this.setTimeBlock(data.timeBlock || 'morning');
    missions.money = data.money ?? 0;
    const counts = {};
    for (const it of data.items || []) counts[it] = (counts[it] || 0) + 1;
    missions.restore({
      missions: data.missions || {}, flags: Object.keys(data.flags || {}),
      items: counts, money: missions.money,
    });
    tower.flat7bLocked = !missions.hasFlag('has_keys');
    if (missions.hasFlag('flat_7b_open')) tower.toggleFlat7bDoor();
    this.refreshObjective();
    hud.setTaka(missions.money);
    this.toast(i18n.t('loadDone', { n: slot }));
  }
}
