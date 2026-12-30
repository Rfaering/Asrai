// Original outlines in a 34-unit tile. These commands are part of the reviewed
// vocabulary. A name on an empty group cannot substitute for the drawing.
export const iconPaths = {
  "coffee": "M7 14 H22 V20 Q22 25 17 25 H12 Q7 25 7 20 Z M22 15 H24 A3 3 0 0 1 24 21 H22 M12 10 V7 M17 10 V7",
  "chef": "M10 22 V18 A5 5 0 0 1 11 8 Q17 1 23 8 A5 5 0 0 1 24 18 V22 Z M10 22 V26 H24 V22 M15 22 V17 M19 22 V17",
  "database": "M7 11 A10 4 0 1 0 27 11 A10 4 0 1 0 7 11 V23 A10 4 0 0 0 27 23 V11 M7 17 A10 4 0 0 0 27 17"
};

export function iconSpacingFailures(scene, model, plain, widths = {}) {
  const failures = [];
  for (const {id, icon} of model.nodes) {
    const box = scene.nodes.find(n => n.id === id);
    const before = plain.nodes.find(n => n.id === id);
    if (!before || !box || box.height !== before.height ||
        box.width !== before.width + (icon ? 44 : 0)) failures.push('icon space: ' + id);
    // Both Mix labels fit in a minimum-width step. A renderer that reserves a
    // slot even with icons off could otherwise pass a relative width check.
    if (Object.hasOwn(widths,id) && before?.width !== widths[id]) failures.push('empty icon slot: ' + id);
  }
  return failures;
}

export function iconFailures(node, metrics, scheme) {
  if (!node.icon) return Object.hasOwn(metrics,'icon') ? ['unexpected tile: ' + node.id] : [];
  const {icon, samples} = metrics;
  if (!icon || icon.path !== iconPaths[node.icon]) return ['missing or incorrect icon: ' + node.id];
  const [tile, ink] = scheme === 'dark'
    ? ['rgb(42, 75, 66)', 'rgb(214, 249, 228)']
    : ['rgb(220, 241, 230)', 'rgb(24, 83, 64)'];
  const failures = [];
  if (icon.tile !== tile || icon.ink !== ink) failures.push('icon contrast: ' + node.id);
  if (samples.some(s => !(Math.abs(s.inset - 12*s.scale) <= 1 &&
      Math.abs(s.center) <= 1 && s.gap >= 10*s.scale))) failures.push('icon placement: ' + node.id);
  return failures;
}
