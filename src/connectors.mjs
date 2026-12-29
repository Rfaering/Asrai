// Opposing links share a physical side. Sort its ports by the lanes they
// lead to, keeping source order for parallel links in either direction.
export function assignPorts(edges, routes, positions, rounded) {
  const sides = new Map();
  const through = new Map();
  function port(node, peer, lane) {
    const key = node + (peer.along > positions.get(node).along ? '+' : '-');
    const side = sides.get(key) ?? { node, ports: [], limit: rounded.has(node) ? 14 : 15 };
    sides.set(key, side);
    const end = { lane, side };
    side.ports.push(end);
    return end;
  }
  const links = [];
  for (const [i, { source, target }] of edges.entries()) {
    const from = positions.get(source);
    const to = positions.get(target);
    if (from.along === to.along || (rounded.has(source) && rounded.has(target))) continue;
    const change = to.column - from.column;
    // A bypass leaves by the gap below the source row before turning back.
    const bypass = Math.abs(to.rank - from.rank) > 1 && !routes[i].clearSpan;
    const start = port(source, to, bypass ? 0.5 : change);
    const end = port(target, from, bypass ? 0.5 - change : -change);
    if (start.lane === 0) {
      start.side.peer = end.side;
      end.side.peer = start.side;
    }
    links.push({ start, end, step: Math.sign(to.along - from.along), route: routes[i] });
  }
  // Align a single through lane across both sides of the node. Leave room
  // for the widest fan inside the straight part of a step's soft corners.
  for (const side of sides.values()) {
    const { ports, node } = side;
    ports.sort((a, b) => a.lane - b.lane);
    const direct = ports.filter(p => p.lane === 0);
    // Center on the entire straight bundle. A single through lane can
    // also align with its continuation on the far side of the node.
    const middle = (direct.length - 1) / 2;
    side.anchor = direct.length ? ports.indexOf(direct[0]) + middle : (ports.length - 1) / 2;
    const fan = { above: side.anchor, below: ports.length - side.anchor - 1 };
    if (direct.length === 1) {
      const shared = through.get(node) ?? fan;
      shared.above = Math.max(shared.above, fan.above);
      shared.below = Math.max(shared.below, fan.below);
      through.set(node, shared);
      side.fan = shared;
    } else side.fan = fan;
  }
  for (const side of sides.values()) {
    // Reserve room for branches at BOTH ends before placing any ports.
    // The pair uses identical pitch and offset even for a return arrow.
    const { ports, anchor, peer = side, fan } = side;
    const limit = Math.min(side.limit, peer.limit);
    const above = Math.max(fan.above, peer.fan.above);
    const below = Math.max(fan.below, peer.fan.below);
    const pitch = Math.min(12, 2 * limit / Math.max(1, above + below));
    const offset = Math.max(above * pitch - limit, Math.min(0, limit - below * pitch));
    for (const [i, p] of ports.entries()) p.offset = offset + (i - anchor) * pitch;
  }
  for (const { start, end, step, route } of links) {
    route.startOffset = start.offset;
    route.endOffset = end.offset;
    if (start.lane !== 0) {
      // Turn the outer branches first so adjacent departures don't overprint.
      const fan = start.side.ports.length > 1 ? start : end;
      if (route.group.count === 1) route.bend = -step * Math.sign(start.lane) * fan.offset;
    }
  }
}

// Replace each orthogonal corner with a sampled quarter circle. The same
// points drive SVG and distance-based consumers, including the straight
// approach to each marker. Leave part of each leg between adjacent arcs.
export function roundCorners(points) {
  if (points.length === 2) return points;
  const result = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const { x, y } = points[i];
    const a = points[i - 1], b = points[i + 1];
    const before = Math.hypot(a.x - x, a.y - y);
    const after = Math.hypot(b.x - x, b.y - y);
    const radius = Math.min(32, before * 0.45, after * 0.45);
    if (!radius) continue;
    const ax = Math.sign(a.x - x) * radius, ay = Math.sign(a.y - y) * radius;
    const bx = Math.sign(b.x - x) * radius, by = Math.sign(b.y - y) * radius;
    result.push({ x: x + ax, y: y + ay });
    for (let j = 1; j < 8; j++) {
      const radians = j * Math.PI / 16;
      const u = 1 - Math.sin(radians), v = 1 - Math.cos(radians);
      result.push({ x: x + u * ax + v * bx, y: y + u * ay + v * by });
    }
    result.push({ x: x + bx, y: y + by });
  }
  result.push(points.at(-1));
  return result;
}
