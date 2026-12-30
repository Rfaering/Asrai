import { hexagonInset } from './hexagon.mjs';
import { iconSpace } from './icons.mjs';

export const nodeFontSize = 16;

// Estimate the wider, semibold paint without depending on installed fonts or a
// browser. Budget a full em for unfamiliar glyphs and count Unicode code points.
function labelWidth(label) {
  let width = 0;
  for (const glyph of label) {
    if (/\p{Extended_Pictographic}/u.test(glyph)) width += 1.5 * nodeFontSize;
    else if (/[ilI .,!:;']/u.test(glyph)) width += 6;
    else if (/[frt]/u.test(glyph)) width += 7;
    else if (/[MWmw]/u.test(glyph)) width += nodeFontSize;
    else if (/[a-z0-9]/u.test(glyph)) width += 10;
    else if (/[A-Z]/u.test(glyph)) width += 13;
    else width += nodeFontSize;
  }
  return width;
}

export function nodeBox({ id, label, shape, icon }) {
  // Explicit rounded nodes have fixed ports in the handoff contract. Their
  // static geometry must agree with frames even without an animation request.
  if (shape === 'rounded') return { id, width: 96, height: 48 };
  const text = labelWidth(label);
  const width = Math.max(96, text + 40);
  if (shape === 'diamond') {
    // At 14 units above or below center, two thirds of the width remains.
    return { id, width: Math.max(width, Math.ceil((text + 16) * 1.5)), height: 84 };
  }
  if (shape === 'cylinder') return { id, width, height: 72 };
  if (shape === 'circle') return { id, width, height: width };
  if (shape === 'doc') return { id, width, height: 70 };
  if (shape === 'subroutine' || shape === 'hexagon') {
    // Leave one em per character inside the bars or the flat span.
    const inset = shape === 'subroutine' ? 8 : hexagonInset;
    return { id, width: Math.max(width, [...label].length * nodeFontSize + 16 + 2 * inset), height: 62 };
  }
  return { id, width: icon ? width + iconSpace : width, height: 62 };
}
