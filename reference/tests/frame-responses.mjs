// Test-only drawings from authored observations, with no animation parser or clock.
export function fixtureFrame(frame, sample) {
  const { scene } = frame;
  let { svg } = frame;
  if (sample.dash) {
    const { source, target, offset } = sample.dash;
    const edge = `<path data-edge-source="${source}" data-edge-target="${target}"`;
    svg = svg.replace(edge, `${edge} stroke-dasharray="9 5" stroke-dashoffset="${offset}"`);
  }
  const node = (id) => scene.nodes.find(node => node.id === id);
  function addToNode(id, decoration) {
    const start = svg.indexOf(`<g data-node-id="${id}">`);
    const end = svg.indexOf('</g>', start);
    svg = svg.slice(0, end) + decoration + svg.slice(end);
  }
  const paint = {
    ...Object.fromEntries(sample.activeNodes.map(id => [id, { fill: '#92d1bf' }])),
    ...sample.nodePaint,
  };
  for (const [id, { fill, stroke }] of Object.entries(paint)) {
    const shape = new RegExp(`(<g data-node-id="${id}"><(?:rect|polygon)[^>]+)`);
    svg = svg.replace(shape, tag => {
      const painted = tag.replace(/fill="[^"]+"/, `fill="${fill}"`);
      return stroke ? painted.replace(/stroke="[^"]+"/, `stroke="${stroke}"`) : painted;
    });
  }
  for (const id of sample.completedNodes ?? []) {
    const { x, y, width } = node(id);
    addToNode(id, `<text data-completion-node-id="${id}" x="${x + width - 11}" y="${y + 13}" font-size="12">✓</text>`);
  }
  for (const [id, progress] of Object.entries(sample.drawnChecks ?? {})) {
    const { x, y, width, height } = node(id);
    const startX = x + width / 2 - 5;
    const startY = y + height / 4 - 1.5;
    const offset = progress * 10.25;
    const drawn = `M${startX} ${startY}` + (offset > 3.5
      ? ` L${startX + 3.5} ${startY + 3.5} L${startX + offset} ${startY + 7 - offset}`
      : ` L${startX + offset} ${startY + offset}`);
    addToNode(id, `<path data-completion-node-id="${id}" d="${drawn}" fill="none" stroke="#166534" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  let color = 'blue';
  if (sample.highlight) {
    const { source, target, accent } = sample.highlight;
    color = accent === 'amber' ? '#b45309' : '#15803d';
    const arrow = svg.match(/<marker .*?<\/marker>/s)[0].replace('asrai-arrow', 'chosen').replace('#475569', color);
    svg = svg.replace('</defs>', arrow + '</defs>');
    const path = new RegExp(`<path data-edge-source="${source}" data-edge-target="${target}"[^>]+>`);
    svg = svg.replace(path, tag => tag.replace('#475569', color).replace('stroke-width="1.5"', 'stroke-width="2.5"')
      .replace('#asrai-arrow', '#chosen'));
  }
  if (sample.marker) {
    const { source, target, progress, handoff } = sample.marker;
    const { points } = scene.edges.find(edge => edge.source === source && edge.target === target);
    const [start, end] = [points[0], points.at(-1)];
    let cx, cy, radius;
    if (sample.marker.routed) {
      [cx, cy] = sample.marker.routed.center;
      radius = sample.marker.routed.radius;
    } else if (handoff) {
      const { phase, eased } = handoff;
      const moving = phase === 'travel';
      cx = moving ? start.x + (end.x + 9 - start.x) * eased : start.x - 9 + 9 * eased;
      cy = start.y;
      const inTarget = Math.min(1, Math.max(0, (cx - end.x) / 9));
      radius = moving ? 3.75 - 3.75 * inTarget * inTarget : 3.75 * eased;
    } else {
      cx = start.x + (end.x - start.x) * progress;
      cy = start.y + (end.y - start.y) * progress;
      radius = 4;
    }
    const marker = `<circle data-animation-marker="true" data-edge-source="${source}" data-edge-target="${target}" cx="${cx}" cy="${cy}" r="${radius}" fill="${color}"/>`;
    svg = svg.replace('</svg>', `${marker}</svg>`);
  }
  return { ...frame, svg };
}
