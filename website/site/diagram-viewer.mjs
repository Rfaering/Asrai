import { mountViewer } from './engine/viewer.mjs';

// The pinned viewer exposes a native-size layer and a controls panel in an
// open shadow root. Keep the SVG and its hit targets in one scrolling unit.
// All input, selection, path counts, paint and motion stay with the viewer.
const presentation = `
  :host {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    color: var(--fg);
  }
  .controls { display: contents; }
  .choices { grid-area: 1 / 1; align-items: center; padding: 12px 0 12px 18px; }
  .choices:has([data-view=focus][aria-pressed=true]) [aria-label="Trace direction"],
  .choices:has([data-view=paths][aria-pressed=true]) [aria-label="Trace direction"] { display: none; }
  .choices button { font: 650 14px/1.3 var(--display); padding: 9px 16px; }
  .choices button[data-view=paths] { border: 1px solid var(--line); }
  [role=status] {
    grid-area: 3 / 1 / 4 / -1;
    margin: 0;
    border-top: 1px solid var(--line);
    padding: 14px 22px;
    color: var(--muted);
  }
  .viewport {
    grid-area: 2 / 1 / 3 / -1;
    overflow: auto;
    display: flex;
    min-height: var(--lesson-height, 0);
    max-height: max(25rem, 68vh);
    padding: clamp(12px, 2vw, 32px);
    border-top: 1px solid var(--line);
    background: var(--dots);
    scrollbar-color: var(--scroll) transparent;
    overscroll-behavior-x: contain;
  }
  .viewport > div { flex: none; margin: auto; }
  .viewport:focus-visible { outline: 2px solid var(--outline); outline-offset: -4px; }
  .viewport button { cursor: pointer; border-radius: 14px; scroll-margin: 18px; }
  .viewport button:focus-visible { outline: 3px solid var(--outline); }
  svg { font-family: var(--display); }
  svg > rect { fill: transparent; }
  @media(max-width: 700px) {
    .choices { grid-column: 1 / -1; padding: 10px; gap: 6px; }
    .choices > :first-child { margin-right: calc(100% - 130px); }
    ::slotted(*) { grid-area: 1 / 1 / 2 / -1; justify-self: end; align-self: start; margin-top: 13px; }
    .choices button { padding: 9px 11px; }
    [role=status] { padding: 12px 14px; }
  }
  @media(max-width: 370px) {
    .choices { padding-inline: 5px; }
    .choices button { padding-inline: 7px; }
  }
`;

export function mountDiagram(host, tools, source, colorScheme, { position, fitSmall } = {}) {
  const view = mountViewer(host, { source, colorScheme });
  const wrapper = host.lastElementChild;
  const root = wrapper.shadowRoot;
  const layer = root.firstElementChild;
  const viewport = document.createElement('div');
  viewport.className = 'viewport';
  // Keep both ends of a short comparison visible even on narrow phones.
  if (fitSmall) viewport.style.paddingInline = '2px';
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', 'Flowchart');
  layer.before(viewport);
  viewport.append(layer);
  const style = document.createElement('style');
  style.textContent = presentation;
  const slot = document.createElement('slot');
  root.append(style, slot);
  wrapper.append(tools);

  const scale = tools.querySelector('#scale');
  const minus = tools.querySelector('#minus');
  const plus = tools.querySelector('#plus');
  let manual;
  function fit() {
    const inset = parseFloat(getComputedStyle(viewport).paddingLeft);
    return Math.min(1.12, (viewport.clientWidth - 2 * inset) / view.scene.width);
  }
  function resize(value = manual) {
    manual = value;
    const zoom = value ?? Math.max(fitSmall ? 0.64 : 0.82, fit());
    layer.style.zoom = zoom;
    scale.textContent = Math.round(zoom * 100) + '%';
    minus.disabled = zoom <= 0.25;
    plus.disabled = zoom >= 2;
    viewport.tabIndex = viewport.scrollWidth > viewport.clientWidth || viewport.scrollHeight > viewport.clientHeight ? 0 : -1;
  }
  function adjust(change) {
    const previous = Number(layer.style.zoom);
    const center = viewport.scrollLeft + viewport.clientWidth / 2;
    resize(Math.max(0.25, Math.min(2, previous + change)));
    viewport.scrollLeft = center * Number(layer.style.zoom) / previous - viewport.clientWidth / 2;
  }
  minus.onclick = () => adjust(-0.15);
  plus.onclick = () => adjust(0.15);
  scale.onclick = () => resize(Math.max(0.1, fit()));
  const observer = new ResizeObserver(() => resize());
  observer.observe(host);
  resize(position?.zoom);
  if (position) viewport.scrollTo(position.x, position.y);

  const desk = root.querySelector('[data-target-id=desk]');
  const pickup = root.querySelector('[data-target-id=pickup]');
  const control = name => root.querySelector('[data-view=' + name + ']');
  return {
    position: ({ keepScale = false } = {}) => ({
      zoom: keepScale ? Number(layer.style.zoom) : manual,
      x: viewport.scrollLeft, y: viewport.scrollTop,
    }),
    canCompare: desk?.getAttribute('aria-label') === 'Order desk' && pickup?.getAttribute('aria-label') === 'Pickup',
    compare() {
      // Use the viewer's own buttons, including its endpoint lock and Escape
      // handling. Avoid a second graph or any path calculations in the site.
      control('focus').click();
      if (desk.getAttribute('aria-pressed') !== 'true') desk.click();
      control('trace').click();
      control('paths').click();
      pickup.click();
      // Keep the fork visible on phones while visitors switch routes.
      const all = root.querySelector('[data-route=all]');
      (all ?? pickup).focus({ preventScroll: true });
      const fork = all && root.querySelector('[data-target-id=bar]');
      (fork || pickup).scrollIntoView({ block: 'nearest', inline: 'center' });
    },
    detach() {
      observer.disconnect();
      minus.onclick = plus.onclick = scale.onclick = null;
      tools.remove();
      view.detach();
    },
  };
}
