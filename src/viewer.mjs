import { createPreview } from './preview.mjs';

// Mount at the scene's native scale. Call detach() when disposing the viewer.
export function mountViewer(host, { source, colorScheme = 'light' }) {
  const preview = createPreview(source, colorScheme);
  if (!preview.scene) throw new SyntaxError(preview.diagnostics[0].message);
  const { scene, nodes } = preview;
  const document = host.ownerDocument;
  const window = document.defaultView;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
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
  const targets = new Map();
  let stopMotion;
  function paint() {
    stopMotion?.();
    const start = window.performance.now();
    const snapshot = preview.svg(motion.matches ? undefined : 0);
    const svg = parser.parseFromString(snapshot, 'image/svg+xml').documentElement;
    drawing.replaceChildren(svg);
    const circles = [...svg.querySelectorAll('circle[data-edge-source]')];
    if (!circles.length) return;

    // Keep the highlighted drawing and reuse the initial circles across cycles.
    let frame;
    let stopped = false;
    function tick(now) {
      if (stopped) return;
      const pulses = preview.pulses(Math.max(0, now - start));
      circles.forEach((circle, i) => {
        if (!pulses.length) return circle.remove();
        circle.setAttribute('cx', pulses[i].x);
        circle.setAttribute('cy', pulses[i].y);
        if (!circle.parentNode) svg.append(circle);
      });
      frame = window.requestAnimationFrame(tick);
    }
    stopMotion = () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      stopMotion = undefined;
    };
    frame = window.requestAnimationFrame(tick);
  }
  function apply(event) {
    const previous = preview.pinned;
    if (!preview.apply(event)) return;
    targets.get(previous)?.setAttribute('aria-pressed', 'false');
    targets.get(preview.pinned)?.setAttribute('aria-pressed', 'true');
    paint();
  }
  paint();

  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  nodes.forEach(({ id, label }, index) => {
    const { x, y, width, height } = scene.nodes[index];
    const target = document.createElement('button');
    targets.set(id, target);
    target.type = 'button';
    target.dataset.targetId = id;
    target.setAttribute('aria-pressed', 'false');
    target.setAttribute('aria-label', label);
    Object.assign(target.style, {
      position: 'absolute', left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`,
      background: 'transparent', border: 'none', padding: '0', outlineOffset: '3px',
    });
    for (const type of ['pointerenter', 'pointerleave', 'focus', 'blur']) {
      target.addEventListener(type, () => apply({ type, id }), options);
    }
    // A native button produces one click for mouse, touch or Enter.
    target.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.repeat) event.preventDefault();
    }, options);
    target.addEventListener('click', event => {
      if (event.button === 0) apply({ type: 'click', id });
    }, options);
    layer.append(target);
  });
  drawing.addEventListener('click', event => {
    if (event.button === 0) apply({ type: 'canvas' });
  }, options);
  motion.addEventListener('change', paint, options);
  host.append(wrapper);
  // Pointer entry can own the view while keyboard focus is outside the diagram.
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') apply({ type: 'escape' });
  }, options);
  return {
    scene,
    detach() {
      listeners.abort();
      stopMotion?.();
      wrapper.remove();
    },
  };
}
