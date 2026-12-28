// Both quadratic segments meet at the baseline. Their extrema lie halfway
// to the control points, so the lower crest reaches the bottom of the box.
export function documentWave({ y, height }) {
  const amplitude = height / 10;
  return { baseline: y + height - amplitude, controlOffset: 2 * amplitude };
}
