/**
 * Collision: per-chunk 2D grid, capsule-vs-grid sliding (BRIEF 5.4).
 * Pure functions with no Three.js dependency, so this module runs in
 * Node for the walk bot and validate-world (BRIEF 11).
 *
 * A grid covers one 128 m chunk with 4 m cells (32 x 32). A cell value of
 * 1 is solid, 0 is walkable. The player is a circle (capsule seen from
 * above) of radius r; movement slides along walls axis by axis.
 */

/** Cell size in metres. */
export const CELL = 4;

/**
 * Create an empty (all walkable) grid.
 * @param {number} [cellsPerSide] default 32 (128 m / 4 m)
 * @returns {{ cells: Uint8Array, size: number }}
 */
export function createGrid(cellsPerSide = 32) {
  return { cells: new Uint8Array(cellsPerSide * cellsPerSide), size: cellsPerSide };
}

/**
 * Mark a world-space axis-aligned rectangle solid in the grid.
 * @param {{ cells: Uint8Array, size: number }} grid
 * @param {number} originX world x of the grid's (0,0) cell corner
 * @param {number} originZ world z of the grid's (0,0) cell corner
 * @param {number} x0 world x of rect min corner
 * @param {number} z0 world z of rect min corner
 * @param {number} x1 world x of rect max corner
 * @param {number} z1 world z of rect max corner
 */
export function markRectSolid(grid, originX, originZ, x0, z0, x1, z1) {
  const c0x = Math.max(0, Math.floor((x0 - originX) / CELL));
  const c0z = Math.max(0, Math.floor((z0 - originZ) / CELL));
  // Max cell: a rect edge exactly on a cell boundary must not claim the
  // next cell (ceil - 1), otherwise walls grow 1 cell too far.
  const c1x = Math.min(grid.size - 1, Math.ceil((x1 - originX) / CELL) - 1);
  const c1z = Math.min(grid.size - 1, Math.ceil((z1 - originZ) / CELL) - 1);
  for (let cz = c0z; cz <= c1z; cz++) {
    for (let cx = c0x; cx <= c1x; cx++) {
      grid.cells[cz * grid.size + cx] = 1;
    }
  }
}

/**
 * Is the world point inside a solid cell?
 * @param {{ cells: Uint8Array, size: number }} grid
 * @param {number} originX world x of the grid's (0,0) cell corner
 * @param {number} originZ world z of the grid's (0,0) cell corner
 * @param {number} x world x
 * @param {number} z world z
 * @returns {boolean}
 */
export function isSolidAt(grid, originX, originZ, x, z) {
  const cx = Math.floor((x - originX) / CELL);
  const cz = Math.floor((z - originZ) / CELL);
  if (cx < 0 || cz < 0 || cx >= grid.size || cz >= grid.size) return false;
  return grid.cells[cz * grid.size + cx] === 1;
}

/**
 * Move a circle (the player) and slide along solid cells.
 * Tries the full move, then X-only, then Z-only, so the player slides
 * along a wall instead of stopping dead.
 * @param {{ cells: Uint8Array, size: number }} grid
 * @param {number} originX world x of the grid's (0,0) cell corner
 * @param {number} originZ world z of the grid's (0,0) cell corner
 * @param {number} x current x
 * @param {number} z current z
 * @param {number} dx wanted x step
 * @param {number} dz wanted z step
 * @param {number} radius player radius in metres
 * @returns {{ x: number, z: number }} new position
 */
export function moveCircle(grid, originX, originZ, x, z, dx, dz, radius) {
  const blocked = (px, pz) => {
    // Sample the circle at 8 points around its edge.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (isSolidAt(grid, originX, originZ, px + Math.cos(a) * radius, pz + Math.sin(a) * radius)) {
        return true;
      }
    }
    return false;
  };
  // Subdivide large steps so a fast move cannot tunnel through a wall.
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / Math.max(radius / 2, 0.05)));
  const sx = dx / steps;
  const sz = dz / steps;
  let cx = x;
  let cz = z;
  for (let i = 0; i < steps; i++) {
    if (!blocked(cx + sx, cz + sz)) { cx += sx; cz += sz; }
    else if (!blocked(cx + sx, cz)) { cx += sx; }
    else if (!blocked(cx, cz + sz)) { cz += sz; }
    else break; // fully blocked this sub-step; stay put
  }
  return { x: cx, z: cz };
}

/**
 * Count solid cells (used by the debug panel / validator).
 * @param {{ cells: Uint8Array, size: number }} grid
 * @returns {number}
 */
export function countSolid(grid) {
  let n = 0;
  for (const v of grid.cells) if (v === 1) n++;
  return n;
}
