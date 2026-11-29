/**
 * Dialogue UI: text box with speaker name + coloured initial badge,
 * skippable (BRIEF section 8). Nodes are linear (next) or branching
 * (choices). Choice effects go through the mission engine. Emits
 * 'dialogue:closed' { id, choiceMade, reachedEnd } when the box closes:
 * choiceMade = the player clicked a choice button in this dialogue;
 * reachedEnd = a terminal node (no choices, no next) was shown, i.e.
 * the player read a linear dialogue to the end.
 */
import { bus } from '../core/events.js';

export class DialogueUI {
  /**
   * @param {object} opts { i18n, engine, npcs, onClose }
   */
  constructor(opts) {
    this.i18n = opts.i18n;
    this.engine = opts.engine;
    this.npcs = opts.npcs;
    this.onClose = opts.onClose || (() => {});
    this.def = null;
    this.node = null;
    this.speakerId = null;
    this._buildDom();
    bus.on('dialogue:start', ({ id }) => this.show(id));
  }

  _buildDom() {
    const el = document.createElement('div');
    el.id = 'dialogue-box';
    el.className = 'hidden';
    el.innerHTML = `
      <div class="dlg-badge" id="dlg-badge">R</div>
      <div class="dlg-body">
        <div class="dlg-name" id="dlg-name"></div>
        <div class="dlg-text" id="dlg-text"></div>
        <div class="dlg-choices" id="dlg-choices"></div>
      </div>
      <button id="dlg-close" class="dlg-close" aria-label="Close">✕</button>`;
    document.body.appendChild(el);
    this.el = el;
    this.badgeEl = el.querySelector('#dlg-badge');
    this.nameEl = el.querySelector('#dlg-name');
    this.textEl = el.querySelector('#dlg-text');
    this.choicesEl = el.querySelector('#dlg-choices');
    el.querySelector('#dlg-close').addEventListener('click', () => this.close());
  }

  /** Show a dialogue by id. */
  show(id) {
    const def = this.engine.dialogues.get(id);
    if (!def) { console.warn(`[dialogue] unknown id ${id}`); return; }
    this.def = def;
    this.speakerId = def.speaker;
    // P8 choice-step outcome: did the player pick a choice in this
    // dialogue, and did they reach a terminal node (read to the end)?
    // The close handler in main.js uses these to complete a choice
    // step whose dialogue has no choices at all (the tin-box letter).
    this._choiceMade = false;
    this._reachedEnd = false;
    this.el.classList.remove('hidden');
    this._showNode(def.nodes[0]);
    bus.emit('dialogue:opened', { id });
  }

  _langText(obj) {
    return obj?.[this.i18n.lang] ?? obj?.en ?? '';
  }

  _showNode(node) {
    if (!node) { this.close(); return; }
    this.node = node;
    const speaker = this.npcs?.get(node.speaker) || this.npcs?.get(this.speakerId);
    const name = speaker ? this._langText(speaker.def.name) : this._langText({ en: 'Someone', bn: 'কেউ' });
    this.nameEl.textContent = name;
    this.badgeEl.textContent = name.trim().charAt(0).toUpperCase();
    this.badgeEl.style.background = this._colourFor(node.speaker || this.speakerId);
    this.textEl.textContent = this._langText(node.text);
    this.choicesEl.innerHTML = '';
    if (node.choices?.length) {
      for (const c of node.choices) {
        const b = document.createElement('button');
        b.className = 'dlg-choice';
        b.textContent = this._langText(c.text);
        b.addEventListener('click', () => {
          this._choiceMade = true;
          this.engine.applyEffects(c.effects || []);
          // P8: a choice only completes its step when marked correct
          // in the dialogue JSON (correct: true). A wrong pick leaves
          // the step active for a retry.
          this.engine.onChoice(this.engine.activeMission()?.def.steps[this.engine.activeMission()?.step]?.id, c.correct === true);
          if (c.next) {
            const next = this.def.nodes.find((n) => n.id === c.next);
            this._showNode(next);
          } else this.close();
        });
        this.choicesEl.appendChild(b);
      }
    } else if (node.next) {
      const b = document.createElement('button');
      b.className = 'dlg-choice dlg-continue';
      b.textContent = this.i18n.lang === 'bn' ? 'চালিয়ে যান →' : 'Continue →';
      b.addEventListener('click', () => {
        this._showNode(this.def.nodes.find((n) => n.id === node.next));
      });
      this.choicesEl.appendChild(b);
    } else {
      // Terminal node: no choices, no next — the player read this
      // dialogue to the end (P8: completes a no-choice choice step,
      // e.g. the tin-box letter, when the box closes).
      this._reachedEnd = true;
      const b = document.createElement('button');
      b.className = 'dlg-choice dlg-continue';
      b.textContent = this.i18n.lang === 'bn' ? 'শেষ করুন' : 'Done';
      b.addEventListener('click', () => this.close());
      this.choicesEl.appendChild(b);
    }
  }

  _colourFor(id) {
    const palette = ['#1F6F3B', '#8A5A2B', '#3A6EA5', '#7A3A5A', '#5A7A3A', '#6A4A8A'];
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return palette[h % palette.length];
  }

  close() {
    if (!this.def) return;
    const id = this.def.id;
    const choiceMade = this._choiceMade === true;
    const reachedEnd = this._reachedEnd === true;
    this.def = null;
    this.el.classList.add('hidden');
    if (this.speakerId) this.npcs?.endTalk(this.speakerId);
    bus.emit('dialogue:closed', { id, choiceMade, reachedEnd });
    this.onClose(id);
  }

  get open() { return this.def !== null; }
}
