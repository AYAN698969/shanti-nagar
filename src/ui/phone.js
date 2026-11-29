/**
 * Phone menu (BRIEF section 8): Map, Journal, Items, Save, Settings.
 * DOM overlay; the game pauses while it is open. The Map tab draws the
 * full world map on canvas with the player arrow, the objective marker
 * and the road-graph route to the objective.
 */
import { findRoute } from '../world/route.js';

const MAP_SIZE = 560;

export class PhoneMenu {
  /**
   * @param {object} opts { i18n, engine, save, quality, worldCfg, roads, sky, onPhoto, onQuit }
   */
  constructor(opts) {
    this.i18n = opts.i18n;
    this.engine = opts.engine;
    this.save = opts.save;
    this.quality = opts.quality;
    this.worldCfg = opts.worldCfg;
    this.roads = opts.roads;
    this.sky = opts.sky;
    this.onPhoto = opts.onPhoto || (() => {});
    this.onQuit = opts.onQuit || (() => {});
    this.onTestControls = opts.onTestControls || (() => {});
    this.tab = 'map';
    this._buildDom();
  }

  _buildDom() {
    const el = document.createElement('div');
    el.id = 'phone-menu';
    el.className = 'hidden';
    el.innerHTML = `
      <div class="phone-panel">
        <div class="phone-tabs">
          <button data-tab="map" class="phone-tab active"></button>
          <button data-tab="journal" class="phone-tab"></button>
          <button data-tab="items" class="phone-tab"></button>
          <button data-tab="save" class="phone-tab"></button>
          <button data-tab="settings" class="phone-tab"></button>
        </div>
        <div class="phone-body" id="phone-body"></div>
        <div class="phone-footer">
          <button id="phone-photo" class="phone-btn"></button>
          <button id="phone-close" class="phone-btn"></button>
        </div>
      </div>`;
    document.body.appendChild(el);
    this.el = el;
    this.body = el.querySelector('#phone-body');
    this.tabs = [...el.querySelectorAll('.phone-tab')];
    for (const t of this.tabs) {
      t.addEventListener('click', () => this.setTab(t.dataset.tab));
    }
    el.querySelector('#phone-close').addEventListener('click', () => this.close());
    el.querySelector('#phone-photo').addEventListener('click', () => { this.close(); this.onPhoto(); });
    this._applyLang();
  }

  _applyLang() {
    const t = (k) => this.i18n.t(k);
    for (const tab of this.tabs) tab.textContent = t(tab.dataset.tab);
    this.el.querySelector('#phone-photo').textContent = `📷 ${t('photoMode')}`;
    this.el.querySelector('#phone-close').textContent = t('close');
    this._render();
  }

  setTab(tab) {
    this.tab = tab;
    for (const el of this.tabs) el.classList.toggle('active', el.dataset.tab === tab);
    this._render();
  }

  open(tab = 'map') {
    this.el.classList.remove('hidden');
    this._applyLang();
    this.setTab(tab);
  }

  close() {
    this.el.classList.add('hidden');
    this.onQuit();
  }

  get openState() { return !this.el.classList.contains('hidden'); }

  _langText(obj) { return obj?.[this.i18n.lang] ?? obj?.en ?? ''; }

  _render() {
    if (this.tab === 'map') this._renderMap();
    else if (this.tab === 'journal') this._renderJournal();
    else if (this.tab === 'items') this._renderItems();
    else if (this.tab === 'save') this._renderSave();
    else this._renderSettings();
  }

  _renderMap() {
    this.body.innerHTML = '<canvas id="phone-map" width="560" height="560"></canvas>';
    const canvas = this.body.querySelector('#phone-map');
    const g = canvas.getContext('2d');
    const half = this.worldCfg.world.halfSize;
    const scale = MAP_SIZE / (half * 2);
    const px = (x) => (x + half) * scale;
    const pz = (z) => (z + half) * scale;
    // Zones.
    for (const z of this.worldCfg.zones) {
      const b = z.bounds;
      g.fillStyle = z.id === 'z1' ? '#3a6a4a' : '#2e3440';
      g.fillRect(px(b.minX), pz(b.minZ), (b.maxX - b.minX) * scale, (b.maxZ - b.minZ) * scale);
      g.strokeStyle = '#6b7280';
      g.strokeRect(px(b.minX), pz(b.minZ), (b.maxX - b.minX) * scale, (b.maxZ - b.minZ) * scale);
      g.fillStyle = '#e5e7eb';
      g.font = 'bold 15px sans-serif';
      g.fillText(this._langText({ en: z.name, bn: z.nameBn }), px(b.minX) + 6, pz(b.minZ) + 20);
    }
    // Roads.
    g.strokeStyle = '#9ca3af';
    g.lineWidth = 3;
    for (const r of this.worldCfg.roads) {
      g.beginPath();
      g.moveTo(px(r.points[0][0]), pz(r.points[0][1]));
      g.lineTo(px(r.points[1][0]), pz(r.points[1][1]));
      g.stroke();
    }
    // Locations.
    g.font = '12px sans-serif';
    for (const loc of this.worldCfg.locations) {
      g.fillStyle = loc.kind === 'landmark' ? '#facc15' : '#e5e7eb';
      g.beginPath();
      g.arc(px(loc.pos.x), pz(loc.pos.z), loc.kind === 'landmark' ? 5 : 3, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#d1d5db';
      g.fillText(this._langText(loc.name), px(loc.pos.x) + 7, pz(loc.pos.z) + 4);
    }
    // Route to the objective.
    const obj = this.engine.currentObjective();
    const player = this._player;
    if (obj?.targetLoc && player) {
      const target = this.worldCfg.locations.find((l) => l.id === obj.targetLoc);
      if (target) {
        const route = findRoute(this.roads, player, target.pos);
        if (route.length > 1) {
          g.strokeStyle = '#facc15';
          g.lineWidth = 3;
          g.setLineDash([8, 6]);
          g.beginPath();
          g.moveTo(px(player.x), pz(player.z));
          for (const p of route) g.lineTo(px(p.x), pz(p.z));
          g.stroke();
          g.setLineDash([]);
        }
        g.fillStyle = '#ef4444';
        g.beginPath();
        g.arc(px(target.pos.x), pz(target.pos.z), 8, 0, Math.PI * 2);
        g.fill();
      }
    }
    // Player arrow.
    if (player) {
      g.fillStyle = '#22c55e';
      g.save();
      g.translate(px(player.x), pz(player.z));
      g.rotate(player.yaw ?? 0);
      g.beginPath();
      g.moveTo(0, -10); g.lineTo(7, 8); g.lineTo(-7, 8); g.closePath();
      g.fill();
      g.restore();
    }
  }

  _renderJournal() {
    const entries = this.engine.journal();
    const t = (k) => this.i18n.t(k);
    if (!entries.length) {
      this.body.innerHTML = `<p>${t('noMissionsYet')}</p>`;
      return;
    }
    this.body.innerHTML = entries.map((e) => `
      <div class="journal-entry ${e.state}">
        <div class="journal-title">${this._langText(e.title)} <span class="journal-kind">${e.kind}</span></div>
        ${e.step ? `<div class="journal-step">${e.stepIndex + 1}/${e.stepCount} — ${this._langText(e.step.text)}</div>` : ''}
        ${e.hint ? `<div class="journal-hint">💡 ${t('hint')}: ${this._langText(e.step.text)}</div>` : ''}
        <div class="journal-state">${e.state}</div>
      </div>`).join('');
  }

  _renderItems() {
    const items = this.engine.itemList();
    const t = (k) => this.i18n.t(k);
    this.body.innerHTML = `
      <p><strong>${t('money')}:</strong> ৳${this.engine.money}</p>
      <p><strong>${t('carrying')}:</strong></p>
      ${items.length ? `<ul>${items.map((it) => `<li>${t(it.id)} × ${it.count}</li>`).join('')}</ul>` : `<p>${t('noItems')}</p>`}`;
  }

  _renderSave() {
    const t = (k, vars) => this.i18n.t(k, vars);
    this.body.innerHTML = `
      <div id="save-slots"></div>
      <div class="save-actions">
        <button id="save-export" class="phone-btn">${t('exportSave')}</button>
        <button id="save-import" class="phone-btn">${t('importSave')}</button>
        <input type="file" id="save-import-file" accept=".json" class="hidden">
      </div>`;
    const list = this.body.querySelector('#save-slots');
    this.save.listSlots().then((slots) => {
      list.innerHTML = [1, 2, 3].map((n) => `
        <div class="save-slot">
          <span>${t('saveSlot', { n })} — ${slots.includes(String(n)) ? '✓' : t('noSave')}</span>
          <button data-save="${n}" class="phone-btn">${t('save')}</button>
          <button data-load="${n}" class="phone-btn" ${slots.includes(String(n)) ? '' : 'disabled'}>${t('resume')}</button>
        </div>`).join('');
      list.querySelectorAll('[data-save]').forEach((b) => b.addEventListener('click', () => this._saveSlot(Number(b.dataset.save))));
      list.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => this._loadSlot(Number(b.dataset.load))));
    });
    this.body.querySelector('#save-export').addEventListener('click', () => this._export());
    const file = this.body.querySelector('#save-import-file');
    this.body.querySelector('#save-import').addEventListener('click', () => file.click());
    file.addEventListener('change', () => this._import(file));
  }

  async _saveSlot(n) {
    await this._onSave(n);
    this._renderSave();
  }

  async _loadSlot(n) {
    await this._onLoad(n);
    this.close();
  }

  async _export() {
    const json = await this.save.exportJSON('1');
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'shanti-nagar-save.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async _import(fileInput) {
    const file = fileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    await this.save.importJSON('1', text);
    await this._onLoad(1);
    this.close();
  }

  _renderSettings() {
    const t = (k) => this.i18n.t(k);
    this.body.innerHTML = `
      <div class="setting-row"><span>${t('language')}</span>
        <button id="set-lang" class="phone-btn">${this.i18n.lang === 'bn' ? 'বাংলা' : 'English'}</button></div>
      <div class="setting-row"><span>${t('quality')}</span>
        <select id="set-quality">
          <option value="low" ${this.quality.tierId === 'low' ? 'selected' : ''}>${t('qualityLow')}</option>
          <option value="med" ${this.quality.tierId === 'med' ? 'selected' : ''}>${t('qualityMed')}</option>
          <option value="high" ${this.quality.tierId === 'high' ? 'selected' : ''}>${t('qualityHigh')}</option>
        </select></div>
      <div class="setting-row"><span>${t('sound')}</span>
        <button id="set-sound" class="phone-btn">${t('soundOn')}</button></div>
      <div class="setting-row"><span>${t('relaxedMode')}</span>
        <button id="set-relaxed" class="phone-btn">${this.engine.relaxed ? '✓' : '○'}</button></div>
      <div class="setting-row"><span>${t('fpsCap')}</span>
        <button id="set-fps" class="phone-btn">${this._fpsCap ? '✓' : '○'}</button></div>
      <div class="setting-row"><span>${t('textSize')}</span>
        <button id="set-text" class="phone-btn">${document.body.classList.contains('large-text') ? t('textLarge') : t('textNormal')}</button></div>
      <div class="setting-row"><span>🎮 Test controls</span>
        <button id="set-controls-test" class="phone-btn">Open</button></div>`;
    this.body.querySelector('#set-lang').addEventListener('click', (e) => {
      this.i18n.setLang(this.i18n.lang === 'en' ? 'bn' : 'en');
      e.target.textContent = this.i18n.lang === 'bn' ? 'বাংলা' : 'English';
      this._applyLang();
    });
    this.body.querySelector('#set-quality').addEventListener('change', (e) => this.quality.setTier(e.target.value, 'user'));
    this.body.querySelector('#set-sound').addEventListener('click', (e) => {
      const muted = this._toggleMute();
      e.target.textContent = muted ? t('soundOff') : t('soundOn');
    });
    this.body.querySelector('#set-relaxed').addEventListener('click', (e) => {
      this.engine.relaxed = !this.engine.relaxed;
      e.target.textContent = this.engine.relaxed ? '✓' : '○';
    });
    this.body.querySelector('#set-fps').addEventListener('click', (e) => {
      this._fpsCap = !this._fpsCap;
      e.target.textContent = this._fpsCap ? '✓' : '○';
      this._onFpsCap?.(this._fpsCap);
    });
    this.body.querySelector('#set-text').addEventListener('click', (e) => {
      document.body.classList.toggle('large-text');
      e.target.textContent = document.body.classList.contains('large-text') ? t('textLarge') : t('textNormal');
    });
    this.body.querySelector('#set-controls-test').addEventListener('click', () => {
      this.close();
      this._onTestControls?.();
    });
  }

  /** main.js wires these three hooks. */
  set player(p) { this._player = p; }
  set onSave(fn) { this._onSave = fn; }
  set onLoad(fn) { this._onLoad = fn; }
  set onMuteToggle(fn) { this._toggleMute = fn; }
  set onFpsCap(fn) { this._onFpsCap = fn; }
  set onTestControls(fn) { this._onTestControls = fn; }
}
