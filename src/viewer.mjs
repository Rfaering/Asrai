import { createPreview } from './preview.mjs';
import { pathLimit } from './paths.mjs';

function hops(route) {
  return `${route.length} hop${route.length === 1 ? '' : 's'}`;
}

function pathStatus({ anchor, endpoint, locked, routes, selected }, labels) {
  const from = labels.get(anchor);
  if (!endpoint) return `Choose an endpoint to compare paths from ${from}.`;
  const pair = `from ${from} to ${labels.get(endpoint)}`;
  const prefix = locked ? '' : 'Preview · ';
  if (!routes?.length) {
    const message = routes ? 'No path' : `More than ${pathLimit} paths`;
    return `${prefix}${message} ${pair}. Choose another endpoint.`;
  }
  const count = `${routes.length} path${routes.length === 1 ? '' : 's'}`;
  const summary = `${prefix}${count} ${pair}`;
  if (selected !== null) return `${summary} · Path ${selected} · ${hops(routes[selected - 1])}`;
  const lengths = [...new Set(routes.map(hops))];
  const each = routes.length > 1 && lengths.length === 1 ? ' each' : '';
  return `${summary} · All · ${lengths.join(', ')}${each}`;
}

function addControls(root, preview, colorScheme, apply, options) {
  const document = root.ownerDocument;
  const style = document.createElement('style');
  style.textContent = `
    .controls {
      box-sizing: border-box;
      max-width: 100%;
      padding: 12px 16px;
      background: light-dark(#f4f6ed, #10201c);
      color: light-dark(#17271f, #f2f7ef);
      font: 14px/1.5 system-ui, sans-serif;
      border-top: 1px solid light-dark(#c2cfc5, #40594e);
    }
    .choices { display: flex; flex-wrap: wrap; gap: 12px; }
    .choices [role=group]:not([hidden]) {
      display: flex;
      flex-wrap: wrap;
      padding: 3px;
      border-radius: 10px;
      background: light-dark(#e2eae0, #20352e);
    }
    .choices button {
      border: 0;
      border-radius: 8px;
      padding: 8px 10px;
      font: inherit;
      font-weight: 600;
      color: inherit;
      background: transparent;
      cursor: pointer;
    }
    .choices button:hover { text-decoration: underline; }
    .choices button:disabled { opacity: 0.55; cursor: default; text-decoration: none; }
    .choices button[aria-pressed=true] {
      background: light-dark(#215f47, #d9fd79);
      color: light-dark(white, #10201c);
    }
    .choices button:focus-visible { outline: 2px solid light-dark(#126183, #7ed9ff); outline-offset: 2px; }
    [role=status] { margin-top: 8px; overflow-wrap: anywhere; }
  `;
  const panel = document.createElement('div');
  panel.className = 'controls';
  panel.style.colorScheme = colorScheme;
  panel.style.width = `${Math.max(520, preview.scene.width)}px`;
  const choices = document.createElement('div');
  choices.className = 'choices';
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  panel.append(choices, status);
  root.append(style, panel);

  const buttons = new Map();
  function group(label, names) {
    const section = document.createElement('div');
    section.setAttribute('role', 'group');
    section.setAttribute('aria-label', label);
    for (const name of names) {
      const button = document.createElement('button');
      const view = name.toLowerCase();
      button.type = 'button';
      button.textContent = name;
      button.dataset.view = view;
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-pressed') === 'true') return;
        apply({ type: 'view', direction: view === 'trace' ? 'both' : view });
      }, options);
      buttons.set(view, button);
      section.append(button);
    }
    choices.append(section);
    return section;
  }
  group('View', ['Focus', 'Trace']);
  const directions = group('Trace direction', ['Upstream', 'Downstream', 'Both']);
  const compare = document.createElement('button');
  compare.type = 'button';
  compare.textContent = 'Compare paths';
  compare.dataset.view = 'paths';
  compare.addEventListener('click', () => apply({ type: preview.paths ? 'escape' : 'paths' }), options);
  choices.append(compare);
  const routes = group('Paths', []);
  routes.addEventListener('click', event => {
    const choice = event.target.dataset.route;
    if (choice) apply({ type: 'route', selected: choice === 'all' ? null : Number(choice) });
  }, options);
  let shown;
  function showRoutes(paths) {
    const list = paths?.locked && paths.routes?.length ? paths.routes : null;
    if (shown !== list) {
      if (routes.contains(root.activeElement)) compare.focus();
      shown = list;
      routes.hidden = !list;
      routes.replaceChildren();
      if (list) [null, ...list].forEach((route, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.route = route ? String(i) : 'all';
        button.textContent = route ? `${i} · ${hops(route)}` : 'All';
        routes.append(button);
      });
    }
    for (const [i, button] of Array.from(routes.children).entries()) {
      button.setAttribute('aria-pressed', String(i === (paths.selected ?? 0)));
    }
  }
  const labels = new Map(preview.nodes.map(({ id, label }) => [id, label]));
  return () => {
    const { direction, selection, paths } = preview;
    const tracing = direction !== 'focus';
    directions.style.visibility = tracing ? 'visible' : 'hidden';
    compare.hidden = !tracing || !preview.pinned;
    compare.setAttribute('aria-pressed', String(!!paths));
    showRoutes(paths);
    for (const [view, button] of buttons) {
      const active = view === 'trace' ? tracing : view === direction;
      button.disabled = !!paths && directions.contains(button);
      button.setAttribute('aria-pressed', String(active));
    }
    const name = buttons.get(direction).textContent;
    if (paths) {
      status.textContent = pathStatus(paths, labels);
    } else if (selection) {
      const count = selection.nodes.length;
      status.textContent = `${name} · ${labels.get(selection.anchor)} · ${count} other node${count === 1 ? '' : 's'}`;
    } else {
      status.textContent = tracing ? `${name} · Pin a node to trace connections.` : 'Pin a node to see its immediate connections.';
    }
  };
}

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
  let start = 0;
  let stopMotion;
  function paint() {
    stopMotion?.();
    // Prepare all circles even during the hold. The first tick samples the
    // existing pin clock before the browser presents this drawing.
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
    tick(window.performance.now());
  }
  function apply(event) {
    const previous = preview.pinned;
    const paths = preview.paths;
    if (!preview.apply(event)) return;
    if (previous !== preview.pinned) {
      start = window.performance.now();
      targets.get(previous)?.setAttribute('aria-pressed', 'false');
      targets.get(preview.pinned)?.setAttribute('aria-pressed', 'true');
    }
    if (previous !== preview.pinned || event.type === 'view' || paths !== preview.paths) updateControls();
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
  const updateControls = addControls(root, preview, colorScheme, apply, options);
  updateControls();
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
