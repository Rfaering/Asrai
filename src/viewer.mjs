import { createPreview } from './preview.mjs';

// Mount at the scene's native scale. Call detach() when disposing the viewer.
export function mountViewer(host, { source, colorScheme = 'light' }) {
  const preview = createPreview(source, colorScheme);
  if (!preview.scene) throw new SyntaxError(preview.diagnostics[0].message);
  const { scene, nodes } = preview;
  const document = host.ownerDocument;
  const wrapper = document.createElement('div');
  // Keep marker references local even when two diagrams share a page.
  const root = wrapper.attachShadow({ mode: 'open' });
  const layer = document.createElement('div');
  Object.assign(layer.style, {
    position: 'relative', width: `${scene.width}px`, height: `${scene.height}px`, colorScheme,
  });
  root.append(layer);

  // Replace only the drawing. Focus and hit testing stay on the original targets.
  const drawing = document.createElement('div');
  drawing.style.lineHeight = '0';
  layer.append(drawing);
  const parser = new DOMParser();
  function paint() {
    drawing.replaceChildren(parser.parseFromString(preview.svg(), 'image/svg+xml').documentElement);
  }
  paint();

  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  nodes.forEach(({ id, label }, index) => {
    const { x, y, width, height } = scene.nodes[index];
    const target = document.createElement('span');
    target.dataset.targetId = id;
    target.tabIndex = 0;
    target.setAttribute('role', 'img');
    target.setAttribute('aria-label', label);
    Object.assign(target.style, {
      position: 'absolute', left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`,
      outlineOffset: '3px',
    });
    for (const type of ['pointerenter', 'pointerleave', 'focus', 'blur']) {
      target.addEventListener(type, () => {
        if (preview.apply({ type, id })) paint();
      }, options);
    }
    layer.append(target);
  });
  host.append(wrapper);
  // Pointer entry can own the view while keyboard focus is outside the diagram.
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && preview.apply({ type: 'escape' })) paint();
  }, options);
  return {
    scene,
    detach() {
      listeners.abort();
      wrapper.remove();
    },
  };
}
