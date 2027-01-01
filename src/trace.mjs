import { findRoutes } from './paths.mjs';

// Index the ordered graph once. A walk visits nodes only once, but keeps
// every traversed edge, including parallel lanes and returns to the anchor.
function walk(graph, anchor, direction, immediate) {
  const nodes = new Set([anchor]);
  const edges = new Set();
  for (const id of nodes) {
    for (const link of graph.get(id)[direction]) {
      edges.add(link.index);
      nodes.add(link.neighbor);
    }
    if (immediate) break;
  }
  nodes.delete(anchor);
  return { nodes, edges };
}

export function indexConnections(model) {
  const graph = new Map(model.nodes.map(({ id }) => [id, { incoming: [], outgoing: [] }]));
  model.edges.forEach(({ source, target, directed }, index) => {
    graph.get(source).outgoing.push({ index, neighbor: target, directed });
    graph.get(target).incoming.push({ index, neighbor: source, directed });
  });
  function trace(anchor, direction) {
    const immediate = direction === 'focus';
    const incoming = direction === 'downstream' ? null : walk(graph, anchor, 'incoming', immediate);
    const outgoing = direction === 'upstream' ? null : walk(graph, anchor, 'outgoing', immediate);
    // Merge only after both walks finish. Visiting a predecessor must never
    // cause us to follow its other departures.
    const nodes = [];
    for (const id of graph.keys()) {
      if (incoming?.nodes.has(id) || outgoing?.nodes.has(id)) nodes.push(id);
    }
    const edges = [];
    for (let index = 0; index < model.edges.length; index++) {
      if (incoming?.edges.has(index) || outgoing?.edges.has(index)) edges.push(index);
    }
    return { incoming, outgoing, result: { anchor, direction, nodes, edges } };
  }
  return { trace, paths: (anchor, endpoint) => findRoutes(graph, anchor, endpoint) };
}
