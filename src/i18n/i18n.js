/**
 * i18n: UI strings in English + Bangla (BRIEF section 8).
 * Mission and dialogue text lives inline (en+bn) in the mission/dialogue
 * JSON files; this module covers HUD, menus, settings and prompts only.
 * A missing key is a test failure — t() logs a warning and returns the key.
 */
import { bus } from '../core/events.js';

export class I18n {
  /**
   * @param {object} strings { en: {...}, bn: {...} }
   * @param {string} [lang] 'en' (default) or 'bn'
   */
  constructor(strings, lang = 'en') {
    this.strings = strings;
    this.lang = strings[lang] ? lang : 'en';
  }

  /** @param {string} key @param {object} [vars] {name} replacements */
  t(key, vars) {
    const table = this.strings[this.lang] || {};
    let text = table[key];
    if (text === undefined) {
      console.warn(`[i18n] missing key: ${key} (${this.lang})`);
      text = (this.strings.en || {})[key] ?? key;
    }
    if (vars) {
      for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v));
    }
    return text;
  }

  /** Switch language ('en' | 'bn') and notify the UI. */
  setLang(lang) {
    if (!this.strings[lang]) return;
    this.lang = lang;
    bus.emit('i18n:changed', { lang });
  }
}

/**
 * Load both string tables.
 * @returns {Promise<{en: object, bn: object}>}
 */
export async function loadStrings() {
  const [en, bn] = await Promise.all([
    fetch('./config/strings/en.json').then((r) => { if (!r.ok) throw new Error(`en.json HTTP ${r.status}`); return r.json(); }),
    fetch('./config/strings/bn.json').then((r) => { if (!r.ok) throw new Error(`bn.json HTTP ${r.status}`); return r.json(); }),
  ]);
  return { en, bn };
}
