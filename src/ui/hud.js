/**
 * HUD: DOM/CSS overlay (BRIEF section 8). Crosshair, objective text,
 * taka display, time-block icon, round minimap, phone menu button,
 * Interact + Sprint buttons, joystick, start screen, debug panel
 * (?debug=1: teleport list, chunk-grid toggle, memory counters).
 */
import { bus } from '../core/events.js';
import { Minimap } from '../world/minimap.js';
import { TIME_BLOCKS } from '../world/sky.js';

export class HUD {
  /**
   * @param {object} worldCfg parsed config/world.json
   * @param {object} els DOM ids (see index.html)
   */
  constructor(worldCfg, els) {
    this.worldCfg = worldCfg;
    this.els = els;
    this.minimap = new Minimap(els.minimapCanvas, worldCfg);
    this.taka = 0;
    this.objective = '';
    this._debugVisible = false;

    // Menu button: owned by the input layer (pointerdown, controls fix).
    // hud.js no longer wires it — a 'click' listener here would fire
    // 'hud:menu' a second time after every tap.
    els.debugToggle?.addEventListener('click', () => {
      this._debugVisible = !this._debugVisible;
      els.debugPanel.classList.toggle('hidden', !this._debugVisible);
    });

    // Debug panel: teleport list built from config locations.
    if (els.teleportList) {
      for (const loc of worldCfg.locations || []) {
        const b = document.createElement('button');
        b.textContent = `${loc.name} (${loc.zone})`;
        b.addEventListener('click', () => bus.emit('debug:teleport', loc));
        els.teleportList.appendChild(b);
      }
    }
    els.gridToggle?.addEventListener('change', (e) => {
      bus.emit('debug:grid', e.target.checked);
    });
    els.timeBlockSelect?.addEventListener('change', (e) => {
      bus.emit('debug:timeblock', e.target.value);
    });
  }

  /** Show the start screen; resolves when the player taps Start. */
  waitForStart() {
    return new Promise((resolve) => {
      const start = () => {
        this.els.startScreen.classList.add('hidden');
        this.els.hud.classList.remove('hidden');
        resolve();
      };
      this.els.startBtn.addEventListener('click', start, { once: true });
    });
  }

  /** @param {number} amount taka to display */
  setTaka(amount) {
    this.taka = amount;
    this.els.takaEl.textContent = `৳${amount}`;
  }

  /** @param {string} text objective line */
  setObjective(text) {
    this.objective = text;
    this.els.objectiveEl.textContent = text;
  }

  /** @param {string} block time-block id */
  setTimeBlock(block) {
    const preset = TIME_BLOCKS[block];
    if (preset) this.els.timeEl.textContent = `${preset.icon} ${preset.label}`;
    if (this.els.timeBlockSelect) this.els.timeBlockSelect.value = block;
  }

  /** @param {string} text prompt under the crosshair (e.g. "E — Talk") */
  setPrompt(text) {
    this.els.promptEl.textContent = text || '';
    // An empty prompt must not render as a dark pill (P1 known issue 4:
    // the "tiny black oval" in the grocery shot was this empty element).
    this.els.promptEl.style.display = text ? '' : 'none';
  }

  /**
   * Update per frame: minimap + debug counters.
   * @param {{ x: number, z: number, yaw: number }} player
   * @param {object} [debug] counters shown when ?debug=1
   */
  update(player, debug) {
    this.minimap.update(player);
    if (debug && this.els.debugPanel && !this.els.debugPanel.classList.contains('hidden')) {
      const info = debug.rendererInfo;
      this.els.debugStats.textContent =
        `tier: ${debug.tier}  res: ${debug.resolutionScale.toFixed(2)}\n` +
        `fps: ${debug.fps.toFixed(1)}  frame: ${debug.frameMs.toFixed(1)} ms\n` +
        `draw calls: ${info ? info.render.calls : '-'}  triangles: ${info ? info.render.triangles : '-'}\n` +
        `geometries: ${info ? info.memory.geometries : '-'}  textures: ${info ? info.memory.textures : '-'}\n` +
        `chunks: ${debug.chunks.loaded} loaded (${debug.chunks.loads} loads, ${debug.chunks.unloads} unloads)\n` +
        `longest chunk task: ${debug.chunks.longestTaskMs} ms  last tick: ${debug.chunks.lastTickMs} ms\n` +
        `JS heap: ${debug.jsHeapMB ? debug.jsHeapMB.toFixed(1) + ' MB' : 'n/a'}\n` +
        `player: (${player.x.toFixed(1)}, ${player.z.toFixed(1)}) yaw ${player.yaw.toFixed(2)}`;
    }
  }

  /** Show the debug panel (called when ?debug=1). */
  showDebug() {
    this.els.debugPanel.classList.remove('hidden');
    this._debugVisible = true;
  }
}
