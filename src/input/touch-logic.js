/**
 * touch-logic.js — pure math for the phone touch controls.
 * No DOM, no THREE, no imports: fully testable in Node
 * (tools/test-controls.mjs). All constants come from the controls-fix
 * design (Section 2 of the urgent brief, 2026-11-28).
 */

/** Stick radius in px (floating joystick ring). */
export const STICK_RADIUS = 64;
/** Dead zone as a fraction of full stick deflection (0.12, remapped). */
export const DEAD_ZONE = 0.12;
/** Look sensitivity: radians of yaw/pitch per px of drag. */
export const LOOK_SENS = 0.0040;
/** A gesture is a tap if it moves less than this (px) ... */
export const TAP_MAX_DIST = 10;
/** ... and lasts less than this (ms). */
export const TAP_MAX_MS = 250;
/** Pitch clamp: +-85 degrees, in radians. */
export const PITCH_LIMIT = (85 * Math.PI) / 180;

/**
 * Stick deflection -> normalised move vector.
 * Clamps to the ring, applies the dead zone with remap (so full
 * deflection is still magnitude 1), and guarantees magnitude <= 1
 * even on diagonals.
 * @param {number} dx px from the stick origin (right = +x)
 * @param {number} dy px from the stick origin (down = +y; up is forward)
 * @param {number} [radius] ring radius in px
 * @returns {{ x: number, y: number, magnitude: number }}
 *   x: strafe right (+), y: forward (+ when the stick is pushed up).
 */
export function stickVector(dx, dy, radius = STICK_RADIUS) {
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: 0, y: 0, magnitude: 0 };
  const clamped = Math.min(len, radius);
  const mag = clamped / radius;
  if (mag <= DEAD_ZONE) return { x: 0, y: 0, magnitude: 0 };
  const remapped = (mag - DEAD_ZONE) / (1 - DEAD_ZONE);
  const ux = dx / len;
  const uy = dy / len;
  // Screen y is down; forward is up, so negate y.
  return { x: ux * remapped, y: -uy * remapped, magnitude: remapped };
}

/**
 * Look delta between two pointer positions (px).
 * @returns {{ dx: number, dy: number }} right/down are positive.
 */
export function lookDelta(prevX, prevY, x, y) {
  return { dx: x - prevX, dy: y - prevY };
}

/**
 * Apply a look drag (px) to yaw/pitch.
 * Dragging right turns right (yaw decreases, the game's convention);
 * dragging up looks up (pitch increases). Pitch is clamped to +-85 deg.
 * @param {number} yaw current yaw (rad)
 * @param {number} pitch current pitch (rad)
 * @param {number} dxPx horizontal drag in px (right = +)
 * @param {number} dyPx vertical drag in px (down = +)
 * @param {{ sens?: number, invertY?: boolean }} [opts]
 * @returns {{ yaw: number, pitch: number }}
 */
export function applyLook(yaw, pitch, dxPx, dyPx, opts = {}) {
  const sens = opts.sens ?? LOOK_SENS;
  const newYaw = yaw - dxPx * sens;
  const pitchDelta = opts.invertY ? dyPx * sens : -dyPx * sens;
  const newPitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch + pitchDelta));
  return { yaw: newYaw, pitch: newPitch };
}

/**
 * Is this gesture a tap? (moved < 10px and lasted < 250ms)
 * @param {number} x0 start x, @param {number} y0 start y
 * @param {number} x1 end x, @param {number} y1 end y
 * @param {number} t0 start time (ms), @param {number} t1 end time (ms)
 */
export function isTap(x0, y0, x1, y1, t0, t1) {
  return Math.hypot(x1 - x0, y1 - y0) < TAP_MAX_DIST && t1 - t0 < TAP_MAX_MS;
}
