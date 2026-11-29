/**
 * Route finding on the road graph (config/world/roads.json).
 * Dijkstra over nodes; returns a list of { x, z } waypoints from the
 * nearest node to `from` to the nearest node to `to`. Pure JS, Node-safe.
 */

/**
 * @param {{nodes: {id:string,x:number,z:number}[], edges: [string,string][]}} graph
 * @param {{x:number,z:number}} from
 * @param {{x:number,z:number}} to
 * @returns {{x:number,z:number}[]}
 */
export function findRoute(graph, from, to) {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const adj = new Map();
  for (const [a, b] of graph.edges) {
    const na = nodes.get(a); const nb = nodes.get(b);
    if (!na || !nb) continue;
    const w = Math.hypot(na.x - nb.x, na.z - nb.z);
    (adj.get(a) || adj.set(a, []).get(a)).push([b, w]);
    (adj.get(b) || adj.set(b, []).get(b)).push([a, w]);
  }
  const nearest = (p) => {
    let best = null; let bd = Infinity;
    for (const n of nodes.values()) {
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  };
  const start = nearest(from);
  const goal = nearest(to);
  if (!start || !goal) return [];
  const dist = new Map([[start.id, 0]]);
  const prev = new Map();
  const done = new Set();
  while (true) {
    let cur = null; let cd = Infinity;
    for (const [id, d] of dist) {
      if (!done.has(id) && d < cd) { cd = d; cur = id; }
    }
    if (cur === null) break;
    if (cur === goal.id) break;
    done.add(cur);
    for (const [nb, w] of adj.get(cur) || []) {
      const nd = cd + w;
      if (nd < (dist.get(nb) ?? Infinity)) { dist.set(nb, nd); prev.set(nb, cur); }
    }
  }
  if (!dist.has(goal.id)) return [];
  const path = [];
  let cur = goal.id;
  while (cur) { path.unshift(nodes.get(cur)); cur = prev.get(cur); }
  return path.map((n) => ({ x: n.x, z: n.z }));
}
