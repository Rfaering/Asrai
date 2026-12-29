import { cylinderRims } from './cylinder.mjs';
import { documentWave } from './document.mjs';
import { hexagonInset } from './hexagon.mjs';

const nodeWidth = 96;
const nodeHeight = 48;
const margin = 16;
const gap = 48;
const maxPortOffset = 12;

function nodeBox({ id, label, shape }) {
  const labelWidth = label.length * 12 + 16;
  if (shape === 'doc') return { id, width: Math.max(nodeWidth, labelWidth), height: 60 };
  if (shape === 'hexagon') return { id, width: Math.max(nodeWidth, labelWidth + 2 * hexagonInset), height: nodeHeight };
  // Reserve room on each side for the subroutine's inset bars.
  if (shape === 'subroutine') return { id, width: Math.max(nodeWidth, labelWidth + 16), height: nodeHeight };
  if (shape === 'stadium') return { id, width: Math.max(nodeWidth, labelWidth), height: nodeHeight };
  if (shape === 'cylinder') return { id, width: Math.max(nodeWidth, labelWidth), height: 72 };
  if (shape === 'circle') {
    const diameter = Math.max(72, labelWidth);
    return { id, width: diameter, height: diameter };
  }
  return { id, width: nodeWidth, height: nodeHeight };
}

function* connectedComponents(nodes, edges) {
  const graph = new Map(nodes.map(({ id }) => [id, { id, incoming: [], outgoing: [] }]));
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

function placeNodes(nodes, edges, length, breadth, reversed) {
  const slots = new Map();
  let finalRank = 0;
  let nextComponent = 0;
  for (const component of connectedComponents(nodes, edges)) {
    const ranks = rankComponent(component);
    const layerWidths = [];
    let componentWidth = 0;
    // Within each rank, use component discovery order to assign columns.
    for (const node of component) {
      const rank = ranks.get(node);
      const column = layerWidths[rank] ?? 0;
      slots.set(node.id, { rank, column: nextComponent + column });
      layerWidths[rank] = column + 1;
      componentWidth = Math.max(componentWidth, column + 1);
      finalRank = Math.max(finalRank, rank);
    }
    nextComponent += componentWidth;
  }

  return new Map([...slots].map(([id, { rank, column }]) => [id, {
    along: margin + (reversed ? finalRank - rank : rank) * (length + gap),
    across: margin + column * (breadth + gap),
  }]));
}

function swapAxes({ along, across }) {
  return { along: across, across: along };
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

function routeBetween(from, to, length, breadth, offset, occupiedCells) {
  const forward = to.along > from.along;
  const step = forward ? 1 : -1;
  const start = {
    along: from.along + (forward ? length : 0),
    across: from.across + breadth / 2 + offset,
  };
  const end = {
    along: to.along + (forward ? 0 : length),
    across: to.across + breadth / 2 + offset,
  };
  const firstBend = start.along + step * gap / 2 + offset;

  // A two-rank arrow can go straight if the skipped cell is empty.
  if (occupiedCells && from.across === to.across && Math.abs(to.along - from.along) === 2 * (length + gap)
    && !occupiedCells.has(`${(from.along + to.along) / 2},${from.across}`)) return [start, end];

  if (Math.abs(end.along - start.along) === gap) {
    if (start.across === end.across) return [start, end];
    return [start, { along: firstBend, across: start.across }, { along: firstBend, across: end.across }, end];
  }

  // Use the spaces between node rows and ranks to bypass intervening nodes.
  const lastBend = end.along - step * gap / 2 + offset;
  const lane = from.across + breadth + gap / 2 + offset;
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
  return edges.map(({ source, target }) => {
    // Opposite directions share the same group so their routes take separate ports.
    const key = JSON.stringify(source < target ? [source, target] : [target, source]);
    const group = groups.get(key) ?? { count: 0 };
    groups.set(key, group);
    return { group, index: group.count++ };
  });
}

function placeSubgraphs(nodes, edges, subgraphs, horizontal, reversed, cellWidth, cellHeight) {
  const containers = new Map([[null, { children: [] }], ...subgraphs.map(group => [group.id, { ...group, children: [] }])]);
  const owners = new Map();
  for (const group of subgraphs) for (const id of group.nodeIds) owners.set(id, group.id);
  for (const node of nodes) containers.get(owners.get(node.id) ?? null).children.push({ id: node.id, width: cellWidth, height: cellHeight });
  for (const group of subgraphs) containers.get(group.parentId).children.push(containers.get(group.id));

  function measure(container) {
    const representatives = new Map();
    for (const child of container.children) {
      if (child.children) measure(child);
      for (const id of child.descendants ?? [child.id]) representatives.set(id, child.id);
    }
    container.descendants = [...representatives.keys()];
    const projected = edges.map(({ source, target, minSpan }) => ({
      source: representatives.get(source), target: representatives.get(target), minSpan,
    }))
      .filter(({ source, target }) => source !== undefined && target !== undefined && source !== target);
    const width = Math.max(...container.children.map(child => child.width));
    const height = Math.max(...container.children.map(child => child.height));
    const slots = placeNodes(container.children, projected, horizontal ? width : height, horizontal ? height : width, reversed);
    const padding = container.id === undefined ? 0 : 24;
    const title = container.id === undefined ? 0 : 32;
    let right = 0;
    let bottom = 0;
    for (const child of container.children) {
      const { along, across } = slots.get(child.id);
      child.x = (horizontal ? along : across) + padding;
      child.y = (horizontal ? across : along) + padding + title;
      right = Math.max(right, child.x + child.width);
      bottom = Math.max(bottom, child.y + child.height);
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
      } else positions.set(child.id, horizontal ? { along: childX, across: childY } : { along: childY, across: childX });
    }
  }
  place(root, 0, 0);
  return { positions, rectangles: subgraphs.map(({ id }) => rectangles.get(id)) };
}

export function layoutFlowchart({ direction, nodes, edges, subgraphs = [] }) {
  const horizontal = direction === 'LR' || direction === 'RL';
  const reversed = direction === 'RL' || direction === 'BT';
  const boxes = nodes.map(nodeBox);
  const cellWidth = Math.max(...boxes.map(box => box.width));
  const cellHeight = Math.max(...boxes.map(box => box.height));
  const length = horizontal ? cellWidth : cellHeight;
  const breadth = horizontal ? cellHeight : cellWidth;
  const grouped = subgraphs.length ? placeSubgraphs(nodes, edges, subgraphs, horizontal, reversed, cellWidth, cellHeight) : null;
  const positions = grouped?.positions ?? placeNodes(nodes, edges, length, breadth, reversed);
  // Only an ungrouped diagram has a single uniform rank grid.
  const occupiedCells = !grouped && edges.some(edge => edge.minSpan)
    ? new Set([...positions.values()].map(({ along, across }) => `${along},${across}`)) : null;
  const toPoint = ({ along, across }) => horizontal ? { x: along, y: across } : { x: across, y: along };

  // Keep scene arrays in model order so rendering can pair their entries directly.
  const sceneNodes = boxes.map(({ id, width, height }) => {
    const { x, y } = toPoint(positions.get(id));
    return { id, x: x + (cellWidth - width) / 2, y: y + (cellHeight - height) / 2, width, height };
  });
  const bounds = new Map(sceneNodes.map((node, i) => [node.id, { ...node, shape: nodes[i].shape }]));
  const groups = edgeGroups(edges);
  const sceneEdges = edges.map(({ source, target, minSpan }, edgeIndex) => {
    const from = positions.get(source);
    const to = positions.get(target);
    const { group: { count }, index } = groups[edgeIndex];
    const offset = maxPortOffset * (2 * (index + 0.5) / count - 1);
    let points;
    if (source === target) {
      const { x, y, width, height } = bounds.get(source);
      points = horizontal
        ? routeLoop({ along: x, across: y }, width, height, index, count)
        : routeLoop({ along: y, across: x }, height, width, index, count);
    } else if (from.along === to.along) {
      points = routeBetween(swapAxes(from), swapAxes(to), breadth, length, offset).map(swapAxes);
    } else {
      points = routeBetween(from, to, length, breadth, offset, minSpan === 2 ? occupiedCells : null);
    }
    const path = points.map(toPoint);
    attach(path[0], path[1], bounds.get(source));
    attach(path.at(-1), path.at(-2), bounds.get(target));
    return { source, target, points: path };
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
