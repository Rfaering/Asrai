const nodeWidth = 96;
const nodeHeight = 48;
const margin = 16;
const gap = 48;
const maxPortOffset = 12;

function* connectedComponents(nodes, edges) {
  const graph = new Map(nodes.map(({ id }) => [id, { id, incoming: [], outgoing: [] }]));
  for (const { source, target } of edges) {
    if (source === target) continue;
    const from = graph.get(source);
    const to = graph.get(target);
    from.outgoing.push(to);
    to.incoming.push(from);
  }

  const visited = new Set();
  for (const first of graph.values()) {
    if (visited.has(first)) continue;
    visited.add(first);
    const component = [first];
    for (const { incoming, outgoing } of component) {
      for (const neighbor of [...incoming, ...outgoing]) {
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
    for (const target of node.outgoing) {
      if (!pending.has(target)) continue;
      ranks.set(target, Math.max(ranks.get(target), ranks.get(node) + 1));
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

function routeBetween(from, to, length, breadth, offset) {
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

export function layoutFlowchart({ direction, nodes, edges }) {
  const horizontal = direction === 'LR' || direction === 'RL';
  const reversed = direction === 'RL' || direction === 'BT';
  const length = horizontal ? nodeWidth : nodeHeight;
  const breadth = horizontal ? nodeHeight : nodeWidth;
  const positions = placeNodes(nodes, edges, length, breadth, reversed);
  const toPoint = ({ along, across }) => horizontal ? { x: along, y: across } : { x: across, y: along };

  // Keep scene arrays in model order so rendering can pair their entries directly.
  const sceneNodes = nodes.map(({ id }) => ({
    id, ...toPoint(positions.get(id)), width: nodeWidth, height: nodeHeight,
  }));
  const groups = edgeGroups(edges);
  const sceneEdges = edges.map(({ source, target }, edgeIndex) => {
    const from = positions.get(source);
    const to = positions.get(target);
    const { group: { count }, index } = groups[edgeIndex];
    const offset = maxPortOffset * (2 * (index + 0.5) / count - 1);
    let points;
    if (source === target) {
      points = routeLoop(from, length, breadth, index, count);
    } else if (from.along === to.along) {
      points = routeBetween(swapAxes(from), swapAxes(to), breadth, length, offset).map(swapAxes);
    } else {
      points = routeBetween(from, to, length, breadth, offset);
    }
    return { source, target, points: points.map(toPoint) };
  });

  let maxX = 0;
  let maxY = 0;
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
  return { width: maxX + margin, height: maxY + margin, nodes: sceneNodes, edges: sceneEdges };
}
