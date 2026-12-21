// Both the declared layout and independently measured SVG use top-left user units.
const near = (a, b) => Math.abs(a - b) <= 0.01;

export function xyGeometryFailures(scene, model) {
  const {width, height, zeroY, tenY, bars} = scene ?? {};
  if (![width, height, zeroY, tenY].every(Number.isFinite) ||
      width <= 0 || width > 10000 || height > 10000 || tenY <= 0 || zeroY >= height ||
      zeroY - tenY < 10 || !Array.isArray(bars) || bars.length !== model.bars.length) {
    return ['invalid XY bounds, scale or bar count'];
  }
  const failures = [];
  let right = -1;
  for (const [i, expected] of model.bars.entries()) {
    const {x, y, width: w, height: h, label} = bars[i] ?? {};
    if (label !== expected.label) failures.push('XY category differs at position ' + (i + 1));
    if (![x, y, w, h].every(Number.isFinite) || w < 1 || h < 1 ||
        x < 0 || x <= right || x + w > width || y < tenY || y + h > height) {
      failures.push('invalid or overlapping XY bar ' + expected.label);
    }
    if (!near(y + h, zeroY)) failures.push('bar misses zero baseline ' + expected.label);
    if (!near(y, zeroY - expected.value * (zeroY - tenY) / 10)) failures.push('wrong bar height ' + expected.label);
    right = x + w;
  }
  return failures;
}

export function xyDrawingFailures(scene, model, drawing) {
  if (drawing.failures.length) return drawing.failures;
  const drawn = drawing.scene;
  const failures = xyGeometryFailures(drawn, model);
  const title = model.bars.map(({label, value}) => label + ': ' + value).join(', ');
  if (drawing.title !== title) failures.push('accessible XY pairs differ');
  if (['width','height','zeroY','tenY'].some(key => !near(scene[key], drawn[key])) ||
      scene.bars.some((bar, i) => ['x','y','width','height'].some(key => !near(bar[key], drawn.bars[i]?.[key])))) {
    failures.push('XY drawing differs from declared scene');
  }
  return failures;
}
