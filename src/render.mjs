import { cylinderRims } from './cylinder.mjs';
import { documentWave } from './document.mjs';
import { hexagonInset } from './hexagon.mjs';
import { iconPaths, iconSpace, tileSize } from './icons.mjs';
import { nodeFontSize } from './node-size.mjs';

const defaultPalette = {
  iconTile: '#dcf1e6',
  iconInk: '#185340',
  canvas: '#ffffff',
  text: '#172b44',
  primaryColor: '#eff6ff',
  primaryBorderColor: '#31577d',
  lineColor: '#475569',
};
const lightPalette = {
  iconTile: defaultPalette.iconTile,
  iconInk: defaultPalette.iconInk,
  canvas: '#f4f6ed',
  text: '#17271f',
  primaryColor: '#ffffff',
  primaryBorderColor: '#a8baae',
  lineColor: '#798d82',
};
const darkPalette = {
  iconTile: '#2a4b42',
  iconInk: '#d6f9e4',
  canvas: '#10201c',
  text: '#f2f7ef',
  primaryColor: '#20352e',
  primaryBorderColor: '#52695f',
  lineColor: '#80988d',
};
const activePaint = {
  primaryColor: '#fde68a',
  primaryBorderColor: '#92400e',
};
const completionColor = '#166534';
const accentColors = { amber: '#b45309', green: '#15803d' };
const textEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\r': '&#13;' };

function renderLabel(label, attributes) {
  // XML rejects some characters and normalizes literal carriage returns to line feeds.
  const text = label.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '\ufffd')
    .replace(/[&<>\r]/g, character => textEntities[character]);
  return `<text ${attributes}>${text}</text>`;
}

function labelSize(label, width, preferred) {
  // Budget one em per UTF-16 unit for platform fonts without measuring text.
  return Math.min(preferred, width / Math.max(1, label.length));
}

function interpolateColor(from, to, { numerator, denominator }) {
  if (from === to || numerator === denominator) return to;
  if (numerator === 0n) return from;
  let color = '#';
  for (const index of [1, 3, 5]) {
    const start = BigInt(`0x${from.slice(index, index + 2)}`);
    const end = BigInt(`0x${to.slice(index, index + 2)}`);
    const channel = start * (denominator - numerator) + end * numerator;
    color += ((channel + denominator / 2n) / denominator).toString(16).padStart(2, '0');
  }
  return color;
}

function renderTimedCheck(id, centerX, centerY, { numerator, denominator }) {
  // Both diagonals cover one x unit per y unit, so length is their x distance times √2.
  // Compare length to 0.05 exactly by squaring both sides. The full span is 10.25 / 0.05 = 205.
  const scaledProgress = 205n * numerator;
  if (2n * scaledProgress ** 2n < denominator ** 2n) return '';
  const progress = Number(numerator) / Number(denominator);
  const distance = (3.5 + 6.75) * progress;

  const first = Math.min(distance, 3.5);
  let path = `M${centerX - 5} ${centerY} l${first} ${first}`;
  if (distance > first) {
    const second = distance - first;
    path += ` ${second} ${-second}`;
  }
  return `<path data-completion-node-id="${id}" d="${path}" fill="none" stroke="${completionColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function renderIcon(name, x, centerY, { iconTile, iconInk }) {
  const tile = `<rect x="0" y="0" width="${tileSize}" height="${tileSize}" rx="9" fill="${iconTile}" stroke="none"/>`;
  const symbol = `<path d="${iconPaths[name]}" fill="none" stroke="${iconInk}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<g role="presentation" transform="translate(${x + 12} ${centerY - tileSize / 2})">${tile}${symbol}</g>`;
}

function renderNode({ id, label, shape, fill, icon }, box, palette, { state, previousState, progress } = {}, preview) {
  const { x, y, width, height } = box;
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  let { primaryColor, primaryBorderColor } = state === 'active' ? activePaint : palette;
  if (progress) {
    const previousPaint = previousState === 'active' ? activePaint : palette;
    primaryColor = interpolateColor(previousPaint.primaryColor, primaryColor, progress);
    primaryBorderColor = interpolateColor(previousPaint.primaryBorderColor, primaryBorderColor, progress);
  }
  const presentation = `data-node-shape="true" fill="${fill ?? primaryColor}" stroke="${preview?.color ?? primaryBorderColor}" stroke-width="${preview?.width ?? 1.5}"`;
  let outline;
  let checkY = y + height / 4;
  if (shape === 'circle') {
    outline = `<circle ${presentation} cx="${centerX}" cy="${centerY}" r="${width / 2}"/>`;
  } else if (shape === 'doc') {
    const { baseline, controlOffset } = documentWave(box);
    const right = `Q${centerX + width / 4} ${baseline + controlOffset} ${centerX} ${baseline}`;
    const left = `Q${centerX - width / 4} ${baseline - controlOffset} ${x} ${baseline}`;
    outline = `<path ${presentation} d="M${x} ${y} H${x + width} V${baseline} ${right} ${left} Z"/>`;
  } else if (shape === 'cylinder') {
    const { rx, ry, top, bottom } = cylinderRims(box);
    const body = `M${x} ${top} H${x + width} V${bottom} A${rx} ${ry} 0 0 1 ${x} ${bottom} Z`;
    outline = `<g ${presentation}><path d="${body}"/><ellipse cx="${centerX}" cy="${top}" rx="${rx}" ry="${ry}"/></g>`;
    checkY = top; // Center completion marks inside the lid, clear of the rim.
  } else if (shape === 'subroutine') {
    const inset = 8;
    const bar = left => `<line x1="${left}" y1="${y}" x2="${left}" y2="${y + height}"/>`;
    const frame = `<rect x="${x}" y="${y}" width="${width}" height="${height}"/>`;
    outline = `<g ${presentation}>${frame}${bar(x + inset)}${bar(x + width - inset)}</g>`;
  } else if (shape === 'hexagon') {
    const left = x + hexagonInset;
    const right = x + width - hexagonInset;
    const bottom = y + height;
    outline = `<polygon ${presentation} points="${left},${y} ${right},${y} ${x + width},${centerY} ${right},${bottom} ${left},${bottom} ${x},${centerY}"/>`;
  } else if (shape === 'diamond') {
    outline = `<polygon ${presentation} points="${centerX},${y} ${x + width},${centerY} ${centerX},${y + height} ${x},${centerY}"/>`;
  } else {
    let rounding = palette.softSteps ? ' rx="16"' : '';
    if (shape === 'rounded') rounding = ' rx="10"';
    if (shape === 'stadium') rounding = ` rx="${height / 2}" ry="${height / 2}"`;
    outline = `<rect ${presentation} x="${x}" y="${y}" width="${width}" height="${height}"${rounding}/>`;
  }
  const fontSize = shape === 'rounded' ? labelSize(label, width - 16, 14) : nodeFontSize;
  const weight = palette.softSteps ? ' font-weight="600"' : '';
  const textColor = palette.primaryTextColor ? ` fill="${palette.primaryTextColor}"` : '';
  const decoration = icon ? renderIcon(icon, x, centerY, palette) : '';
  const labelX = icon ? centerX + iconSpace / 2 : centerX;
  const text = label
    ? renderLabel(label, `x="${labelX}" y="${centerY}" text-anchor="middle" dominant-baseline="central" font-size="${fontSize}"${weight}${textColor}`)
    : '';
  let completion = '';
  if (state === 'complete') {
    completion = progress
      ? renderTimedCheck(id, centerX, checkY - 1.5, progress)
      : renderLabel('✓', `data-completion-node-id="${id}" x="${centerX}" y="${checkY}" text-anchor="middle" dominant-baseline="central" font-size="12" fill="${completionColor}"`);
  }
  const opacity = preview?.dim ? ' opacity="0.35"' : '';
  return `<g data-node-id="${id}"${opacity}>${outline}${decoration}${text}${completion}</g>`;
}

function renderEdgeLabel(label, endpoints, points, canvasWidth) {
  // Rounded turns preserve a straight segment between the two middle arcs.
  const middle = Math.floor((points.length - 1) / 2);
  const start = points[middle];
  const end = points[middle + 1];
  const x = (start.x + end.x) / 2;
  const y = (start.y + end.y) / 2;
  if (start.y === end.y) {
    const width = Math.max(24, Math.abs(start.x - end.x) - 8);
    const fontSize = labelSize(label, width, 12);
    return renderLabel(label, `${endpoints} x="${x}" y="${y - 11}" text-anchor="middle" font-size="${fontSize}"`);
  }
  const right = x <= canvasWidth / 2;
  const width = (right ? canvasWidth - x : x) - 12;
  const fontSize = labelSize(label, width, 12);
  return renderLabel(label, `${endpoints} x="${x + (right ? 6 : -6)}" y="${y}" text-anchor="${right ? 'start' : 'end'}" dominant-baseline="central" font-size="${fontSize}"`);
}

function renderMarker(id, tip, color, orient) {
  let shape;
  if (tip === 'cross') {
    const paint = `stroke="${color}" stroke-width="2"`;
    shape = `<line x1="1" y1="1" x2="7" y2="7" ${paint}/><line x1="1" y1="7" x2="7" y2="1" ${paint}/>`;
  } else if (tip === 'circle') {
    shape = `<circle cx="4" cy="4" r="4" fill="${color}"/>`;
  } else if (tip === 'port') {
    shape = `<circle cx="4" cy="4" r="3" fill="${color}"/>`;
  } else {
    shape = `<path d="M0 0 L11 4 L0 8 Z" fill="${color}"/>`;
  }
  const width = tip === 'arrow' ? 11 : 8;
  const refX = tip === 'port' ? 4 : width;
  return `<marker id="${id}" viewBox="0 0 ${width} 8" markerWidth="${width}" markerHeight="8" markerUnits="userSpaceOnUse" refX="${refX}" refY="4" orient="${orient}">${shape}</marker>`;
}

function renderEdge({ source, target, points }, { label, directed, stroke, startTip, endTip }, canvasWidth, { lineColor, softSteps }, markers, { accent, preview }) {
  const endpoints = `data-edge-source="${source}" data-edge-target="${target}"`;
  const path = points.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
  const color = preview?.color ?? accent ?? lineColor;
  const width = preview?.width ?? (accent ? 2.5 : stroke === 'thick' ? 3.5 : 1.5);
  const opacity = preview?.dim ? ' opacity="0.35"' : '';
  const dash = stroke === 'dotted' ? ' stroke-dasharray="2 3"' : '';
  let marker = '';
  if (directed) {
    const tip = endTip ?? 'arrow';
    const both = startTip === 'arrow';
    const prefix = preview?.role ? `asrai-${preview.role}-` : 'asrai-';
    const id = `${prefix}${accent ? 'highlight-' : ''}${both ? 'both-' : ''}${tip}`;
    const orient = both ? 'auto-start-reverse' : 'auto';
    if (!markers.has(id)) markers.set(id, renderMarker(id, tip, color, orient));
    if (both) marker = ` marker-start="url(#${id})"`;
    else if (softSteps && tip === 'arrow') {
      const port = `${prefix}port`;
      if (!markers.has(port)) markers.set(port, renderMarker(port, 'port', color, 'auto-start-reverse'));
      marker = ` marker-start="url(#${port})"`;
    }
    marker += ` marker-end="url(#${id})"`;
  }
  const text = label ? renderEdgeLabel(label, endpoints, points, canvasWidth) : '';
  return `<path ${endpoints} d="${path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"${dash}${marker}${opacity}/>${text}`;
}

function renderBall({ source, target }, { x, y, radius }, fill = '#1d4ed8') {
  return `<circle data-animation-marker="true" data-edge-source="${source}" data-edge-target="${target}" cx="${x}" cy="${y}" r="${radius}" fill="${fill}"/>`;
}

export function renderFlowchart(model, scene, overrides, { nodeStates, movement, colorScheme, preview, pulses = [] } = {}) {
  const { width, height } = scene;
  const base = colorScheme === 'light' ? lightPalette : colorScheme === 'dark' ? darkPalette : defaultPalette;
  const palette = { ...base, ...overrides, softSteps: base !== defaultPalette };
  const accent = accentColors[movement?.accent];
  // Layout preserves model order for node boxes and edge paths, including parallel edges.
  const markers = new Map();
  const edges = scene.edges.map((edge, index) => renderEdge(edge, model.edges[index], width, palette, markers, {
    accent: index === movement?.edgeIndex ? accent : undefined,
    preview: preview?.edges[index],
  }));
  const nodes = model.nodes.map((node, index) =>
    renderNode(node, scene.nodes[index], palette, nodeStates?.get(node.id), preview?.nodes.get(node.id)));
  const subgraphs = (model.subgraphs ?? []).map(({ id, label }, index) => {
    const { x, y, width, height } = scene.subgraphs[index];
    const text = renderLabel(label, `x="${x + 16}" y="${y + 22}" font-size="${labelSize(label, width - 32, 14)}"`);
    return `<g data-subgraph-id="${id}"><rect data-subgraph-shape="true" x="${x}" y="${y}" width="${width}" height="${height}" fill="none" stroke="#64748b" stroke-width="1.5"/>${text}</g>`;
  });

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" role="img" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif" fill="${palette.text}">`,
    '<title>Flowchart</title>',
    markers.size && `<defs>${[...markers.values()].join('')}</defs>`,
    `<rect width="${width}" height="${height}" fill="${palette.canvas}"/>`,
    ...subgraphs,
    ...edges,
    ...nodes,
    movement?.marker && renderBall(scene.edges[movement.edgeIndex], movement.marker, accent),
    // Removing the circles must leave the exact quiet drawing, including whitespace.
    pulses.map(({ source, target, x, y, fill }) =>
      `<circle data-edge-source="${source}" data-edge-target="${target}" cx="${x}" cy="${y}" r="4" fill="${fill}"/>`
    ).join('') + '</svg>',
  ].filter(Boolean).join('\n');
}
