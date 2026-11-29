/**
 * "Test controls" screen (controls fix, 2026-11-28, Section 4).
 * Opened from Settings > "Test controls" or with ?controls=1.
 * Shows live input state so the user (or a tester) can report exactly
 * which control misbehaves, instead of guessing from symptoms:
 * live fingers, stick ring/knob, moveX/moveY/magnitude, sprint,
 * look dx/dy, yaw/pitch, button counters, event rate, reset counter +
 * REASON, a small cube to test stick/look, problem buttons, and a
 * "Copy report" button (answers + last 30 raw events + counters +
 * device info) to paste back into the chat.
 *
 * The panel sits at the top of the screen; the stick zone (left 45%)
 * and look area (right 55%) stay touchable below it, and the game
 * keeps running behind it (engine is NOT paused).
 */
const CSS = `
#controls-test { position: fixed; z-index: 28; left: 50%; top: calc(env(safe-area-inset-top, 0px) + 4px);
  transform: translateX(-50%); width: min(96vw, 680px); max-height: 46vh; overflow-y: auto;
  background: #101418f2; border: 2px solid #2e7d32; border-radius: 14px; padding: 10px 12px;
  font-size: 13px; line-height: 1.45; color: #fff; touch-action: none; }
#controls-test h2 { font-size: 15px; margin-bottom: 6px; }
#controls-test .ct-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; }
#controls-test .ct-grid b { color: #a5d6a7; }
#controls-test canvas { width: 100%; height: 110px; background: #1a2b1e; border-radius: 8px; margin: 6px 0; }
#controls-test .ct-problems { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
#controls-test .ct-problems button { min-height: 40px; padding: 6px 10px; border: 1px solid #777;
  border-radius: 8px; background: #263238; color: #fff; font-size: 12px; }
#controls-test .ct-problems button.on { background: #b71c1c; border-color: #ef5350; }
#controls-test .ct-actions { display: flex; gap: 8px; margin-top: 8px; }
#controls-test .ct-actions button { flex: 1; min-height: 48px; border: none; border-radius: 10px;
  background: #2e7d32; color: #fff; font-size: 14px; font-weight: 700; }
#controls-test .ct-actions button.secondary { background: #455a64; }
#controls-test textarea { width: 100%; height: 70px; margin-top: 8px; background: #263238;
  color: #fff; border: 1px solid #555; border-radius: 8px; padding: 6px; font-size: 12px; }
`;

const PROBLEMS = [
  ['stick-dead', 'Stick does not move me'],
  ['stick-drift', 'I keep moving after I let go'],
  ['look-jump', 'Look jumps / turns on its own'],
  ['look-slow', 'Look is too slow / too fast'],
  ['sprint-stuck', 'Sprint stays on after I let go'],
  ['btn-small', 'Buttons too small / hard to tap'],
  ['btn-late', 'Button acts late (on lift, not on press)'],
  ['multi-touch', 'Two fingers together break it'],
  ['menu-stuck', 'I keep moving after closing the menu'],
];

export class ControlsTest {
  /**
   * @param {import('../core/input.js').Input} input
   * @param {() => { x: number, z: number }} getPlayer position getter
   */
  constructor(input, getPlayer) {
    this.input = input;
    this.getPlayer = getPlayer;
    this._open = false;
    this._timer = null;
    this._problems = new Set();
    this._el = null;
    this._canvas = null;
    this._rows = null;
    this._copyNote = '';
  }

  get openState() { return this._open; }

  open() {
    if (this._open) return;
    this._open = true;
    if (!document.getElementById('controls-test-style')) {
      const style = document.createElement('style');
      style.id = 'controls-test-style';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    const el = document.createElement('div');
    el.id = 'controls-test';
    el.innerHTML = `
      <h2>🎮 Test controls — tap a problem below, then Copy report</h2>
      <canvas id="ct-cube" width="640" height="110"></canvas>
      <div class="ct-grid" id="ct-rows"></div>
      <div class="ct-problems" id="ct-problems"></div>
      <div class="ct-actions">
        <button id="ct-copy">Copy report</button>
        <button id="ct-reset" class="secondary">Reset counters</button>
        <button id="ct-close" class="secondary">Close</button>
      </div>
      <textarea id="ct-notes" placeholder="What happened? (optional — e.g. 'stick stuck after I opened the menu')"></textarea>`;
    document.body.appendChild(el);
    this._el = el;
    this._canvas = el.querySelector('#ct-cube');
    this._rows = el.querySelector('#ct-rows');
    const probs = el.querySelector('#ct-problems');
    for (const [id, label] of PROBLEMS) {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('click', () => {
        if (this._problems.has(id)) { this._problems.delete(id); b.classList.remove('on'); }
        else { this._problems.add(id); b.classList.add('on'); }
      });
      probs.appendChild(b);
    }
    el.querySelector('#ct-close').addEventListener('click', () => this.close());
    el.querySelector('#ct-reset').addEventListener('click', () => {
      this.input.counters.interact = 0;
      this.input.counters.sprint = 0;
      this.input.counters.menu = 0;
      this.input.counters.camera = 0;
      this._problems.clear();
      probs.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
    });
    el.querySelector('#ct-copy').addEventListener('click', () => this._copyReport());
    this._timer = setInterval(() => this._tick(), 100);
    this._tick();
  }

  close() {
    if (!this._open) return;
    this._open = false;
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    this._el?.remove();
    this._el = null;
  }

  _tick() {
    const d = this.input.getDiagnostics();
    const p = this.getPlayer();
    const fingers = d.pointers.map((pt) => `#${pt.id} ${pt.role} (${Math.round(pt.x)},${Math.round(pt.y)})`).join('  ') || 'none';
    this._rows.innerHTML = `
      <div>Fingers: <b>${fingers}</b></div><div>Event rate: <b>${d.eventRate}/s</b></div>
      <div>moveX: <b>${d.move.x.toFixed(2)}</b> moveY: <b>${d.move.y.toFixed(2)}</b></div>
      <div>Magnitude: <b>${d.magnitude.toFixed(2)}</b> (dead zone 0.12)</div>
      <div>Sprint: <b>${d.sprinting ? 'ON' : 'off'}</b></div>
      <div>Look: <b>${d.lookDeltaPx.x.toFixed(0)}px, ${d.lookDeltaPx.y.toFixed(0)}px</b></div>
      <div>Yaw: <b>${(d.yaw * 180 / Math.PI).toFixed(0)}°</b> Pitch: <b>${(d.pitch * 180 / Math.PI).toFixed(0)}°</b></div>
      <div>Player: <b>(${p.x.toFixed(1)}, ${p.z.toFixed(1)})</b></div>
      <div>Buttons: <b>talk ${d.counters.interact} · run ${d.counters.sprint} · menu ${d.counters.menu} · cam ${d.counters.camera}</b></div>
      <div>Resets: <b>${d.resets.count}</b> — last reason: <b>${d.resets.lastReason || 'none'}</b></div>
      <div>Reset history: <b>${d.resets.history.map((h) => h.reason).join(', ') || 'none'}</b></div>`;
    this._drawCube(d);
  }

  /** Small cube: moves with the stick, rotates with yaw/pitch. */
  _drawCube(d) {
    const ctx = this._canvas.getContext('2d');
    if (!ctx) return;
    const W = 640; const Hh = 110;
    ctx.clearRect(0, 0, W, Hh);
    // Horizon line tilts with pitch, shifts with yaw.
    ctx.strokeStyle = '#a5d6a7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const horizonY = Hh / 2 - d.pitch * 40;
    ctx.moveTo(0, horizonY);
    ctx.lineTo(W, horizonY);
    ctx.stroke();
    // Cube: centre moves with the stick vector, rotates with yaw.
    const cx = W / 2 + d.move.x * 120;
    const cy = Hh / 2 - d.move.y * 30;
    const s = 26;
    const a = d.yaw;
    const c = Math.cos(a); const sn = Math.sin(a);
    ctx.fillStyle = '#2e7d32';
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    const corners = [[-s, -s], [s, -s], [s, s], [-s, s]];
    corners.forEach(([x, y], i) => {
      const rx = x * c - y * sn + cx;
      const ry = x * sn + y * c + cy;
      if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '12px sans-serif';
    ctx.fillText(`cube follows stick (x ${d.move.x.toFixed(2)}, y ${d.move.y.toFixed(2)}) · turns with look`, 8, 14);
  }

  _reportText() {
    const d = this.input.getDiagnostics();
    const notes = this._el.querySelector('#ct-notes').value.trim();
    const lines = [
      'SHANTI NAGAR — controls test report',
      `Device: ${navigator.userAgent}`,
      `Screen: ${window.innerWidth}x${window.innerHeight} DPR ${window.devicePixelRatio} touch points ${navigator.maxTouchPoints}`,
      `Problems tapped: ${[...this._problems].join(', ') || 'none'}`,
      `Notes: ${notes || 'none'}`,
      `Counters: interact ${d.counters.interact}, sprint ${d.counters.sprint}, menu ${d.counters.menu}, camera ${d.counters.camera}`,
      `Resets: ${d.resets.count}, last reason: ${d.resets.lastReason || 'none'}`,
      `Reset history: ${d.resets.history.map((h) => `${h.reason}@${new Date(h.t).toLocaleTimeString()}`).join(', ') || 'none'}`,
      `Event rate: ${d.eventRate}/s, live fingers: ${d.pointers.length}`,
      'Last 30 raw events (t, type, pointerId, role, x, y):',
      ...d.log.map((e) => `  ${Math.round(e.t)} ${e.type} #${e.id} ${e.role} (${Math.round(e.x)},${Math.round(e.y)})`),
    ];
    return lines.join('\n');
  }

  async _copyReport() {
    const text = this._reportText();
    try {
      await navigator.clipboard.writeText(text);
      this._copyNote = 'Copied — paste it in the chat.';
    } catch {
      const ta = this._el.querySelector('#ct-notes');
      ta.value = text;
      ta.select();
      this._copyNote = 'Copy failed — the report is in the notes box; select it and copy.';
    }
    this._el.querySelector('#ct-copy').textContent = this._copyNote;
    setTimeout(() => {
      const b = this._el?.querySelector('#ct-copy');
      if (b) b.textContent = 'Copy report';
    }, 3000);
  }
}
