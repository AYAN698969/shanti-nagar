/**
 * Tower config resolution (Stage 1 port).
 * The tower's floorplan.json stores Type-C as the string "mirror:A"
 * (Type-C is the mirror of Type-A across x = 0); the tower resolves it
 * in src/core/config.js loadConfigs(). Shanti Nagar loads the same JSON
 * files raw, so it must resolve the mirror before buildBuilding runs,
 * or collectZones() throws "flat.rooms is not iterable".
 * Logic is verbatim from ~/workspace/tower-game/src/core/config.js.
 */

function mirrorRect([x0, z0, x1, z1]) { return [-x1, z0, -x0, z1]; }
function mirrorEdge(e) { return e === 'E' ? 'W' : e === 'W' ? 'E' : e; }

/** Mirror a flat definition (rooms, doors, windows) across x = 0. */
export function mirrorFlat(flat) {
  const rooms = flat.rooms.map((r) => ({
    ...r,
    rects: r.rects.map(mirrorRect),
    openEdges: r.openEdges ? r.openEdges.map(mirrorEdge) : undefined,
  }));
  const doors = flat.doors.map((d) => ({
    ...d,
    edge: mirrorEdge(d.edge),
    // "at" is an x-coordinate on N/S edges (negate) and a z-coordinate on E/W edges (keep)
    at: d.edge === 'N' || d.edge === 'S' ? -d.at : d.at,
  }));
  const windows = (flat.windows || []).map((w) => ({
    ...w,
    edge: mirrorEdge(w.edge),
    at: w.edge === 'N' || w.edge === 'S' ? -w.at : w.at,
  }));
  return { rooms, doors, windows };
}

function mirrorFurniture(list) {
  return list.map((f) => ({ ...f, pos: [-f.pos[0], f.pos[1]], rotY: f.rotY == null ? f.rotY : -f.rotY }));
}

/**
 * Resolve "mirror:A" entries in the tower configs in place.
 * @param {object} floorplan parsed config/tower/floorplan.json
 * @param {object} furniture parsed config/tower/furniture.json
 */
export function resolveTowerConfigs(floorplan, furniture) {
  if (floorplan.flats.C === 'mirror:A') floorplan.flats.C = mirrorFlat(floorplan.flats.A);
  if (furniture.C === 'mirror:A') furniture.C = mirrorFurniture(furniture.A);
}
