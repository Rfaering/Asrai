function rgb(hex) {
  const channels = hex.slice(1).match(/../g).map((channel) => Number.parseInt(channel, 16));
  return `rgb(${channels.join(', ')})`;
}

export function paletteFailures(expected, painted) {
  return Object.entries(expected).flatMap(([target, color]) => {
    const actual = painted?.[target] ?? [];
    const expectedColor = rgb(color);
    return actual.length && actual.every((value) => value === expectedColor)
      ? []
      : [`SVG ${target} expected ${expectedColor}, got ${[...new Set(actual)].join(', ') || 'no paint'}`];
  });
}
