/**
 * Minimap: 2D canvas render of world data (BRIEF section 8).
 * North-up, zone names, location pins, route line. The full map reuses
 * the same draw routine at a larger size.
 */

/**
 * Draw the world onto a canvas.
 * @param {CanvasRenderingContext2D} g
 * @param {number} size canvas width/height in px (square)
 * @param {object} worldCfg parsed config/world.json
 * @param {{ x: number, z: number, yaw: number }} player
 * @param {object} [opts]
 * @param {string[]} [opts.route] location ids forming the route line
 * @param {boolean} [opts.labels] draw zone names
 */
export function drawMinimap(g, size, worldCfg, player, opts = {}) {
  const half = worldCfg.world.halfSize;
  const toPx = (x) => ((x + half) / (half * 2)) * size;
  const toPy = (z) => ((z + half) / (half * 2)) * size;

  g.clearRect(0, 0, size, size);
  // Background.
  g.fillStyle = '#20262b';
  g.fillRect(0, 0, size, size);

  // Zone fills.
  const zoneColors = { z1: '#3d5a45', z2: '#5a4a2e', z3: '#2e4a5a', z4: '#3d5a2e', z5: '#4a3d5a', z6: '#5a2e2e' };
  for (const zone of worldCfg.zones || []) {
    g.fillStyle = zoneColors[zone.id] || '#333';
    g.fillRect(
      toPx(zone.bounds.minX), toPy(zone.bounds.minZ),
      toPx(zone.bounds.maxX) - toPx(zone.bounds.minX),
      toPy(zone.bounds.maxZ) - toPy(zone.bounds.minZ)
    );
    if (opts.labels) {
      g.fillStyle = '#ffffffcc';
      g.font = `${Math.max(9, size / 22)}px sans-serif`;
      g.textAlign = 'center';
      g.fillText(
        zone.name,
        (toPx(zone.bounds.minX) + toPx(zone.bounds.maxX)) / 2,
        (toPy(zone.bounds.minZ) + toPy(zone.bounds.maxZ)) / 2
      );
    }
  }

  // Roads.
  g.strokeStyle = '#888888';
  g.lineWidth = Math.max(1, size / 160);
  for (const road of worldCfg.roads || []) {
    g.beginPath();
    road.points.forEach(([x, z], i) => {
      if (i === 0) g.moveTo(toPx(x), toPy(z));
      else g.lineTo(toPx(x), toPy(z));
    });
    g.stroke();
  }

  // Route line (through location ids, in order).
  if (opts.route && opts.route.length > 1) {
    const byId = new Map((worldCfg.locations || []).map((l) => [l.id, l]));
    g.strokeStyle = '#ffd23f';
    g.lineWidth = Math.max(2, size / 100);
    g.setLineDash([size / 30, size / 60]);
    g.beginPath();
    opts.route.forEach((id, i) => {
      const loc = byId.get(id);
      if (!loc) return;
      if (i === 0) g.moveTo(toPx(loc.pos.x), toPy(loc.pos.z));
      else g.lineTo(toPx(loc.pos.x), toPy(loc.pos.z));
    });
    g.stroke();
    g.setLineDash([]);
  }

  // Location pins.
  for (const loc of worldCfg.locations || []) {
    g.fillStyle = loc.kind === 'landmark' ? '#ffd23f' : loc.kind === 'stand' ? '#4fc3f7' : '#ffffff';
    g.beginPath();
    g.arc(toPx(loc.pos.x), toPy(loc.pos.z), Math.max(2, size / 120), 0, Math.PI * 2);
    g.fill();
  }

  // Player arrow (north-up: yaw 0 faces -Z, i.e. up on the map).
  const px = toPx(player.x);
  const py = toPy(player.z);
  g.save();
  g.translate(px, py);
  g.rotate(-player.yaw);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(0, -size / 22);
  g.lineTo(size / 36, size / 28);
  g.lineTo(-size / 36, size / 28);
  g.closePath();
  g.fill();
  g.restore();
}

export class Minimap {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} worldCfg parsed config/world.json
   */
  constructor(canvas, worldCfg) {
    this.canvas = canvas;
    this.worldCfg = worldCfg;
    this.g = canvas.getContext('2d');
    this.route = [];
  }

  /**
   * Set the route line (location ids in order).
   * @param {string[]} locationIds
   */
  setRoute(locationIds) { this.route = locationIds; }

  /**
   * Redraw with the current player position.
   * @param {{ x: number, z: number, yaw: number }} player
   */
  update(player) {
    const size = this.canvas.width;
    drawMinimap(this.g, size, this.worldCfg, player, { route: this.route });
  }
}
