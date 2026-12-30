import { parseFlowchartDocument } from './flowchart.mjs';
import { layoutFlowchart } from './layout.mjs';
import { renderFlowchart } from './render.mjs';

const colors = {
  light: { focus: '#215f47', incoming: '#126183', outgoing: '#9b420c' },
  dark: { focus: '#d9fd79', incoming: '#7ed9ff', outgoing: '#ffb576' },
};

function paintConnections(model, id, palette) {
  const dim = { dim: true };
  const incoming = { color: palette.incoming, width: 2.5, role: 'incoming' };
  const outgoing = { color: palette.outgoing, width: 2.5, role: 'outgoing' };
  const nodes = new Map(model.nodes.map(node => [node.id, dim]));
  const edges = model.edges.map(({ source, target }) => {
    if (target === id) {
      nodes.set(source, incoming);
      return incoming;
    }
    if (source === id) {
      nodes.set(target, outgoing);
      return outgoing;
    }
    return dim;
  });
  nodes.set(id, { color: palette.focus, width: 4 });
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
// around each corner. Only measure incident routes, once per selection.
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
  let owner = null;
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
    get pinned() {
      return owner?.type === 'pin' ? owner.id : null;
    },
    apply(event) {
      if (event.type !== 'escape' && event.type !== 'canvas' && !ids.has(event.id)) throw new TypeError('Unknown preview node');
      const previous = owner;
      owner = nextOwner(owner, event);
      if (owner === previous) return false;
      if (owner?.id === previous?.id && owner?.type !== 'pin') return false;
      preview = owner && paintConnections(model, owner.id, colors[colorScheme]);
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
  const pin = operation === 'previewPin';
  if (pin && (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0)) throw new TypeError('Invalid pin time');
  const preview = createPreview(source, colorScheme);
  if (!preview.scene) return preview;
  for (const event of events) {
    if (!pin && ['click', 'tap', 'enter', 'canvas'].includes(event.type)) throw new TypeError('Unknown preview event');
    preview.apply(event);
  }
  const svg = preview.svg(pin && !reducedMotion ? elapsedMs : undefined);
  return { status: 'ok', scene: preview.scene, svg, targets: preview.nodes.map(node => node.id) };
}
