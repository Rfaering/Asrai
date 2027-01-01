// Runs in the trusted browser on already inspected, inert XML. Compare the whole
// drawing after allowing only the prescribed paint changes and local tip copies.
export function comparePreview({ rest, svg, scheme, target, incoming, outgoing, progress, roles, endpoint }) {
  const parse = text => new DOMParser().parseFromString(text, 'image/svg+xml');
  const expected = parse(rest);
  const observed = parse(svg);
  const [focus, input, output] = scheme === 'dark'
    ? ['#d9fd79', '#7ed9ff', '#ffb576'] : ['#215f47', '#126183', '#9b420c'];
  function emphasize(element, color, width) {
    element.setAttribute('stroke', color);
    element.setAttribute('stroke-width', width);
  }
  for (const frame of expected.querySelectorAll('g[data-subgraph-id]')) {
    if (frame.getAttribute('data-subgraph-id') === target) {
      const outline = frame.querySelector('[data-subgraph-shape]');
      if (!outline) return 'missing group outline';
      emphasize(outline, focus, 4);
    }
  }
  for (const group of expected.querySelectorAll('g[data-node-id]')) {
    const id = group.getAttribute('data-node-id');
    const outline = group.querySelector('[data-node-shape]');
    if (!outline) return 'missing node outline';
    if (id === target || id === endpoint) emphasize(outline, focus, 4);
    else if (incoming.includes(id)) emphasize(outline, input, 2.5);
    else if (outgoing.includes(id)) emphasize(outline, output, 2.5);
    else group.setAttribute('opacity', '0.35');
  }

  const baseline = expected.querySelectorAll('path[data-edge-source]');
  if (roles && roles.length !== baseline.length) return 'trace edge count differs';
  function edgeColor(path, index) {
    if (roles) return roles[index] === 'in' ? input : roles[index] === 'out' ? output : null;
    return path.getAttribute('data-edge-target') === target ? input
      : path.getAttribute('data-edge-source') === target ? output : null;
  }

  // Measure the sealed control's actual curves, independent of candidate sampling.
  // Remove only verified pulse circles before comparing all remaining XML.
  if (progress !== undefined) {
    const dots = [...observed.querySelectorAll('circle[data-edge-source]')];
    for (const [index, path] of baseline.entries()) {
      const from = path.getAttribute('data-edge-source');
      const to = path.getAttribute('data-edge-target');
      const color = edgeColor(path, index);
      if (!color) continue;
      const dot = dots.shift();
      if (!dot || dot.parentElement !== observed.documentElement || dot.hasChildNodes() ||
          dot.namespaceURI !== observed.documentElement.namespaceURI || dot.attributes.length !== 6 ||
          dot.getAttribute('data-edge-source') !== from || dot.getAttribute('data-edge-target') !== to ||
          dot.getAttribute('fill') !== color || dot.getAttribute('r') !== '4') {
        return 'missing or incorrect directional pulse';
      }
      const point = path.getPointAtLength(progress * path.getTotalLength());
      for (const axis of ['x', 'y']) {
        const value = dot.getAttribute('c' + axis);
        if (!/^-?\d+(?:\.\d+)?$/.test(value) || Math.abs(Number(value) - point[axis]) > 0.25) {
          return 'pulse missed the connector at this time';
        }
      }
      if (dot !== observed.documentElement.children[observed.documentElement.children.length - dots.length - 1]) {
        return 'pulse must paint above the drawing';
      }
      dot.remove();
    }
    if (dots.length) return 'extra pulse';
  }

  const ids = [...observed.querySelectorAll('[id]')].map(el => el.id);
  if (new Set(ids).size !== ids.length) return 'duplicate preview ID';
  const defs = observed.querySelector('svg > defs');
  if (!defs || observed.querySelectorAll('defs').length !== 1 ||
      [...defs.children].some(el => el.localName !== 'marker')) return 'unexpected marker definitions';
  const paths = observed.querySelectorAll('path[data-edge-source]');
  if (paths.length !== baseline.length) return 'preview changed edge count';
  for (const [index, path] of baseline.entries()) {
    const color = edgeColor(path, index);
    if (color) emphasize(path, color, 2.5);
    else path.setAttribute('opacity', '0.35');
    for (const key of ['marker-start', 'marker-end']) {
      const ref = path.getAttribute(key);
      if (!ref) continue;
      const resolve = (doc, value) => doc.getElementById(/^url\(#([\w.-]+)\)$/.exec(value)?.[1] ?? '');
      const tip = resolve(expected, ref)?.cloneNode(true);
      const actual = resolve(observed, paths[index].getAttribute(key));
      if (!tip?.firstElementChild || actual?.parentElement !== defs) return 'missing preview tip';
      if (color) tip.firstElementChild.setAttribute('fill', color);
      tip.id = actual.id;
      if (!tip.isEqualNode(actual)) return 'preview tip paint or geometry differs';
      paths[index].setAttribute(key, ref);
    }
  }
  defs.replaceChildren();
  expected.querySelector('defs').replaceChildren();
  return expected.isEqualNode(observed) ? null : 'preview changed the drawing or missed emphasis';
}
