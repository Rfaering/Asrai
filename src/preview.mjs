import { parseFlowchartDocument } from './flowchart.mjs';
import { layoutFlowchart } from './layout.mjs';
import { renderFlowchart } from './render.mjs';
import { indexConnections } from './trace.mjs';

const colors = {
  light: { focus: '#215f47', incoming: '#126183', outgoing: '#9b420c' },
  dark: { focus: '#d9fd79', incoming: '#7ed9ff', outgoing: '#ffb576' },
};

function paintConnections(model, { incoming, outgoing, result }, palette) {
  const dim = { dim: true };
  const input = { color: palette.incoming, width: 2.5, role: 'incoming' };
  const output = { color: palette.outgoing, width: 2.5, role: 'outgoing' };
  const nodes = new Map(model.nodes.map(node => [node.id, dim]));
  const edges = model.edges.map(({ source, target }, index) => {
    const enters = incoming?.edges.has(index);
    const leaves = outgoing?.edges.has(index);
    if (!enters && !leaves) return dim;
    if (result.direction === 'focus') {
      // In Focus the last incident edge sets a reciprocal neighbor's outline.
      if (enters) nodes.set(source, input);
      else nodes.set(target, output);
    }
    return enters && (!leaves || target === result.anchor) ? input : output;
  });
  if (result.direction !== 'focus') {
    for (const id of result.nodes) nodes.set(id, outgoing?.nodes.has(id) ? output : input);
  }
  nodes.set(result.anchor, { color: palette.focus, width: 4 });
  return { nodes, edges };
}

// Keep only the latest entry. Clearing it must never reactivate a previous input.
function nextOwner(owner, { type, id }) {
  if (type === 'escape' || type === 'canvas') return null;
  if (type === 'click' || type === 'tap' || type === 'enter') {
    return owner?.type === 'pin' && owner.id === id ? null : { type: 'pin', id };
  }
  switch (type) {
    case 'pointerenter':
    case 'focus':
      return owner?.type === 'pin' ? owner : { type, id };
    case 'pointerleave':
      return owner?.type === 'pointerenter' && owner.id === id ? null : owner;
    case 'blur':
      return owner?.type === 'focus' && owner.id === id ? null : owner;
    default:
      throw new TypeError('Unknown preview event');
  }
}

// Measure the same segments renderEdge draws, including the diagonal chords
// around each corner. Only measure highlighted routes, once per selection.
function measure({ source, target, points }, fill) {
  let length = 0;
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    distances.push(length);
  }
  return progress => {
    const distance = length * progress;
    const end = distances.findIndex(d => d >= distance);
    const a = points[Math.max(0, end - 1)], b = points[end];
    const t = end === 0 ? 0 : (distance - distances[end - 1]) / (distances[end] - distances[end - 1]);
    return { source, target, fill, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };
}

export function createPreview(source, colorScheme) {
  if (typeof source !== 'string') throw new TypeError('Preview source must be a string');
  if (!Object.hasOwn(colors, colorScheme)) throw new TypeError('Expected a light or dark preview');
  const parsed = parseFlowchartDocument(source);
  if (!parsed.model) return parsed;
  const { model, palette } = parsed;
  const scene = layoutFlowchart(model);
  const ids = new Set(model.nodes.map(node => node.id));
  const connections = indexConnections(model);
  let owner = null;
  let direction = 'focus';
  let selection = null;
  let preview;
  let routes = [];
  function pulses(elapsedMs) {
    const phase = elapsedMs % 2000;
    return phase <= 1600 ? routes.map(sample => sample(phase / 1600)) : [];
  }
  return {
    scene,
    nodes: model.nodes,
    pulses,
    get direction() { return direction; },
    get selection() { return selection; },
    get pinned() {
      return owner?.type === 'pin' ? owner.id : null;
    },
    apply(event) {
      if (event.type === 'view') {
        if (!['focus', 'upstream', 'downstream', 'both'].includes(event.direction)) throw new TypeError('Unknown view');
        if (event.direction === direction) return false;
        direction = event.direction;
      } else {
        if (event.type !== 'escape' && event.type !== 'canvas' && !ids.has(event.id)) throw new TypeError('Unknown preview node');
        const previous = owner;
        owner = nextOwner(owner, event);
        if (owner === previous) return false;
        if (owner?.id === previous?.id && owner?.type !== 'pin') return false;
      }
      const active = owner && connections(owner.id, owner.type === 'pin' ? direction : 'focus');
      selection = owner?.type === 'pin' ? active.result : null;
      preview = active && paintConnections(model, active, colors[colorScheme]);
      routes = [];
      if (owner?.type === 'pin') {
        preview.edges.forEach(({ color }, index) => {
          if (color) routes.push(measure(scene.edges[index], color));
        });
      }
      return true;
    },
    svg(elapsedMs) {
      return renderFlowchart(model, scene, palette, {
        colorScheme, preview, pulses: elapsedMs === undefined ? [] : pulses(elapsedMs),
      });
    },
  };
}

export function replayPreview({ operation, source, colorScheme, reducedMotion, events, elapsedMs }) {
  if (typeof reducedMotion !== 'boolean' || !Array.isArray(events)) throw new TypeError('Invalid preview request');
  const trace = operation === 'previewTrace';
  const pin = operation === 'previewPin' || trace;
  if (pin && (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0)) throw new TypeError('Invalid pin time');
  const preview = createPreview(source, colorScheme);
  if (!preview.scene) return preview;
  for (const event of events) {
    if (!trace && event.type === 'view') throw new TypeError('Unknown preview event');
    if (!pin && ['click', 'tap', 'enter', 'canvas'].includes(event.type)) throw new TypeError('Unknown preview event');
    preview.apply(event);
  }
  const svg = preview.svg(pin && !reducedMotion ? elapsedMs : undefined);
  const response = { status: 'ok', scene: preview.scene, svg, targets: preview.nodes.map(node => node.id) };
  if (trace) response.trace = preview.direction === 'focus' ? null : preview.selection;
  return response;
}
