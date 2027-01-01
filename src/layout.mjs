import { cylinderRims } from './cylinder.mjs';
import { documentWave } from './document.mjs';
import { hexagonInset } from './hexagon.mjs';
import { nodeBox } from './node-size.mjs';
import { assignPorts, roundCorners } from './connectors.mjs';

const margin = 16;
const gap = 48;
const maxPortOffset = 12;

function* connectedComponents(nodes, edges) {
  const graph = new Map(nodes.map(({ id, width, height }) => [id, { id, width, height, incoming: [], outgoing: [] }]));
  for (const { source, target, minSpan = 1 } of edges) {
    if (source === target) continue;
    const from = graph.get(source);
    const to = graph.get(target);
    from.outgoing.push({ target: to, minSpan });
    to.incoming.push(from);
  }

  const visited = new Set();
  for (const first of graph.values()) {
    if (visited.has(first)) continue;
    visited.add(first);
    const component = [first];
    for (const { incoming, outgoing } of component) {
      for (const neighbor of [...incoming, ...outgoing.map(link => link.target)]) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        component.push(neighbor);
      }
    }
    yield component;
  }
}

function firstCycleNode(pending) {
  // Each pending node still has a pending predecessor when no node is ready.
  // Following predecessors must reach a cycle, even from a downstream node.
  let node = pending.keys().next().value;
  const visited = new Set();
  while (!visited.has(node)) {
    visited.add(node);
    node = node.incoming.find(predecessor => pending.has(predecessor));
  }
  return node;
}

function rankComponent(component) {
  const pending = new Map(component.map(node => [node, node.incoming.length]));
  const ranks = new Map(component.map(node => [node, 0]));
  const ready = component.filter(node => node.incoming.length === 0);
  let next = 0;
  while (pending.size) {
    const node = next < ready.length ? ready[next++] : firstCycleNode(pending);
    pending.delete(node);
    for (const { target, minSpan } of node.outgoing) {
      if (!pending.has(target)) continue;
      ranks.set(target, Math.max(ranks.get(target), ranks.get(node) + minSpan));
      const remaining = pending.get(target) - 1;
      pending.set(target, remaining);
      if (remaining === 0) ready.push(target);
    }
  }
  return ranks;
}

function offsets(sizes, reversed = false, spacing = gap) {
  let cursor = margin;
  const starts = [];
  for (let i = 0; i < sizes.length; i++) {
    const index = reversed ? sizes.length - 1 - i : i;
    starts[index] = cursor;
    // A longer arrow may skip an empty rank. Keep its extra gap.
    cursor += (sizes[index] ?? 0) + spacing;
  }
  return starts;
}

// A junction with several arrivals and departures can balance both fans.
// Work backwards, carrying the chosen through lane to the middle feeder.
// Keep ordinary forks fixed since the first branch can carry a straight move.
function balanceJunctions(layers, slots, firstColumn, columns) {
  const feeders = new Map();
  for (let rank = layers.length - 2; rank >= 0; rank--) {
    const layer = layers[rank];
    if (!layer) continue;
    let next = firstColumn;
    for (const [i, node] of layer.entries()) {
      const cell = slots.get(node.id);
      let preferred = feeders.get(node) ?? cell.column;
      if (node.incoming.length >= 3 && node.outgoing.length >= 3) {
        const branches = node.outgoing.map(link => slots.get(link.target.id))
          .filter(child => child.rank === rank + 1).sort((a, b) => a.column - b.column);
        if (branches.length >= 3) preferred = branches[Math.floor((branches.length - 1) / 2)].column;
      }
      const last = firstColumn + columns - (layer.length - i);
      const column = Math.min(last, Math.max(next, preferred));
      if (column !== cell.column) {
        const parents = node.incoming.filter(parent => slots.get(parent.id).rank === rank - 1)
          .sort((a, b) => slots.get(a.id).column - slots.get(b.id).column);
        const middle = parents[Math.floor(parents.length / 2)];
        if (middle?.outgoing.length === 1) feeders.set(middle, column);
      }
      cell.column = column;
      next = column + 1;
    }
  }
}

function placeNodes(nodes, edges, horizontal, reversed, rounded) {
  const slots = new Map();
  const breadths = [];
  for (const component of connectedComponents(nodes, edges)) {
    const ranks = rankComponent(component);
    const lengths = [];
    const layers = [];
    const firstColumn = breadths.length;
    let columns = 0;
    for (const node of component) {
      const rank = ranks.get(node);
      const layer = layers[rank] ??= [];
      node.compactColumn = firstColumn + layer.length;
      layer.push(node);
      columns = Math.max(columns, layer.length);
      lengths[rank] = Math.max(lengths[rank] ?? 0, horizontal ? node.width : node.height);
    }
    // Reserve room for two turns between branching ranks. Rounded handoffs
    // keep the same grid in ordinary exports and timestamped frames.
    const fixed = !rounded || component.some(node => rounded.has(node.id));
    const spacing = !fixed && columns > 1 ? 84 : gap;
    const along = offsets(lengths, reversed, spacing);
    for (const [rank, layer] of layers.entries()) {
      if (!layer) continue;
      let next = firstColumn;
      for (const [i, node] of layer.entries()) {
        // After a join, keep neighbors aligned with their predecessors where
        // possible. Preserve discovery order and the original column count.
        let preferred = Infinity;
        for (const parent of node.incoming) {
          if (ranks.get(parent) === rank - 1) preferred = Math.min(preferred, slots.get(parent.id).column);
        }
        const last = firstColumn + columns - (layer.length - i);
        const column = preferred === Infinity ? next : Math.min(last, Math.max(next, preferred));
        slots.set(node.id, { rank, column, along: along[rank], length: lengths[rank], spacing });
        next = column + 1;
      }
    }
    // A straight edge can carry an authored handoff. Keep the compact grid
    // if alignment would bend one, or change which cells a long link skips.
    const keepCompact = component.some(node => node.outgoing.some(({ target, minSpan }) =>
      minSpan > 1 || ranks.get(node) === ranks.get(target) ||
      (node.compactColumn === target.compactColumn && slots.get(node.id).column !== slots.get(target.id).column)));
    if (!fixed && !keepCompact) balanceJunctions(layers, slots, firstColumn, columns);
    for (const node of component) {
      const cell = slots.get(node.id);
      if (keepCompact) cell.column = node.compactColumn;
      breadths[cell.column] = Math.max(breadths[cell.column] ?? 0, horizontal ? node.height : node.width);
    }
  }
  const across = offsets(breadths);
  for (const cell of slots.values()) {
    cell.across = across[cell.column];
    cell.breadth = breadths[cell.column];
  }
  return slots;
}

function swapAxes({ along, across, length, breadth }) {
  return { along: across, across: along, length: breadth, breadth: length };
}

// Extend the orthogonal lane from the cell boundary to the actual node.
function attach(point, neighbor, node) {
  const vertical = point.x === neighbor.x;
  const axis = vertical ? 'y' : 'x';
  const half = vertical ? node.height / 2 : node.width / 2;
  const center = node[axis] + half;
  const offset = vertical ? point.x - node.x - node.width / 2 : point.y - node.y - node.height / 2;
  if (node.shape === 'doc' && vertical && point.y > center) {
    const { baseline, controlOffset } = documentWave(node);
    // Each control sits halfway across its segment, making x linear in t.
    const t = Math.abs(offset) / (node.width / 2);
    point.y = baseline + Math.sign(offset) * 2 * t * (1 - t) * controlOffset;
    return;
  }
  if (node.shape === 'cylinder' && vertical) {
    const { rx, ry, top, bottom } = cylinderRims(node);
    const rise = ry * Math.sqrt(1 - (offset / rx) ** 2);
    point.y = point.y < center ? top - rise : bottom + rise;
    return;
  }
  let reach = half;
  if (node.shape === 'diamond') {
    // Reach falls linearly from the facing vertex to zero at either side vertex.
    const across = vertical ? node.width / 2 : node.height / 2;
    reach *= 1 - Math.abs(offset) / across;
  } else if (node.shape === 'hexagon' && !vertical) {
    // Interpolate along the slope. Vertical lanes hit the flat span, since
    // even the outermost loop is inset by at least width / 6 (16 units).
    reach -= hexagonInset * Math.abs(offset) / (node.height / 2);
  } else if (node.shape === 'circle' || node.shape === 'stadium') {
    // The two semicircles share a center for circles. A stadium separates them
    // by a straight span, where vertical lanes meet the flat top or bottom.
    const radius = node.height / 2;
    const halfSpan = (node.width - node.height) / 2;
    const chordOffset = vertical ? Math.max(0, Math.abs(offset) - halfSpan) : offset;
    reach = (vertical ? 0 : halfSpan) + Math.sqrt(radius ** 2 - chordOffset ** 2);
  }
  point[axis] = center + Math.sign(point[axis] - center) * reach;
}

function routeBetween(from, to, { startOffset, endOffset, bend, clearSpan }) {
  const forward = to.along > from.along;
  const step = forward ? 1 : -1;
  const spacing = from.spacing ?? gap;
  const start = {
    along: from.along + (forward ? from.length : 0),
    across: from.across + from.breadth / 2 + startOffset,
  };
  const end = {
    along: to.along + (forward ? 0 : to.length),
    across: to.across + to.breadth / 2 + endOffset,
  };
  const firstBend = start.along + step * spacing / 2 + bend;

  if (clearSpan) return [start, end];

  if (Math.abs(end.along - start.along) === spacing) {
    if (start.across === end.across) return [start, end];
    return [start, { along: firstBend, across: start.across }, { along: firstBend, across: end.across }, end];
  }

  // Use the spaces between node rows and ranks to bypass intervening nodes.
  const lastBend = end.along - step * spacing / 2 + bend;
  const lane = from.across + from.breadth + gap / 2 + bend;
  return [
    start,
    { along: firstBend, across: start.across },
    { along: firstBend, across: lane },
    { along: lastBend, across: lane },
    { along: lastBend, across: end.across },
    end,
  ];
}

function routeLoop(node, length, breadth, index, count) {
  const side = node.across + breadth;
  const inset = length * (1 / 3 - index / (6 * count));
  const outside = side + gap * (1 / 2 + index / (3 * count));
  const start = node.along + inset;
  const end = node.along + length - inset;
  return [
    { along: start, across: side },
    { along: start, across: outside },
    { along: end, across: outside },
    { along: end, across: side },
  ];
}

function edgeGroups(edges) {
  const groups = new Map();
  const routes = edges.map(({ source, target }) => {
    // Opposite directions share the same group so their routes take separate ports.
    const key = JSON.stringify(source < target ? [source, target] : [target, source]);
    const group = groups.get(key) ?? { count: 0 };
    groups.set(key, group);
    return { group, index: group.count++ };
  });
  for (const route of routes) {
    const offset = maxPortOffset * (2 * (route.index + 0.5) / route.group.count - 1);
    route.startOffset = route.endOffset = route.bend = offset;
  }
  return routes;
}

function placeSubgraphs(boxes, edges, subgraphs, horizontal, reversed) {
  const containers = new Map([[null, { children: [] }], ...subgraphs.map(group => [group.id, { ...group, children: [] }])]);
  const owners = new Map();
  for (const group of subgraphs) for (const id of group.nodeIds) owners.set(id, group.id);
  for (const box of boxes) containers.get(owners.get(box.id) ?? null).children.push({ ...box });
  for (const group of subgraphs) containers.get(group.parentId).children.push(containers.get(group.id));

  function measure(container) {
    const representatives = new Map();
    for (const child of container.children) {
      if (child.children) measure(child);
      // An edge may name the child frame itself or any of its descendants.
      representatives.set(child.id, child.id);
      for (const id of child.descendants ?? []) representatives.set(id, child.id);
    }
    container.descendants = [...representatives.keys()];
    const projected = edges.map(({ source, target, minSpan }) => ({
      source: representatives.get(source), target: representatives.get(target), minSpan,
    }))
      .filter(({ source, target }) => source !== undefined && target !== undefined && source !== target);
    const slots = placeNodes(container.children, projected, horizontal, reversed);
    const padding = container.id === undefined ? 0 : 24;
    const title = container.id === undefined ? 0 : 32;
    let right = 0;
    let bottom = 0;
    for (const child of container.children) {
      const { along, across, length, breadth } = slots.get(child.id);
      child.cell = { length, breadth };
      child.x = (horizontal ? along : across) + padding;
      child.y = (horizontal ? across : along) + padding + title;
      right = Math.max(right, child.x + (horizontal ? length : breadth));
      bottom = Math.max(bottom, child.y + (horizontal ? breadth : length));
    }
    container.width = Math.max(right + padding + margin, container.id === undefined ? 0 : 96);
    container.height = bottom + padding + margin;
  }
  const root = containers.get(null);
  measure(root);
  const positions = new Map();
  const rectangles = new Map();
  function place(container, x, y) {
    for (const child of container.children) {
      const childX = x + child.x;
      const childY = y + child.y;
      if (child.children) {
        rectangles.set(child.id, { id: child.id, x: childX, y: childY, width: child.width, height: child.height });
        place(child, childX, childY);
      } else positions.set(child.id, {
        ...child.cell, along: horizontal ? childX : childY, across: horizontal ? childY : childX,
      });
    }
  }
  place(root, 0, 0);
  return { positions, rectangles: subgraphs.map(({ id }) => rectangles.get(id)) };
}

export function layoutFlowchart({ direction, nodes, edges, subgraphs = [] }) {
  const horizontal = direction === 'LR' || direction === 'RL';
  const reversed = direction === 'RL' || direction === 'BT';
  const boxes = nodes.map(nodeBox);
  const grouped = subgraphs.length ? placeSubgraphs(boxes, edges, subgraphs, horizontal, reversed) : null;
  const rounded = new Set(nodes.filter(node => node.shape === 'rounded').map(node => node.id));
  const positions = grouped?.positions ?? placeNodes(boxes, edges, horizontal, reversed, rounded);
  // Nested groups have independent column indices.
  const occupiedCells = !grouped && edges.some(edge => edge.minSpan)
    ? new Set([...positions.values()].map(({ rank, column }) => `${rank},${column}`)) : null;
  const toPoint = ({ along, across }) => horizontal ? { x: along, y: across } : { x: across, y: along };

  // Keep scene arrays in model order so rendering can pair their entries directly.
  const sceneNodes = boxes.map(({ id, width, height }) => {
    const cell = positions.get(id);
    const { x, y } = toPoint(cell);
    const cellWidth = horizontal ? cell.length : cell.breadth;
    const cellHeight = horizontal ? cell.breadth : cell.length;
    return { id, x: x + (cellWidth - width) / 2, y: y + (cellHeight - height) / 2, width, height };
  });
  const bounds = new Map(sceneNodes.map((node, i) => [node.id, { ...node, shape: nodes[i].shape }]));
  // A frame occupies its measured rectangle, even in a wider grid cell.
  for (const frame of grouped?.rectangles ?? []) {
    const { id, x, y, width, height } = frame;
    bounds.set(id, frame);
    const box = { along: x, across: y, length: width, breadth: height };
    positions.set(id, horizontal ? box : swapAxes(box));
  }
  const groups = edgeGroups(edges);
  // Allocate ports for a straight two-rank arrow only if the skipped cell is empty.
  if (occupiedCells) {
    for (const [i, { source, target, minSpan }] of edges.entries()) {
      if (minSpan !== 2) continue;
      const from = positions.get(source), to = positions.get(target);
      groups[i].clearSpan = from.column === to.column && Math.abs(to.rank - from.rank) === 2
        && !occupiedCells.has(`${(from.rank + to.rank) / 2},${from.column}`);
    }
  }
  if (!grouped) assignPorts(edges, groups, positions, rounded);
  const sceneEdges = edges.map(({ source, target }, edgeIndex) => {
    const from = positions.get(source);
    const to = positions.get(target);
    const route = groups[edgeIndex];
    const { group: { count }, index } = route;
    let points;
    if (source === target) {
      const { x, y, width, height } = bounds.get(source);
      points = horizontal
        ? routeLoop({ along: x, across: y }, width, height, index, count)
        : routeLoop({ along: y, across: x }, height, width, index, count);
    } else if (from.along === to.along) {
      points = routeBetween(swapAxes(from), swapAxes(to), route).map(swapAxes);
    } else {
      points = routeBetween(from, to, route);
    }
    const path = points.map(toPoint);
    attach(path[0], path[1], bounds.get(source));
    attach(path.at(-1), path.at(-2), bounds.get(target));
    const fixed = rounded.has(source) && rounded.has(target);
    return { source, target, points: fixed || grouped ? path : roundCorners(path) };
  });

  let maxX = 0;
  let maxY = 0;
  for (const rectangle of grouped?.rectangles ?? []) {
    maxX = Math.max(maxX, rectangle.x + rectangle.width);
    maxY = Math.max(maxY, rectangle.y + rectangle.height);
  }
  for (const node of sceneNodes) {
    maxX = Math.max(maxX, node.x + node.width);
    maxY = Math.max(maxY, node.y + node.height);
  }
  for (const { points } of sceneEdges) {
    for (const { x, y } of points) {
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return { width: maxX + margin, height: maxY + margin, nodes: sceneNodes, edges: sceneEdges,
    ...(grouped ? { subgraphs: grouped.rectangles } : {}) };
}
