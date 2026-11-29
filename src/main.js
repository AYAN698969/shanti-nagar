/**
 * main.js (P6): wires every module together and runs the game.
 * Player: first/third/second-person cameras, walk/sprint, tower +
 * grocery + bazaar + ghat + park collision, lift rides, NPCs, missions, dialogue,
 * phone menu, save/load, Morning + Evening blocks, procedural audio.
 * Exposes window.__game for the debug panel, the smoke test and the
 * walk bot (BRIEF section 8).
 */
import * as THREE from 'three';
import { bus } from './core/events.js';
import { Engine } from './core/engine.js';
import { Input } from './core/input.js';
import { PITCH_LIMIT } from './input/touch-logic.js';
import { Quality } from './core/quality.js';
import { SaveManager } from './core/save.js';
import { PackManager } from './assets/packmanager.js';
import { AssetManager, findClip, normalizeModel } from './core/assets.js';
import { Streamer } from './world/streamer.js';
import { Sky } from './world/sky.js';
import { moveCircle, isSolidAt, CELL } from './world/collision.js';
import { Tower } from './building/tower.js';
import { resolveTowerConfigs } from './building/tower-config.js';
import { Grocery } from './building/grocery.js';
import { Bazaar } from './building/bazaar.js';
import { Ghat } from './building/ghat.js';
import { Park } from './building/park.js';
import { Station } from './building/station.js';
import { OldTown } from './building/oldtown.js';
import { Npcs } from './npc/npcs.js';
import { Crowds } from './npc/crowds.js';
import { Traffic } from './traffic/traffic.js';
import { Animals } from './npc/animals.js';
import { MissionEngine } from './missions/engine.js';
import { DialogueUI } from './ui/dialogue.js';
import { Bargain } from './ui/bargain.js';
import { Fishing } from './ui/fishing.js';
import { Cricket } from './ui/cricket.js';
import { PhoneMenu } from './ui/phone.js';
import { InteractHandler } from './game/interact.js';
import { Session } from './game/session.js';
import { AudioAmbience } from './audio/ambience.js';
import { I18n, loadStrings } from './i18n/i18n.js';
import { HUD } from './ui/hud.js';
import { Bench } from './ui/bench.js';
import { ControlsTest } from './ui/controls-test.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEBUG = params.get('debug') === '1';
const BENCH = params.get('bench') === '1';
const CONTROLS = params.get('controls') === '1';
const QUALITY_OVERRIDE = params.get('quality') || undefined;
const ZONE_OVERRIDE = params.get('zone') || undefined;

/** Load a JSON file, unwrapping a top-level array (NPC files use it). */
async function loadJson(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path} HTTP ${r.status}`);
  const data = await r.json();
  return Array.isArray(data) ? data : [data];
}

async function boot() {
  const loadingEl = $('loading');
  const setLoading = (t) => { if (loadingEl) loadingEl.textContent = t; };
  const fail = (msg, err) => {
    console.error(msg, err);
    if (loadingEl) loadingEl.textContent = `${msg} — see console. ${err ? err.message : ''}`;
  };

  try {
    setLoading('Loading SHANTI NAGAR…');
    const [worldCfg, qualityCfg, building, floorplan, furniture, towerWorld, strings, roads] = await Promise.all([
      fetch('./config/world.json').then((r) => { if (!r.ok) throw new Error(`world.json HTTP ${r.status}`); return r.json(); }),
      fetch('./config/quality.json').then((r) => { if (!r.ok) throw new Error(`quality.json HTTP ${r.status}`); return r.json(); }),
      fetch('./config/tower/building.json').then((r) => r.json()),
      fetch('./config/tower/floorplan.json').then((r) => r.json()),
      fetch('./config/tower/furniture.json').then((r) => r.json()),
      fetch('./config/tower/world.json').then((r) => r.json()).catch(() => null),
      loadStrings(),
      fetch('./config/world/roads.json').then((r) => r.json()),
    ]);
    const i18n = new I18n(strings, 'en');
    // Tower configs store Type-C as "mirror:A" — resolve it before the
    // building is built (controls fix, 2026-11-28: boot blocker found by
    // the test-first browser run; see docs/checkpoints/controls-fix/).
    resolveTowerConfigs(floorplan, furniture);
    const locations = new Map(worldCfg.locations.map((l) => [l.id, { x: l.pos.x, z: l.pos.z }]));

    const quality = new Quality(qualityCfg, QUALITY_OVERRIDE);
    if (!QUALITY_OVERRIDE) await quality.autoDetect();

    const engine = new Engine($('game'), { tier: quality.tierId, quality: quality.tier });
    const input = new Input({
      stick: $('stick'), knob: $('knob'),
      stickZone: $('stick-zone'), lookArea: $('look-area'),
      interactBtn: $('btn-interact'), sprintBtn: $('btn-sprint'),
      menuBtn: $('btn-menu'), cameraBtn: $('btn-camera'),
    }, { debugKeys: DEBUG });
    const packs = new PackManager();
    await packs.init();
    const saves = new SaveManager();
    await saves.init();

    // --- assets (Zone 1 pack) ---
    const assets = new AssetManager();
    await assets.loadManifest('./assets/packs/z1/pack.json');
    await assets.loadAll((done, total, name) => setLoading(`Loading SHANTI NAGAR… ${done}/${total} (${name})`));

    // --- content data ---
    const missionDefs = (await Promise.all(
      ['m_z1_welcome', 'm_z1_tin_box', 'm_z1_lost_phone', 'm_z1_tea_run',
       'm_z2_wedding_sweets', 'm_z2_generator', 'm_z2_bargain', 'm_z2_missing_basket',
       'm_z2_rickshaw_race', 'm_z2_photo_stalls', 'm_z2_medicine_run', 'm_z2_stall_help',
       'm_z3_ferry_mixup', 'm_z3_river_photo', 'm_z3_fish_bargain', 'm_z3_lost_net',
       'm_z3_boat_escort', 'm_z3_timed_catch', 'm_z3_tea_house', 'm_z3_fishing',
       'm_z4_science_fair', 'm_z4_kite', 'm_z4_cricket', 'm_z4_lost_homework',
       'm_z4_clinic_run', 'm_z4_park_cleanup', 'm_z4_photo_birds', 'm_z4_cricket_practice',
       'm_z5_ticket_queue', 'm_z5_lost_luggage', 'm_z5_platform_help',
       'm_z5_bus_timetable', 'm_z5_photo_train', 'm_z5_porter',
       'm_z6_finale_box', 'm_z6_finale_festival', 'm_z6_rooftop_kite',
       'm_z6_courtyard_dinner', 'm_z6_old_photo', 'm_z6_rooftop_garden'].map((id) => loadJson(`./config/missions/${id}.json`))
    )).flat();
    const dialogueDefs = (await Promise.all(
      ['dlg_rahim_welcome', 'dlg_rahim_keys', 'dlg_karim_phone', 'dlg_nasrin_phone', 'dlg_salma_tea', 'dlg_tin_box_letter', 'dlg_mina_smalltalk', 'dlg_rina_smalltalk', 'dlg_tanvir_smalltalk', 'dlg_hasan_smalltalk', 'dlg_crowd_hello',
       'dlg_mithu_sweets', 'dlg_mithu_thanks', 'dlg_jamal_generator', 'dlg_jamal_thanks',
       'dlg_fatema_bargain', 'dlg_fatema_thanks', 'dlg_nasrin_basket',
       'dlg_babul_race', 'dlg_babul_thanks', 'dlg_babul_stand',
       'dlg_mina_photo', 'dlg_mina_thanks', 'dlg_shirin_medicine', 'dlg_shirin_thanks',
       'dlg_rina_stalls', 'dlg_rina_thanks',
       'dlg_kader_mixup', 'dlg_kader_thanks', 'dlg_kader_stand',
       'dlg_jalil_mixup', 'dlg_jalil_photo', 'dlg_jalil_thanks', 'dlg_jalil_net',
       'dlg_jalil_fishing', 'dlg_jalil_smalltalk',
       'dlg_amina_mixup', 'dlg_amina_bargain', 'dlg_amina_thanks', 'dlg_amina_tea', 'dlg_amina_smalltalk',
       'dlg_rahman_escort', 'dlg_rahman_thanks', 'dlg_rahman_catch', 'dlg_rahman_smalltalk',
       'dlg_dadi_tea', 'dlg_dadi_thanks',
       'dlg_nusrat_fair', 'dlg_nusrat_thanks', 'dlg_nusrat_smalltalk',
       'dlg_jamal_science',
       'dlg_arif_kite', 'dlg_arif_homework', 'dlg_arif_thanks', 'dlg_arif_smalltalk',
       'dlg_rashed_cricket', 'dlg_rashed_cleanup', 'dlg_rashed_practice', 'dlg_rashed_thanks', 'dlg_rashed_smalltalk',
       'dlg_kabir_clinic', 'dlg_kabir_thanks', 'dlg_kabir_smalltalk',
       'dlg_shirin_clinic', 'dlg_rina_birds', 'dlg_rina_birds_thanks',
       'dlg_aziz_smalltalk', 'dlg_aziz_queue', 'dlg_aziz_tickets', 'dlg_aziz_luggage', 'dlg_aziz_thanks',
       'dlg_mannan_smalltalk', 'dlg_mannan_platform', 'dlg_mannan_timetable', 'dlg_mannan_porter', 'dlg_mannan_thanks',
       'dlg_salma_station', 'dlg_hasan_train', 'dlg_hasan_thanks',
       'dlg_dadi_finale_box', 'dlg_dadi_festival',
       'dlg_sakib_kite', 'dlg_sakib_dinner', 'dlg_sakib_garden', 'dlg_sakib_thanks', 'dlg_sakib_smalltalk',
       'dlg_tanvir_photo', 'dlg_tanvir_thanks', 'dlg_mithu_dinner'].map((id) => loadJson(`./config/dialogue/${id}.json`))
    )).flat();
    const npcDefs = (await Promise.all(
      ['npc_rahim', 'npc_karim', 'npc_salma', 'npc_mina', 'npc_rina', 'npc_tanvir', 'npc_nasrin', 'npc_hasan', 'crowd_z1',
       'npc_mithu', 'npc_jamal', 'npc_fatema', 'npc_babul', 'npc_shirin',
       'npc_jalil', 'npc_kader', 'npc_amina', 'npc_rahman', 'npc_dadi',
       'npc_nusrat', 'npc_kabir', 'npc_rashed', 'npc_arif',
       'npc_aziz', 'npc_mannan', 'npc_sakib'].map((id) => loadJson(`./config/npcs/${id}.json`))
    )).flat();

    // --- player state ---
    const spawn = worldCfg.spawn;
    let zoneSpawn = null;
    if (ZONE_OVERRIDE) {
      const zone = (worldCfg.zones || []).find((z) => z.id === ZONE_OVERRIDE);
      if (zone) zoneSpawn = { x: zone.landmarkPos.x, z: zone.landmarkPos.z + 20 };
    }
    const player = {
      x: zoneSpawn ? zoneSpawn.x : spawn.pos.x,
      z: zoneSpawn ? zoneSpawn.z : spawn.pos.z,
      yaw: spawn.yaw ?? 0, pitch: 0, floor: 0, y: 0,
      eyeHeight: worldCfg.player.eyeHeight ?? 1.7,
      radius: worldCfg.player.radius ?? 0.4,
      ridingLift: false,
    };
    const state = { timeBlock: 'morning' };

    // --- world modules ---
    // P8: load the bundled Noto Sans Bengali before any sign texture is
    // drawn (CanvasTexture signs use it; without the load they fall back
    // to the system font). Never blocks boot: 3 s timeout, and a failure
    // just means system-font signs, as before.
    try {
      await Promise.race([
        Promise.all([
          document.fonts.load('700 72px "Noto Sans Bengali"', 'মুদি'),
          document.fonts.load('700 40px "Noto Sans Bengali"', 'GROCERY'),
        ]),
        new Promise((r) => setTimeout(r, 3000)),
      ]);
    } catch { /* system font fallback */ }
    const sky = new Sky(engine.scene, engine.sun, $('fade'));
    const streamer = new Streamer(engine.scene, worldCfg);
    const tower = new Tower(engine.scene, { worldCfg, building, floorplan, furniture, towerWorld: towerWorld || {}, assets });
    tower.init();
    const grocery = new Grocery(engine.scene, { assets, mats: tower.mats });
    grocery.init();
    const bazaar = new Bazaar(engine.scene, { assets, mats: tower.mats });
    bazaar.init();
    const ghat = new Ghat(engine.scene, { assets, mats: tower.mats });
    ghat.init();
    const park = new Park(engine.scene, { assets, mats: tower.mats });
    park.init();
    const station = new Station(engine.scene, { assets, mats: tower.mats });
    station.init();
    const oldtown = new OldTown(engine.scene, { assets, mats: tower.mats });
    oldtown.init();
    const npcs = new Npcs(engine.scene, { assets, locations, tower });
    await npcs.load(npcDefs);
    npcs.applyBlock('morning');
    const crowds = new Crowds(engine.scene, { roads, quality });
    crowds.init();
    const traffic = new Traffic(engine.scene, { assets, roads, quality });
    traffic.init();
    const animals = new Animals(engine.scene, { assets });
    animals.init();

    // --- story modules ---
    const missions = new MissionEngine({ locations, i18n });
    missions.load(missionDefs, dialogueDefs);
    const dialogue = new DialogueUI({ i18n, engine: missions, npcs });
    const bargain = new Bargain({ i18n, missions, engine });
    const fishing = new Fishing({ i18n, missions, engine });
    const cricket = new Cricket({ i18n, missions, engine });
    const phone = new PhoneMenu({ i18n, engine: missions, save: saves, quality, worldCfg, roads, sky });
    const hud = new HUD(worldCfg, {
      hud: $('hud'), startScreen: $('start-screen'), startBtn: $('btn-start'),
      takaEl: $('taka'), objectiveEl: $('objective'), timeEl: $('time-block'),
      promptEl: $('prompt'), minimapCanvas: $('minimap'),
      menuBtn: $('btn-menu'), debugPanel: $('debug-panel'),
      debugToggle: $('btn-debug'), debugStats: $('debug-stats'),
      teleportList: $('teleport-list'), gridToggle: $('grid-toggle'),
      timeBlockSelect: $('timeblock-select'),
    });
    const ambience = new AudioAmbience();
    const session = new Session({
      sky, hud, npcs, missions, tower, phone, engine, saves, player, state, i18n, roads, locations, streamer,
    });
    const interact = new InteractHandler({
      engine: missions, npcs, tower, grocery, bazaar, ghat, park, station, oldtown, i18n, dialogue, hud,
      showLiftPanel: () => session.showLiftPanel(),
      sleep: () => session.sleep(),
    });

    // --- player avatar (visible in third/second person) ---
    // Same native-scale problem as the NPCs: the 'man' GLB is ~4.8 m.
    const avatar = await assets.loadFresh('man');
    const avatarGroup = avatar ? normalizeModel(avatar.scene, [0.8, 1.8, 0.8]) : null;
    let avatarMixer = null;
    let avatarAction = null;
    if (avatar) {
      engine.scene.add(avatarGroup);
      const idle = findClip(avatar.clips, 'idle');
      if (idle) {
        avatarMixer = new THREE.AnimationMixer(avatarGroup);
        avatarAction = avatarMixer.clipAction(idle);
        avatarAction.play();
      }
    }
    let cameraMode = 0; // 0 first, 1 third, 2 second
    // Camera cycles on pointerdown (the input layer owns the button).
    bus.on('input:camera', () => {
      cameraMode = (cameraMode + 1) % 3;
      if (avatarGroup) avatarGroup.visible = cameraMode !== 0;
      bus.emit('audio:click');
    });
    if (avatarGroup) avatarGroup.visible = false;

    // --- bus wiring ---
    bus.on('debug:teleport', (loc) => {
      player.x = loc.pos.x; player.z = loc.pos.z; player.floor = 0;
      session.toast(`Teleported to ${loc.name}`);
    });
    bus.on('debug:grid', (on) => streamer.setGridVisible(on));
    bus.on('debug:timeblock', (block) => session.setTimeBlock(block));
    bus.on('quality:resolution', ({ scale }) => engine.setResolutionScale(scale));
    bus.on('input:interact', () => interact.act(player));
    bus.on('hud:menu', () => {
      phone.player = { x: player.x, z: player.z, yaw: player.yaw };
      engine.paused = true;
      phone.open('map');
    });
    phone.onQuit = () => { engine.paused = false; };
    phone.onTestControls = () => controlsTest.open();
    bus.on('mission:objective', () => session.refreshObjective());
    bus.on('mission:step', () => {
      // Choice steps auto-open their dialogue when they become current.
      const m = missions.activeMission();
      const step = m?.def.steps[m.step];
      if (step?.type === 'choice' && typeof step.target === 'string' && step.target.startsWith('dlg_')) {
        bus.emit('dialogue:start', { id: step.target });
      }
      // Minigame steps auto-open their panel when current — routed by
      // the step's game id (fishing vs cricket vs bargain).
      if (step?.type === 'minigame') {
        if (String(step.game || '').startsWith('fishing')) bus.emit('fishing:open');
        else if (String(step.game || '').startsWith('cricket')) bus.emit('cricket:open', { game: step.game });
        else bus.emit('bargain:open', { game: step.game });
      }
      session.refreshObjective();
    });
    bus.on('dialogue:closed', ({ id, choiceMade, reachedEnd }) => {
      // P8 choice-step completion for dialogues with NO choices: the
      // tin-box letter is linear — no choice click ever fires onChoice,
      // so reading it to the end (terminal node shown) completes its
      // choice step when the box closes. A dialogue closed early (✕)
      // or after a wrong pick does NOT complete: the step stays active
      // and its dialogue can be re-opened (talk to the giver again, or
      // press Interact with nothing nearby — see Interact.gather).
      if (choiceMade || !reachedEnd) return;
      const m = missions.activeMission();
      const step = m?.def.steps[m.step];
      if (step?.type === 'choice' && step.target === id) missions.onChoice(step.id, true);
    });
    bus.on('fasttravel:go', ({ to, kind }) => {
      // A fast-travel choice closes its own dialogue first (Babul's
      // stand dialogue) so the ride's fade is not hidden behind the box.
      if (dialogue.open) dialogue.close();
      session.fastTravel(to, kind);
    });
    bus.on('mission:done', () => session.refreshObjective());
    // The finale: starting the festival gathers the 12 neighbours into
    // the courtyard; completing it shows the credits-style thank-you
    // screen (in-engine, no cutscene video, no voice acting).
    bus.on('mission:started', ({ id }) => {
      if (id === 'm_z6_finale_festival') oldtown.gatherNeighbours(npcs);
    });
    bus.on('mission:done', ({ id }) => {
      if (id === 'm_z6_finale_festival') session.showFinale();
    });
    bus.on('sky:changed', ({ block }) => {
      state.timeBlock = block;
      missions.timeBlock = block;
      hud.setTimeBlock(block);
      npcs.applyBlock(block);
      missions.refreshAvailability();
      // The evening train only stands at platform 1 in the evening
      // (m_z5_photo_train); the platform is empty at other times.
      // P8: if the player is near the station it ARRIVES (slides in
      // from the south); far away it simply stands at the platform.
      station.setTrainVisible(block === 'evening', { x: player.x, z: player.z });
    });
    bus.on('sky:setBlock', ({ block }) => setTimeBlock(block));
    bus.on('lift:arrived', ({ floor }) => {
      session.toast(i18n.t('liftArrived', { n: floor }));
      if (player.ridingLift || tower.playerInLift(player.x, player.z)) {
        player.ridingLift = false;
        player.floor = floor;
        const exit = tower.liftExitWorld(floor);
        player.x = exit.x; player.z = exit.z; player.yaw = Math.PI;
      }
    });
    bus.on('lift:panel-hide', () => {
      // A floor was chosen (target set) — the player is riding. If the
      // doors only auto-closed (no target), the player stays put.
      if (tower.lift.targetFloor !== null) player.ridingLift = true;
    });
    bus.on('ui:toast', ({ key }) => session.toast(i18n.t(key)));
    bus.on('i18n:changed', () => { session.refreshObjective(); hud.setTaka(missions.money); });
    bus.on('dialogue:opened', ({ id }) => {
      const def = missions.dialogues.get(id);
      if (def?.speaker) npcs.facePlayer(def.speaker, player);
    });
    phone.onSave = async (slot) => { await session.doSave(String(slot)); };
    phone.onLoad = async (slot) => { await session.doLoad(String(slot)); };
    phone.onMuteToggle = () => { bus.emit('audio:mute'); return ambience.muted; };
    phone.onFpsCap = (on) => engine.setFpsCap(on ? 1000 / 30 : 0);
    phone.onPhoto = () => session.enterPhotoMode();

    const bench = new Bench({ engine, input, quality, packs, saves, streamer, sky, hud, player, state, worldCfg, bus }, $('bench-panel'));
    const controlsTest = new ControlsTest(input, () => ({ x: player.x, z: player.z }));

    // --- one movement path for the whole game (P2): the fixed-step
    // loop and the walk bot share it, so a new area only needs one
    // branch here. Order matters: tower compound first, then the
    // walk-in shops (grocery, bazaar, ghat), then the streamed street grid.
    const movePlayer = (dx, dz) => {
      if (tower.inCompound(player.x, player.z)) {
        return tower.move(player.x, player.z, dx, dz, player.radius, player.floor);
      }
      if (grocery.inside(player.x, player.z)) return grocery.move(player.x, player.z, dx, dz, player.radius);
      if (bazaar.inside(player.x, player.z)) return bazaar.move(player.x, player.z, dx, dz, player.radius);
      if (ghat.inside(player.x, player.z)) return ghat.move(player.x, player.z, dx, dz, player.radius);
      if (park.inside(player.x, player.z)) return park.move(player.x, player.z, dx, dz, player.radius);
      if (station.inside(player.x, player.z)) return station.move(player.x, player.z, dx, dz, player.radius);
      if (oldtown.inside(player.x, player.z)) return oldtown.move(player.x, player.z, dx, dz, player.radius);
      const col = streamer.collisionAt(player.x, player.z);
      return col
        ? moveCircle(col.grid, col.originX, col.originZ, player.x, player.z, dx, dz, player.radius)
        : { x: player.x + dx, z: player.z + dz };
    };

    // --- fixed-step simulation ---
    let stepDist = 0;
    engine.onStep((dt) => {
      const look = input.takeLookDelta();
      player.yaw -= look.x;
      player.pitch = THREE.MathUtils.clamp(player.pitch - look.y, -PITCH_LIMIT, PITCH_LIMIT);
      input.setPose(player.yaw, player.pitch);
      interact.playerPos = player;
      const speed = (input.sprinting ? worldCfg.player.sprintSpeed : worldCfg.player.walkSpeed) ?? 4;
      const mx = input.move.x;
      const my = input.move.y;
      let moved = 0;
      if ((mx !== 0 || my !== 0) && !player.ridingLift && !dialogue.open && !phone.openState) {
        const sin = Math.sin(player.yaw);
        const cos = Math.cos(player.yaw);
        const dx = (-sin * my + cos * mx) * speed * dt;
        const dz = (-cos * my - sin * mx) * speed * dt;
        const next = movePlayer(dx, dz);
        moved = Math.hypot(next.x - player.x, next.z - player.z);
        player.x = THREE.MathUtils.clamp(next.x, -worldCfg.world.halfSize, worldCfg.world.halfSize);
        player.z = THREE.MathUtils.clamp(next.z, -worldCfg.world.halfSize, worldCfg.world.halfSize);
      }
      if (moved > 0) {
        stepDist += moved;
        const stride = input.sprinting ? 0.45 : 0.55;
        if (stepDist >= stride) {
          stepDist = 0;
          bus.emit('audio:footstep', { sprint: input.sprinting });
        }
      }
      // Feet height: floor level, or the lift car while riding.
      player.y = player.ridingLift ? tower.lift.carY : player.floor * tower.fh;
      tower.flat7bLocked = !missions.hasFlag('has_keys');
      tower.update(dt, player, player.floor);
      station.update(dt); // P8: slide an arriving evening train into platform 1
      npcs.update(dt, player);
      crowds.update(dt, player);
      traffic.update(dt, player);
      animals.update(dt);
      missions.update(dt, { player, npcs });
      // Prompt for the nearest interactable.
      const near = interact.gather(player);
      hud.setPrompt(near.length ? interact.promptFor(near[0]) : '');
      // Camera (first / third / second person).
      const eyeY = player.y + player.eyeHeight;
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      if (cameraMode === 0) {
        engine.camera.position.set(player.x, eyeY, player.z);
        engine.camera.rotation.set(player.pitch, player.yaw, 0);
      } else if (cameraMode === 1) {
        const dist = 3.2;
        engine.camera.position.set(player.x - fx * dist, eyeY + 0.6, player.z - fz * dist);
        engine.camera.lookAt(player.x, eyeY - 0.2, player.z);
      } else {
        engine.camera.position.set(player.x + fx * 2.2, eyeY + 0.3, player.z + fz * 2.2);
        engine.camera.lookAt(player.x, eyeY - 0.1, player.z);
      }
      if (avatarGroup) {
        avatarGroup.position.set(player.x, player.y, player.z);
        avatarGroup.rotation.y = player.yaw + Math.PI;
        if (avatarMixer) avatarMixer.update(dt);
      }
      engine.sun.target.position.set(player.x, 0, player.z);
      engine.sun.target.updateMatrixWorld();
      streamer.update(player.x, player.z);
    });

    // --- per-frame work ---
    let fpsFrames = 0;
    let fpsTime = 0;
    let fps = 0;
    const fpsCapMs = quality.fpsCap > 0 ? 1000 / quality.fpsCap : 0;
    engine.setFpsCap(fpsCapMs);
    engine.onFrame((dt) => {
      quality.sampleFrame(dt * 1000);
      fpsFrames++;
      fpsTime += dt;
      if (fpsTime >= 0.5) { fps = fpsFrames / fpsTime; fpsFrames = 0; fpsTime = 0; }
      hud.update(player, {
        tier: quality.tierId, resolutionScale: quality.resolutionScale,
        fps, frameMs: dt * 1000, rendererInfo: engine.renderer.info,
        chunks: streamer.stats(),
        jsHeapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
      });
    });

    // --- test bot: walk the player to a point using the same collision code ---
    // P8: grid-based pathing. The old step-and-sidestep bot burned its whole
    // budget sliding along big streamer boxes, and a player teleported
    // inside a solid cell could not move at all (every step rejected, so
    // it quit after 1 step). The bot now (1) escapes a solid cell by
    // stepping out to the nearest walkable point, and (2) plans a BFS
    // path on the chunk collision grids (4 m cells) and walks its
    // waypoints with the same direct + sidestep stepping as before. If
    // no grid path exists it falls back to a direct walk. Test-bot only:
    // player controls never use it, so this cannot change how the game
    // plays — it only lets the smoke tests drive long legs again.
    const moveStep = (nx, nz) => movePlayer(nx, nz);
    /** True if the world point sits in a solid streamer-grid cell. */
    const solidAt = (x, z) => {
      const col = streamer.collisionAt(x, z);
      return col ? isSolidAt(col.grid, col.originX, col.originZ, x, z) : false;
    };
    /** Nearest walkable point to (x, z), spiral search out to ~96 m. */
    const nearestWalkable = (x, z) => {
      for (let r = 0; r <= 96; r += CELL) {
        const n = r === 0 ? 1 : 8;
        for (let a = 0; a < n; a++) {
          const px = x + Math.cos((a / n) * Math.PI * 2) * r;
          const pz = z + Math.sin((a / n) * Math.PI * 2) * r;
          if (!solidAt(px, pz)) return { x: px, z: pz };
        }
      }
      return null;
    };
    /**
     * BFS path on the global 4 m cell grid from (sx, sz) to (tx, tz).
     * Returns simplified waypoints (cell centres, turning points only)
     * ending at the target, or null if no path was found. Zone interiors
     * (their own colliders) are not in this grid, so a waypoint leg can
     * still stall at a wall — the executor then moves on to the next leg
     * and the walk reports not-reached, as before.
     */
    const planPath = (sx, sz, tx, tz) => {
      const gx = (v) => Math.floor(v / CELL);
      const key = (x, z) => `${x},${z}`;
      const start = { x: gx(sx), z: gx(sz) };
      const goalCell = nearestWalkable(tx, tz);
      if (!goalCell) return null;
      const goal = { x: gx(goalCell.x), z: gx(goalCell.z) };
      const pad = 16;
      const minX = Math.min(start.x, goal.x) - pad, maxX = Math.max(start.x, goal.x) + pad;
      const minZ = Math.min(start.z, goal.z) - pad, maxZ = Math.max(start.z, goal.z) + pad;
      const solidCell = (cx, cz) => {
        if (cx < minX || cx > maxX || cz < minZ || cz > maxZ) return true;
        return solidAt(cx * CELL + CELL / 2, cz * CELL + CELL / 2);
      };
      if (solidCell(start.x, start.z) || solidCell(goal.x, goal.z)) return null;
      const prev = new Map([[key(start.x, start.z), null]]);
      const queue = [start];
      let qi = 0; // index pointer, not shift(): BFS can visit ~30k cells
      let found = false, visited = 0;
      while (qi < queue.length && visited++ < 30000) {
        const cur = queue[qi++];
        if (cur.x === goal.x && cur.z === goal.z) { found = true; break; }
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cur.x + dx, nz = cur.z + dz;
          if (prev.has(key(nx, nz)) || solidCell(nx, nz)) continue;
          prev.set(key(nx, nz), cur);
          queue.push({ x: nx, z: nz });
        }
      }
      if (!found) return null;
      const cells = [];
      let cur = goal;
      while (cur) { cells.push(cur); cur = prev.get(key(cur.x, cur.z)); }
      cells.reverse();
      // Simplify: keep turning points only (+ the final cell).
      const pts = [];
      let dir = null;
      for (let i = 1; i < cells.length; i++) {
        const d = [cells[i].x - cells[i - 1].x, cells[i].z - cells[i - 1].z];
        if (!dir || d[0] !== dir[0] || d[1] !== dir[1]) {
          pts.push({ x: cells[i - 1].x * CELL + CELL / 2, z: cells[i - 1].z * CELL + CELL / 2 });
          dir = d;
        }
      }
      pts.push({ x: goal.x * CELL + CELL / 2, z: goal.z * CELL + CELL / 2 });
      pts.push({ x: tx, z: tz });
      return pts;
    };
    /** One leg of direct + sidestep walking. Returns steps used. */
    const walkLeg = (tx, tz, budget, accept) => {
      let steps = 0;
      let side = 1; // alternate sidestep direction
      while (steps++ < budget) {
        const dx = tx - player.x;
        const dz = tz - player.z;
        const d = Math.hypot(dx, dz);
        if (d < accept) break;
        const speed = 4;
        const step = Math.min(d, (speed / 60));
        const nx = dx / d * step;
        const nz = dz / d * step;
        let next = moveStep(nx, nz);
        let moved = Math.hypot(next.x - player.x, next.z - player.z);
        // A step counts as progress only if it covers at least half the
        // intended step: sliding a hair along an obstacle face (the direct
        // step's tiny cross-component) is NOT progress — without this the
        // bot creeps along the face forever instead of going around it.
        if (moved < step * 0.5) {
          // Blocked: sidestep perpendicular (try one side, then the other).
          // If the first side is itself blocked, COMMIT to the other side
          // — otherwise the bot oscillates in front of the obstacle.
          const px = -nz * side;
          const pz = nx * side;
          next = moveStep(px, pz);
          moved = Math.hypot(next.x - player.x, next.z - player.z);
          if (moved < step * 0.5) {
            side = -side;
            next = moveStep(-px, -pz);
            moved = Math.hypot(next.x - player.x, next.z - player.z);
            if (moved < step * 0.5) break; // genuinely boxed in
          }
          // Keep the same sidestep side while the direct step stays
          // blocked, so the bot walks around the obstacle instead of
          // ping-ponging in front of it.
        }
        player.x = next.x; player.z = next.z;
      }
      return steps;
    };
    const walkTo = (tx, tz, maxSteps = 4000, accept = 0.3) => {
      let steps = 0;
      // Escape: a debug teleport can land the player inside a solid
      // streamer-box cell, where no step moves at all. Step out to the
      // nearest walkable point first (bot-only; a real player never gets
      // teleported inside a box by the game).
      if (solidAt(player.x, player.z)) {
        const out = nearestWalkable(player.x, player.z);
        if (out) { player.x = out.x; player.z = out.z; }
      }
      const legs = planPath(player.x, player.z, tx, tz) || [{ x: tx, z: tz }];
      for (const leg of legs) {
        if (steps >= maxSteps) break;
        const last = leg === legs[legs.length - 1];
        // If the target itself sits inside a solid cell (e.g. a probe
        // target inside a streamer box), no walker can ever reach it —
        // cap the final leg so the bot stops at the closest point
        // instead of burning the whole budget sliding around the box.
        // `reached` stays false, honestly. A boundary-adjacent target
        // (on a solid cell's edge) still closes within this budget.
        const legBudget = last && solidAt(tx, tz)
          ? Math.min(200, maxSteps - steps)
          : maxSteps - steps;
        steps += walkLeg(leg.x, leg.z, legBudget, last ? accept : 0.5);
        if (Math.hypot(tx - player.x, tz - player.z) < Math.max(accept, 0.5)) break;
      }
      return { x: player.x, z: player.z, steps, reached: Math.hypot(tx - player.x, tz - player.z) < Math.max(accept, 0.5) };
    };

    // --- expose for debug / smoke tests ---
    window.__game = {
      engine, quality, streamer, sky, hud, bench, player, state, tower, grocery, bazaar, ghat, park, station, oldtown, npcs, crowds, traffic, animals, missions, dialogue, bargain, fishing, cricket, phone, interact, i18n, assets, input, bus,
      version: '1.0.0', ready: true,
      teleport: (x, z, floor = 0) => { player.x = x; player.z = z; player.floor = floor; },
      setTimeBlock: (block) => session.setTimeBlock(block),
      walkTo,
      startMission: (id) => missions.startMission(id),
      save: (slot = 'autosave') => session.doSave(slot),
      load: (slot = 'autosave') => session.doLoad(slot),
      fastTravel: (to) => session.fastTravel(to),
      takePhoto: () => { session.enterPhotoMode(); session.capturePhoto(); },
    };

    hud.setTaka(missions.money);
    hud.setTimeBlock(state.timeBlock);
    session.refreshObjective();
    if (loadingEl) loadingEl.classList.add('hidden');

    engine.start();
    await hud.waitForStart();
    bus.emit('game:start');
    input.setEnabled(true); // touch input only after the start screen
    if (CONTROLS) controlsTest.open();
    if (BENCH) bench.start();
    console.info('[main] SHANTI NAGAR P6 ready. tier=%s debug=%s bench=%s', quality.tierId, DEBUG, BENCH);
  } catch (err) {
    fail('Failed to start SHANTI NAGAR', err);
  }
}

boot();
