const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function sampleTime(from, elapsed, duration) {
  if (elapsed >= duration - from) return duration;
  const step = reducedMotion.matches ? 1000 : 1;
  return from + Math.floor(Math.max(0, elapsed) / step) * step;
}

// Scope each arrow definition to its inline SVG, preserving the edge's
// choice of the default or highlighted arrowhead.
export function parseDiagram(xml, id) {
  const svg = new DOMParser().parseFromString(xml, 'image/svg+xml').documentElement;
  if (!(svg instanceof SVGSVGElement)) throw new Error('Invalid diagram');
  if (id) {
    const references = new Map();
    for (const [index, marker] of svg.querySelectorAll('marker').entries()) {
      const scoped = index === 0 ? id : `${id}-${index}`;
      references.set(`url(#${marker.id})`, `url(#${scoped})`);
      marker.id = scoped;
    }
    for (const edge of svg.querySelectorAll('[marker-start], [marker-end]')) {
      for (const attribute of ['marker-start', 'marker-end']) {
        const reference = references.get(edge.getAttribute(attribute));
        if (reference) edge.setAttribute(attribute, reference);
      }
    }
  }
  return svg;
}
