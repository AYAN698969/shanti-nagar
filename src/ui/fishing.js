/**
 * Fishing timing mini-game (m_z3_fishing): Jalil's rod at the ghat.
 * A marker sweeps a track; pull when it is inside the green zone.
 * Three rounds, catch twice to win. Win calls engine.onMinigame('win');
 * lose retries the step (toast, talk to Jalil again to reopen).
 * The marker runs on a DOM timer, so it keeps moving while the THREE
 * engine is paused — same pattern as the bargain panel.
 */
import { bus } from '../core/events.js';

const ROUNDS = 3;
const WIN_CATCHES = 2;
const ZONE_WIDTH = 22;

export class Fishing {
  /**
   * @param {object} opts { i18n, missions, engine } — engine is the
   * THREE engine (paused while the panel is open), missions is the
   * MissionEngine (onMinigame).
   */
  constructor(opts) {
    this.i18n = opts.i18n;
    this.missions = opts.missions;
    this.game = opts.engine;
    this.markerPos = 0;
    this.zoneStart = 40;
    this.zoneEnd = 62;
    this.round = 1;
    this.caught = 0;
    this.finished = false;
    this._dir = 1;
    this._timer = null;
    this._buildDom();
    bus.on('fishing:open', () => this.open());
  }

  _buildDom() {
    const el = document.createElement('div');
    el.id = 'fishing-box';
    el.className = 'hidden';
    el.innerHTML = `
      <div class="dlg-body">
        <div class="dlg-name" id="fishing-title"></div>
        <div class="dlg-text" id="fishing-hint"></div>
        <div class="dlg-text" id="fishing-round"></div>
        <div id="fishing-track" style="position:relative;height:26px;background:#263238;border-radius:13px;margin-top:12px;overflow:hidden">
          <div id="fishing-zone" style="position:absolute;top:0;bottom:0;background:#2e7d32"></div>
          <div id="fishing-marker" style="position:absolute;top:0;bottom:0;width:6px;background:#fff"></div>
        </div>
        <div class="dlg-choices"><button class="dlg-choice" id="fishing-pull"></button></div>
        <div class="dlg-text" id="fishing-result"></div>
        <div class="dlg-choices" id="fishing-done"></div>
      </div>`;
    document.body.appendChild(el);
    this.el = el;
    this.titleEl = el.querySelector('#fishing-title');
    this.hintEl = el.querySelector('#fishing-hint');
    this.roundEl = el.querySelector('#fishing-round');
    this.zoneEl = el.querySelector('#fishing-zone');
    this.markerEl = el.querySelector('#fishing-marker');
    this.pullBtn = el.querySelector('#fishing-pull');
    this.resultEl = el.querySelector('#fishing-result');
    this.doneEl = el.querySelector('#fishing-done');
    this.pullBtn.addEventListener('click', () => this._pull());
  }

  get openState() { return !this.el.classList.contains('hidden'); }

  /** True while the marker sits inside the green zone (test hook). */
  inZone() { return this.markerPos >= this.zoneStart && this.markerPos <= this.zoneEnd; }

  open() {
    this.round = 1;
    this.caught = 0;
    this.finished = false;
    this.resultEl.textContent = '';
    this.doneEl.innerHTML = '';
    this.pullBtn.disabled = false;
    this._newZone();
    this.el.classList.remove('hidden');
    if (this.game) this.game.paused = true;
    this._render();
    this._timer = setInterval(() => this._tick(), 40);
  }

  close() {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    this.el.classList.add('hidden');
    if (this.game) this.game.paused = false;
  }

  _newZone() {
    this.zoneStart = 20 + Math.random() * 55;
    this.zoneEnd = this.zoneStart + ZONE_WIDTH;
    this.markerPos = 0;
    this._dir = 1;
  }

  _tick() {
    if (this.finished) return;
    this.markerPos += this._dir * 2.2;
    if (this.markerPos >= 100) { this.markerPos = 100; this._dir = -1; }
    if (this.markerPos <= 0) { this.markerPos = 0; this._dir = 1; }
    this.markerEl.style.left = `${this.markerPos}%`;
  }

  _render() {
    const t = (k, v) => this.i18n.t(k, v);
    this.titleEl.textContent = t('fishingTitle');
    this.hintEl.textContent = t('fishingHint');
    this.roundEl.textContent = t('fishingRound', { n: this.round, total: ROUNDS, caught: this.caught });
    this.zoneEl.style.left = `${this.zoneStart}%`;
    this.zoneEl.style.width = `${ZONE_WIDTH}%`;
    this.pullBtn.textContent = t('fishingPull');
  }

  _pull() {
    if (this.finished) return;
    const hit = this.inZone();
    if (hit) {
      this.caught++;
      this.resultEl.textContent = this.i18n.t('fishingCaught');
    } else {
      this.resultEl.textContent = this.i18n.t('fishingMissed');
    }
    this.round++;
    if (this.round > ROUNDS) this._finish();
    else { this._newZone(); this._render(); }
  }

  _finish() {
    this.finished = true;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    const win = this.caught >= WIN_CATCHES;
    this.resultEl.textContent = this.i18n.t(win ? 'fishingWin' : 'fishingLose', { caught: this.caught });
    this.pullBtn.disabled = true;
    const b = document.createElement('button');
    b.className = 'dlg-choice dlg-continue';
    b.textContent = this.i18n.lang === 'bn' ? 'শেষ করুন' : 'Done';
    b.addEventListener('click', () => {
      this.close();
      this.missions.onMinigame(win ? 'win' : 'lose');
    });
    this.doneEl.appendChild(b);
  }
}
