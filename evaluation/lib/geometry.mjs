const finite = value => typeof value === 'number' && Number.isFinite(value);
const tolerance = 0.01;
const overlap = (a, b) => a.x < b.x+b.width-tolerance && a.x+a.width > b.x+tolerance &&
  a.y < b.y+b.height-tolerance && a.y+a.height > b.y+tolerance;
const contains = (outer, inner) => inner.x >= outer.x-tolerance && inner.y >= outer.y-tolerance &&
  inner.x+inner.width <= outer.x+outer.width+tolerance && inner.y+inner.height <= outer.y+outer.height+tolerance;

function subgraphGeometryFailures(scene, model, nodes) {
  const expected = model.subgraphs ?? [];
  const groups = scene.subgraphs === undefined ? [] : scene.subgraphs;
  if (!Array.isArray(groups)) return ['invalid scene subgraphs'];
  const bounds = new Map(groups.map((group) => [group?.id, group]));
  if (groups.length !== expected.length || bounds.size !== groups.length || expected.some(({ id }) => !bounds.has(id))) {
    return ['scene subgraph coverage differs'];
  }
  if (!groups.length) return [];
  const canvas = { x: 0, y: 0, width: scene.width, height: scene.height };
  if (groups.some((group) => ![group.x, group.y, group.width, group.height].every(finite) ||
      group.width <= 0 || group.height <= 0 || !contains(canvas, group))) {
    return ['invalid subgraph bounds'];
  }

  const children = new Map([[null, []], ...expected.map(({ id }) => [id, []])]);
  const owners = new Map();
  for (const { id, parentId, nodeIds } of expected) {
    children.get(parentId).push({ isGroup: true, bounds: bounds.get(id) });
    for (const nodeId of nodeIds) owners.set(nodeId, id);
  }
  for (const [id, node] of nodes) children.get(owners.get(id) ?? null).push({ isGroup: false, bounds: node });

  const failures = [];
  for (const [parentId, siblings] of children) {
    if (parentId !== null && siblings.some((child) => !contains(bounds.get(parentId), child.bounds))) {
      failures.push('subgraph does not contain its members');
    }
    for (let i = 0; i < siblings.length; i++) {
      for (let j = i+1; j < siblings.length; j++) {
        const [a, b] = [siblings[i], siblings[j]];
        if ((a.isGroup || b.isGroup) && overlap(a.bounds, b.bounds)) failures.push('unrelated subgraph or node overlap');
      }
    }
  }
  return failures;
}

// Test the semantic silhouette independently of the product's routing code.
// The scene supplies only the box. Work in coordinates centered on that box.
export function containsPoint(shape, { width, height }, x, y) {
  const a = width / 2, b = height / 2;
  const dx = Math.abs(x), dy = Math.abs(y);
  if (dx > a || dy > b) return false;
  switch (shape) {
    case 'diamond': return dx / a + dy / b <= 1;
    case 'hexagon': return dx + 16 * dy / b <= a;
    case 'circle': return dx ** 2 + dy ** 2 <= a ** 2;
    case 'rounded':
    case 'stadium': {
      const r = shape === 'stadium' ? b : Math.min(10, a, b);
      return Math.hypot(Math.max(0, dx - a + r), Math.max(0, dy - b + r)) <= r;
    }
    case 'cylinder': {
      const ry = height / 8;
      return (dx / a) ** 2 + (Math.max(0, dy - b + ry) / ry) ** 2 <= 1;
    }
    case 'doc': {
      const u = x / a;
      return y <= b * (0.8 + 0.8 * u * (1 - Math.abs(u)));
    }
    default: return true; // Rectangle, subroutine frame or subgraph.
  }
}

function attached(shape, node, point) {
  if (shape === 'circle' && Math.abs(node.width - node.height) > tolerance) return false;
  const x = point.x - node.x - node.width / 2;
  const y = point.y - node.y - node.height / 2;
  const inside = containsPoint(shape, node, x, y);
  return [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) =>
    containsPoint(shape, node, x + dx, y + dy) !== inside);
}

export function geometryFailures(scene, model) {
  const failures = [];
  if (!scene || !finite(scene.width) || scene.width <= 0 || !finite(scene.height) || scene.height <= 0 || !Array.isArray(scene.nodes) || !Array.isArray(scene.edges)) return ['invalid scene'];
  const byId = new Map();
  const shapes = new Map(model.nodes.map(node => [node.id, node.shape]));
  for (const node of scene.nodes) {
    if (!node || ![node.x,node.y,node.width,node.height].every(finite) || node.width <= 0 || node.height <= 0) { failures.push('invalid node bounds'); continue; }
    if (byId.has(node.id)) failures.push('duplicate scene node');
    byId.set(node.id,node);
    if (node.x < 0 || node.y < 0 || node.x + node.width > scene.width + 0.01 || node.y + node.height > scene.height + 0.01) failures.push('node outside canvas');
  }
  if (JSON.stringify([...byId.keys()].sort()) !== JSON.stringify(model.nodes.map(n=>n.id).sort())) failures.push('scene node coverage differs');
  const nodes = [...byId.values()];
  for (let i=0;i<nodes.length;i++) for (let j=i+1;j<nodes.length;j++) {
    const a=nodes[i],b=nodes[j];
    if (overlap(a, b)) failures.push('node overlap');
  }
  failures.push(...subgraphGeometryFailures(scene, model, byId));
  const edgeKey = e => JSON.stringify([e?.source,e?.target]);
  if (JSON.stringify(scene.edges.map(edgeKey).sort()) !== JSON.stringify(model.edges.map(edgeKey).sort())) failures.push('scene edge coverage differs');
  for (const edge of scene.edges) {
    if (!Array.isArray(edge?.points) || edge.points.length < 2 || edge.points.some(p=>!p || !finite(p.x) || !finite(p.y))) { failures.push('invalid edge path'); continue; }
    if(edge.points.some(p=>p.x<0||p.y<0||p.x>scene.width||p.y>scene.height))failures.push('edge outside canvas');
    for (const [id,point] of [[edge.source,edge.points[0]],[edge.target,edge.points.at(-1)]]) {
      const groupSource = id === edge.source && model.edges.some(e =>
        e.groupSource && e.source === edge.source && e.target === edge.target);
      const node = groupSource ? scene.subgraphs?.find(group => group.id === id) : byId.get(id);
      if (!node) { failures.push('unknown edge endpoint'); continue; }
      if (!attached(groupSource ? 'rect' : shapes.get(id), node, point)) {
        failures.push('edge endpoint detached from node boundary: ' + id);
      }
    }
  }
  return [...new Set(failures)];
}
// Advisory proxy; readability still needs independent human review.
export function qualityMetrics(scene) {
  return { canvasArea: scene.width*scene.height, nodeDensity: scene.nodes.reduce((s,n)=>s+n.width*n.height,0)/(scene.width*scene.height), bends: scene.edges.reduce((s,e)=>s+Math.max(0,e.points.length-2),0) };
}
