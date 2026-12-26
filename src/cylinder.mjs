// Routing and SVG use the same ellipses at the ends of the straight sides.
export function cylinderRims({ y, width, height }) {
  const ry = height / 8;
  return { rx: width / 2, ry, top: y + ry, bottom: y + height - ry };
}
