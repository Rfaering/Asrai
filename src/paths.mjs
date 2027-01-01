export const pathLimit = 16;

function compareRoutes(a, b) {
  if (a.length !== b.length) return a.length - b.length;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

// Each fork must still lead to the endpoint *without* using the prefix.
// A single reverse walk rules out entire branches, including cycles whose
// only way out would revisit a step. Keep parallel departures distinct.
function departures(graph, id, endpoint, visited) {
  const choices = graph.get(id).outgoing.filter(link => link.directed && !visited.has(link.neighbor));
  if (choices.length < 2) return choices;
  const reachable = new Set([endpoint]);
  for (const step of reachable) {
    for (const { neighbor, directed } of graph.get(step).incoming) {
      if (directed && !visited.has(neighbor)) reachable.add(neighbor);
    }
  }
  return choices.filter(link => reachable.has(link.neighbor));
}

export function findRoutes(graph, anchor, endpoint) {
  const routes = [];
  const visited = new Set();
  const route = [];
  const stack = [];
  function push(id) {
    visited.add(id);
    stack.push({ id, choices: departures(graph, id, endpoint, visited) });
  }
  push(anchor);
  while (stack.length) {
    const { id, choices } = stack.at(-1);
    const next = choices.pop();
    if (!next) {
      stack.pop();
      visited.delete(id);
      route.pop();
    } else if (next.neighbor === endpoint) {
      if (routes.length === pathLimit) return null;
      routes.push([...route, next.index]);
    } else {
      route.push(next.index);
      push(next.neighbor);
    }
  }
  return routes.sort(compareRoutes);
}
