/**
 * Save / load skeleton (BRIEF section 8).
 * IndexedDB first, localStorage fallback. Versioned schema (v1) with a
 * migration hook, 3 slots + one autosave slot, Export/Import JSON.
 * Stores: player position, time block, mission/step states, flags, items,
 * money, NPC states. Settings live in a separate store.
 */
import { bus } from './events.js';

export const SAVE_VERSION = 1;
const DB_NAME = 'shanti-nagar';
const STORE = 'saves';
const SETTINGS_STORE = 'settings';

/** @typedef {{ version: number, savedAt: number, player: object, timeBlock: string, money: number, flags: object, items: string[], missions: object, npcs: object }} SaveData */

function idbAvailable() {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function lsKey(slot) { return `shanti-nagar-save-${slot}`; }

export class SaveManager {
  constructor() {
    this._db = null;
    this._useIdb = idbAvailable();
  }

  /** Open (or create) the IndexedDB database. Falls back silently to localStorage. */
  async init() {
    if (!this._useIdb) {
      console.info('[save] IndexedDB unavailable; using localStorage fallback');
      return false;
    }
    try {
      this._db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
          if (!db.objectStoreNames.contains(SETTINGS_STORE)) db.createObjectStore(SETTINGS_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return true;
    } catch (err) {
      console.warn('[save] IndexedDB open failed, using localStorage:', err);
      this._useIdb = false;
      return false;
    }
  }

  /**
   * Build a fresh v1 save from live game state.
   * @param {object} state live state (player, timeBlock, money, flags, items, missions, npcs)
   * @returns {SaveData}
   */
  buildSave(state) {
    return {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      player: state.player || { x: 0, z: 0, yaw: 0 },
      timeBlock: state.timeBlock || 'morning',
      money: state.money ?? 0,
      flags: state.flags || {},
      items: state.items || [],
      missions: state.missions || {},
      npcs: state.npcs || {},
    };
  }

  /**
   * Save to a slot ("1" | "2" | "3" | "autosave").
   * @param {string} slot
   * @param {SaveData} data
   */
  async save(slot, data) {
    const record = { ...data, version: SAVE_VERSION };
    if (this._useIdb && this._db) {
      await new Promise((resolve, reject) => {
        const tx = this._db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(record, slot);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } else {
      localStorage.setItem(lsKey(slot), JSON.stringify(record));
    }
    bus.emit('save:saved', { slot, savedAt: record.savedAt });
  }

  /**
   * Load a slot. Runs the migration hook for older versions.
   * @param {string} slot
   * @returns {Promise<SaveData | null>}
   */
  async load(slot) {
    let record = null;
    if (this._useIdb && this._db) {
      record = await new Promise((resolve, reject) => {
        const tx = this._db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(slot);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } else {
      const raw = localStorage.getItem(lsKey(slot));
      record = raw ? JSON.parse(raw) : null;
    }
    if (!record) return null;
    return this.migrate(record);
  }

  /**
   * Migrate an older save to the current schema. v1 is the first version,
   * so this is the hook future versions will extend.
   * @param {object} record
   * @returns {SaveData}
   */
  migrate(record) {
    if (record.version === SAVE_VERSION) return record;
    // Future migrations go here, e.g. if (record.version === 1) {...}
    throw new Error(`[save] no migration path from save version ${record.version}`);
  }

  /** @returns {Promise<string[]>} slots that currently hold a save */
  async listSlots() {
    const slots = ['1', '2', '3', 'autosave'];
    const found = [];
    for (const s of slots) {
      if (await this.load(s)) found.push(s);
    }
    return found;
  }

  /**
   * Export a slot as a JSON string (for the Export button / file download).
   * @param {string} slot
   * @returns {Promise<string>}
   */
  async exportJSON(slot) {
    const data = await this.load(slot);
    if (!data) throw new Error(`[save] slot ${slot} is empty`);
    return JSON.stringify(data, null, 2);
  }

  /**
   * Import a JSON string into a slot (validates version first).
   * @param {string} slot
   * @param {string} json
   */
  async importJSON(slot, json) {
    const data = JSON.parse(json);
    if (typeof data.version !== 'number') throw new Error('[save] import is not a save file');
    const migrated = this.migrate(data);
    await this.save(slot, migrated);
  }

  /** Settings live separately from saves (BRIEF 8). */
  async saveSettings(settings) {
    if (this._useIdb && this._db) {
      await new Promise((resolve, reject) => {
        const tx = this._db.transaction(SETTINGS_STORE, 'readwrite');
        tx.objectStore(SETTINGS_STORE).put(settings, 'settings');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } else {
      localStorage.setItem('shanti-nagar-settings', JSON.stringify(settings));
    }
  }

  /** @returns {Promise<object>} stored settings or {} */
  async loadSettings() {
    if (this._useIdb && this._db) {
      return new Promise((resolve, reject) => {
        const tx = this._db.transaction(SETTINGS_STORE, 'readonly');
        const req = tx.objectStore(SETTINGS_STORE).get('settings');
        req.onsuccess = () => resolve(req.result || {});
        req.onerror = () => reject(req.error);
      });
    }
    try {
      return JSON.parse(localStorage.getItem('shanti-nagar-settings') || '{}');
    } catch {
      return {};
    }
  }

  /** Close the database connection. */
  dispose() {
    if (this._db) this._db.close();
    this._db = null;
  }
}
