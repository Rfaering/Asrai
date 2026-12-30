// Built-in drawings in local 34 × 34 coordinates. Only these paths reach SVG.
export const iconPaths = Object.freeze({
  coffee: 'M7 14 H22 V20 Q22 25 17 25 H12 Q7 25 7 20 Z M22 15 H24 A3 3 0 0 1 24 21 H22 M12 10 V7 M17 10 V7',
  chef: 'M10 22 V18 A5 5 0 0 1 11 8 Q17 1 23 8 A5 5 0 0 1 24 18 V22 Z M10 22 V26 H24 V22 M15 22 V17 M19 22 V17',
  database: 'M7 11 A10 4 0 1 0 27 11 A10 4 0 1 0 7 11 V23 A10 4 0 0 0 27 23 V11 M7 17 A10 4 0 0 0 27 17',
});

export const tileSize = 34;
export const iconSpace = tileSize + 10;
