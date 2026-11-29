/**
 * Tiny event bus. Modules talk through this, never through each other's
 * internals (BRIEF section 8).
 */

/** @typedef {(payload: unknown) => void} Handler */

export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Handler>>} */
    this._handlers = new Map();
  }

  /**
   * Subscribe to an event.
   * @param {string} name event name, e.g. "player:move"
   * @param {Handler} fn handler
   * @returns {() => void} unsubscribe function
   */
  on(name, fn) {
    if (!this._handlers.has(name)) this._handlers.set(name, new Set());
    this._handlers.get(name).add(fn);
    return () => this.off(name, fn);
  }

  /**
   * Subscribe once; auto-removes after the first emit.
   * @param {string} name event name
   * @param {Handler} fn handler
   * @returns {() => void} unsubscribe function
   */
  once(name, fn) {
    const off = this.on(name, (payload) => {
      off();
      fn(payload);
    });
    return off;
  }

  /**
   * Remove a handler.
   * @param {string} name event name
   * @param {Handler} fn handler
   */
  off(name, fn) {
    const set = this._handlers.get(name);
    if (set) set.delete(fn);
  }

  /**
   * Emit an event to all subscribers. A throwing handler is reported but
   * never blocks the other handlers.
   * @param {string} name event name
   * @param {unknown} [payload] data for handlers
   */
  emit(name, payload) {
    const set = this._handlers.get(name);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[events] handler for "${name}" threw:`, err);
      }
    }
  }

  /** Remove every handler (used by dispose). */
  dispose() {
    this._handlers.clear();
  }
}

/** Shared singleton bus. */
export const bus = new EventBus();
