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
  switch (type) {
    case 'pointerenter':
    case 'focus':
      return { type, id };
    case 'pointerleave':
      return owner?.type === 'pointerenter' && owner.id === id ? null : owner;
    case 'blur':
      return owner?.type === 'focus' && owner.id === id ? null : owner;
    case 'escape':
      return null;
    default:
      throw new TypeError('Unknown preview event');
  }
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
  return {
    scene,
    nodes: model.nodes,
    apply(event) {
      if (event.type !== 'escape' && !ids.has(event.id)) throw new TypeError('Unknown preview node');
      const previous = owner;
      owner = nextOwner(owner, event);
      return owner?.id !== previous?.id;
    },
    svg() {
      const preview = owner && paintConnections(model, owner.id, colors[colorScheme]);
      return renderFlowchart(model, scene, palette, { colorScheme, preview });
    },
  };
}

export function replayPreview({ source, colorScheme, reducedMotion, events }) {
  // Both motion preferences use the same immediate paint.
  if (typeof reducedMotion !== 'boolean' || !Array.isArray(events)) throw new TypeError('Invalid preview request');
  const preview = createPreview(source, colorScheme);
  if (!preview.scene) return preview;
  for (const event of events) preview.apply(event);
  return { status: 'ok', scene: preview.scene, svg: preview.svg(), targets: preview.nodes.map(node => node.id) };
}
