/**
 * Street-cricket timing mini-game (m_z4_cricket, m_z4_cricket_practice):
 * Rashed bowls, the player bats. A marker sweeps a track; bat when it
 * is inside the green zone. Match: 6 balls, 4 hits to win. Practice:
 * 3 balls, 2 hits to win. Win calls engine.onMinigame('win'); lose
 * retries the step (toast, talk to Rashed again to reopen).
 * The marker runs on a DOM timer, so it keeps moving while the THREE
 * engine is paused — same pattern as the fishing panel.
 */
import { bus } from '../core/events.js';

const ZONE_WIDTH = 22;
const GAMES = {
  cricket_park: { balls: 6, need: 4 },
  cricket_practice: { balls: 3, need: 2 },
};

export class Cricket {
  /**
   * @param {object} opts { i18n, missions, engine } — engine is the
   * THREE engine (paused while the panel is open), missions is the
   * MissionEngine (onMinigame).
   */
  constructor(opts) {
    this.i18n = opts.i18n;
    this.missions = opts.missions;
    this.game = opts.engine;
    this.gameId = 'cricket_park';
    this.markerPos = 0;
    this.zoneStart = 40;
    this.zoneEnd = 62;
    this.ball = 1;
    this.hits = 0;
    this.finished = false;
    this._dir = 1;
    this._timer = null;
    this._buildDom();
    bus.on('cricket:open', ({ game } = {}) => this.open(game));
  }

  _buildDom() {
    const el = document.createElement('div');
    el.id = 'cricket-box';
    el.className = 'hidden';
    el.innerHTML = `
      <div class="dlg-body">
        <div class="dlg-name" id="cricket-title"></div>
        <div class="dlg-text" id="cricket-hint"></div>
        <div class="dlg-text" id="cricket-round"></div>
        <div id="cricket-track" style="position:relative;height:26px;background:#263238;border-radius:13px;margin-top:12px;overflow:hidden">
          <div id="cricket-zone" style="position:absolute;top:0;bottom:0;background:#2e7d32"></div>
          <div id="cricket-marker" style="position:absolute;top:0;bottom:0;width:6px;background:#fff"></div>
        </div>
        <div class="dlg-choices"><button class="dlg-choice" id="cricket-bat"></button></div>
        <div class="dlg-text" id="cricket-result"></div>
        <div class="dlg-choices" id="cricket-done"></div>
      </div>`;
    document.body.appendChild(el);
    this.el = el;
    this.titleEl = el.querySelector('#cricket-title');
    this.hintEl = el.querySelector('#cricket-hint');
    this.roundEl = el.querySelector('#cricket-round');
    this.zoneEl = el.querySelector('#cricket-zone');
    this.markerEl = el.querySelector('#cricket-marker');
    this.batBtn = el.querySelector('#cricket-bat');
    this.resultEl = el.querySelector('#cricket-result');
    this.doneEl = el.querySelector('#cricket-done');
    this.batBtn.addEventListener('click', () => this._bat());
  }

  get openState() { return !this.el.classList.contains('hidden'); }

  /** True while the marker sits inside the green zone (test hook). */
  inZone() { return this.markerPos >= this.zoneStart && this.markerPos <= this.zoneEnd; }

  get balls() { return (GAMES[this.gameId] || GAMES.cricket_park).balls; }
  get need() { return (GAMES[this.gameId] || GAMES.cricket_park).need; }

  open(gameId) {
    this.gameId = GAMES[gameId] ? gameId : 'cricket_park';
    this.ball = 1;
    this.hits = 0;
    this.finished = false;
    this.resultEl.textContent = '';
    this.doneEl.innerHTML = '';
    this.batBtn.disabled = false;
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
    this.titleEl.textContent = t('cricketTitle');
    this.hintEl.textContent = t('cricketHint');
    this.roundEl.textContent = t('cricketRound', { n: this.ball, total: this.balls, caught: this.hits });
    this.zoneEl.style.left = `${this.zoneStart}%`;
    this.zoneEl.style.width = `${ZONE_WIDTH}%`;
    this.batBtn.textContent = t('cricketBat');
  }

  _bat() {
    if (this.finished) return;
    const hit = this.inZone();
    if (hit) {
      this.hits++;
      this.resultEl.textContent = this.i18n.t('cricketCaught');
    } else {
      this.resultEl.textContent = this.i18n.t('cricketMissed');
    }
    this.ball++;
    if (this.ball > this.balls) this._finish();
    else { this._newZone(); this._render(); }
  }

  _finish() {
    this.finished = true;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    const win = this.hits >= this.need;
    this.resultEl.textContent = this.i18n.t(win ? 'cricketWin' : 'cricketLose', { caught: this.hits });
    this.batBtn.disabled = true;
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
