const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function sampleTime(from, elapsed, duration) {
  if (elapsed >= duration - from) return duration;
  const step = reducedMotion.matches ? 1000 : 1;
  return from + Math.floor(Math.max(0, elapsed) / step) * step;
}

// Only parse successful output from the pinned engine. Each inline SVG
// needs its own marker ID, particularly when arrows have different colors.
export function parseDiagram(xml, id) {
  const svg = new DOMParser().parseFromString(xml, 'image/svg+xml').documentElement;
  if (!(svg instanceof SVGSVGElement)) throw new Error('Invalid diagram');
  const marker = svg.querySelector('marker');
  if (id && marker) {
    marker.id = id;
    for (const edge of svg.querySelectorAll('[marker-end]')) {
      edge.setAttribute('marker-end', `url(#${id})`);
    }
  }
  return svg;
}
