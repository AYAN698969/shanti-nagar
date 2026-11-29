/**
 * Bargain mini-game (m_z2_bargain, m_z3_fish_bargain): haggle over a
 * sari (Fatema, ask ৳500) or a rui fish (Amina, ask ৳400). Three rounds,
 * three offers each — the seller meets you halfway each round, but never
 * below their floor. Agree at or under the win price to win. Offering
 * far above the asking price pushes the price up, so two generous offers
 * lose the game. Win calls engine.onMinigame('win'); lose retries the
 * step (toast, talk to the seller again to reopen).
 */
import { bus } from '../core/events.js';

const ROUNDS = 3;
const GAMES = {
  bargain_fatema: {
    ask: 500, floor: 320, winAt: 350, offers: [150, 250, 400],
    titleKey: 'bargainTitle', askKey: 'bargainAsk', winKey: 'bargainWin', loseKey: 'bargainLose',
  },
  bargain_amina: {
    ask: 400, floor: 260, winAt: 300, offers: [120, 200, 300],
    titleKey: 'fishBargainTitle', askKey: 'fishBargainAsk', winKey: 'fishBargainWin', loseKey: 'fishBargainLose',
  },
};

export class Bargain {
  /**
   * @param {object} opts { i18n, missions, engine } — engine is the
   * THREE engine (paused while the panel is open), missions is the
   * MissionEngine (onMinigame).
   */
  constructor(opts) {
    this.i18n = opts.i18n;
    this.missions = opts.missions;
    this.game = opts.engine;
    this.cfg = GAMES.bargain_fatema;
    this.ask = this.cfg.ask;
    this.round = 1;
    this.finished = false;
    this._buildDom();
    bus.on('bargain:open', ({ game } = {}) => this.open(game));
  }

  _buildDom() {
    const el = document.createElement('div');
    el.id = 'bargain-box';
    el.className = 'hidden';
    el.innerHTML = `
      <div class="dlg-body">
        <div class="dlg-name" id="bargain-title"></div>
        <div class="dlg-text" id="bargain-ask"></div>
        <div class="dlg-text" id="bargain-round"></div>
        <div class="dlg-choices" id="bargain-offers"></div>
        <div class="dlg-text" id="bargain-result"></div>
        <div class="dlg-choices" id="bargain-done"></div>
      </div>`;
    document.body.appendChild(el);
    this.el = el;
    this.titleEl = el.querySelector('#bargain-title');
    this.askEl = el.querySelector('#bargain-ask');
    this.roundEl = el.querySelector('#bargain-round');
    this.offersEl = el.querySelector('#bargain-offers');
    this.resultEl = el.querySelector('#bargain-result');
    this.doneEl = el.querySelector('#bargain-done');
  }

  get openState() { return !this.el.classList.contains('hidden'); }

  open(game = 'bargain_fatema') {
    this.cfg = GAMES[game] || GAMES.bargain_fatema;
    this.ask = this.cfg.ask;
    this.round = 1;
    this.finished = false;
    this.resultEl.textContent = '';
    this.doneEl.innerHTML = '';
    this.el.classList.remove('hidden');
    if (this.game) this.game.paused = true;
    this._render();
  }

  close() {
    this.el.classList.add('hidden');
    if (this.game) this.game.paused = false;
  }

  _render() {
    const t = (k, v) => this.i18n.t(k, v);
    this.titleEl.textContent = t(this.cfg.titleKey);
    this.askEl.textContent = t(this.cfg.askKey, { price: this.ask });
    this.roundEl.textContent = t('bargainRound', { n: this.round, total: ROUNDS });
    this.offersEl.innerHTML = '';
    if (!this.finished) {
      for (const amount of this.cfg.offers) {
        const b = document.createElement('button');
        b.className = 'dlg-choice';
        b.textContent = `৳${amount}`;
        b.addEventListener('click', () => this._offer(amount));
        this.offersEl.appendChild(b);
      }
    }
  }

  _offer(amount) {
    if (this.finished) return;
    this.ask = Math.max(this.cfg.floor, Math.ceil((this.ask + amount) / 2));
    this.round++;
    if (this.round > ROUNDS) this._finish();
    else this._render();
  }

  _finish() {
    this.finished = true;
    const win = this.ask <= this.cfg.winAt;
    this.resultEl.textContent = this.i18n.t(win ? this.cfg.winKey : this.cfg.loseKey, { price: this.ask });
    this.offersEl.innerHTML = '';
    this._render();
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
