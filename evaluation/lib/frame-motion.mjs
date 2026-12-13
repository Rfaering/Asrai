import { isDeepStrictEqual } from 'node:util';

const checkTolerance = 0.25;

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function colorBytes(hex) {
  return [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16)).concat(255).join(',');
}

export function sampledPaintMatches(drawing, id, actual, expected) {
  const opacity = drawing.nodeOpacities.find(node => node.id === id);
  return ['fill', 'stroke'].every(key => opacity?.[key] === 1 && actual?.[key] === colorBytes(expected[key]));
}

export function drawnCheckFailures(drawing, expected = {}) {
  if (drawing.drawnChecks.length !== Object.keys(expected).length) return ['drawn checks differ from expected node states'];
  const failures = [];
  const remaining = new Map(Object.entries(expected));
  for (const { id, length, points } of drawing.drawnChecks) {
    const progress = remaining.get(id);
    if (progress === undefined) {
      failures.push(`unexpected drawn check for ${id}`);
      continue;
    }
    remaining.delete(id);
    const node = drawing.scene.nodes.find(node => node.id === id);
    const cx = node.x + node.width / 2;
    const cy = node.y + node.height / 4 - 1.5;
    const prefix = progress * 10.25;
    const positions = [0, 0.25, 0.5, 0.75, 1].map(fraction => {
      const offset = fraction * prefix;
      return { x: cx - 5 + offset, y: cy + (offset <= 3.5 ? offset : 7 - offset) };
    });
    if (!Number.isFinite(length) || Math.abs(length - Math.SQRT2 * prefix) > checkTolerance ||
        positions.some((position, index) => !(distance(position, points[index]) <= checkTolerance))) {
      failures.push(`drawn check has the wrong geometry for ${id}`);
    }
  }
  return failures;
}

export function handoffMarkerFailures(drawing, scene, marker, actual, sameEdge) {
  const edges = drawing.scene.edges.filter(edge => edge.directed && sameEdge(edge));
  if (drawing.markers.length !== 1 || !sameEdge(actual) || edges.length !== 1) {
    return ['expected one handoff marker on the specified directed edge'];
  }
  const declared = scene.edges.find(sameEdge)?.points;
  if (marker.routed) {
    const { points, center: [x, y], radius } = marker.routed;
    const vertices = points.map(([x, y]) => ({ x, y }));
    const length = vertices.slice(1).reduce((sum, point, i) => sum + distance(point, vertices[i]), 0);
    const route = drawing.drawnRoute;
    if (!route || declared?.length !== vertices.length || Math.abs(route.length - length) > 0.25 ||
        vertices.some((point, i) => distance(point, declared[i]) > 0.25 || distance(point, route.points[i]) > 0.25)) {
      return ['routed handoff differs from its expected directed path'];
    }
    return ballFailures(actual, { x, y }, radius);
  }
  const [start, target] = edges[0].points;
  const length = target.x - start.x;
  const { nodes } = drawing.scene;
  const sourceNode = nodes.find(node => node.id === marker.source);
  const targetNode = nodes.find(node => node.id === marker.target);
  const drawnPath = drawing.edgePaths.find(sameEdge);
  if (!drawnPath?.straight || declared?.length !== 2 || length <= 0 || Math.abs(target.y - start.y) > 0.25 ||
      distance(start, declared[0]) > 0.25 || distance(target, declared[1]) > 0.25 ||
      distance(start, { x: sourceNode.x + sourceNode.width, y: sourceNode.y + sourceNode.height / 2 }) > 0.25 ||
      distance(target, { x: targetNode.x, y: targetNode.y + targetNode.height / 2 }) > 0.25) {
    return ['handoff marker needs a straight route between paired node ports'];
  }
  const { phase, eased } = marker.handoff;
  const travel = phase === 'travel';
  const offset = travel ? (length + 9) * eased : 9 * (eased - 1);
  const docked = Math.min(1, Math.max(0, (offset - length) / 9));
  const radius = 3.75 * (travel ? 1 - docked ** 2 : eased);
  return ballFailures(actual, { x: start.x + offset, y: start.y }, radius);
}

function ballFailures(actual, center, radius) {
  const failures = [];
  if (!(distance(actual, center) <= 0.25)) {
    failures.push('drawn handoff marker is outside its expected position');
  }
  if (!(actual.radius > 0) || Math.abs(actual.radius - radius) > 0.15) {
    failures.push('drawn handoff marker has the wrong circular radius');
  }
  if (!actual.opaque) failures.push('drawn handoff marker must have an opaque fill');
  if (!actual.aboveNodes) failures.push('drawn handoff marker must paint above the nodes');
  if (!actual.clearsLabels) failures.push('drawn handoff marker overlaps a node label');
  return failures;
}

export function highlightFailures(baseline, drawing, highlight) {
  const failures = [];
  const color = highlight && colorBytes(highlight.accent === 'amber' ? '#b45309' : '#15803d');
  let selected = 0;
  for (const [i, edge] of drawing.edgePaint.entries()) {
    if (!highlight || edge.source !== highlight.source || edge.target !== highlight.target) {
      if (!isDeepStrictEqual(edge, baseline.edgePaint[i])) failures.push('inactive route paint changed');
      continue;
    }
    selected++;
    if (!isDeepStrictEqual(edge.arrowGeometry, baseline.edgePaint[i].arrowGeometry)) {
      failures.push('highlighted arrow geometry changed');
    }
    if (edge.stroke !== color || edge.opacity !== 1 || edge.dash !== 'none' || Math.abs(edge.width - 2.5) > 0.01 ||
        !edge.arrows.length || edge.arrows.some(arrow => arrow.fill !== color || arrow.opacity !== 1)) {
      failures.push('highlighted shaft or arrow has the wrong paint');
    }
  }
  if (highlight && selected !== 1) failures.push('expected one highlighted route');
  if (highlight && drawing.markers.some(ball => ball.fill !== color)) failures.push('marker must match its highlighted route');
  return failures;
}
