// The pinned renderer shrinks long labels to one line. Use its node boxes
// and actual text to wrap the guide labels without interpreting source.
function wrap(text, width, middleWidth = width) {
  const words = text.textContent.split(' ');
  if (words.length > 30) return;
  for (let size = 14; size >= 10; size--) {
    text.style.fontSize = `${size}px`;
    const lines = [''];
    for (const word of words) {
      const current = lines.at(-1);
      text.textContent = current ? `${current} ${word}` : word;
      const available = lines.length === 2 ? middleWidth : width;
      if (current && text.getComputedTextLength() > available) lines.push(word);
      else lines[lines.length - 1] = text.textContent;
    }
    if (lines.length > 3) continue;
    text.replaceChildren();
    for (const [i, line] of lines.entries()) {
      const span = document.createElementNS(text.namespaceURI, 'tspan');
      span.setAttribute('x', text.getAttribute('x'));
      span.setAttribute('y', Number(text.getAttribute('y')) + (i - (lines.length - 1) / 2) * size);
      span.textContent = line + (i === lines.length - 1 ? '' : ' ');
      text.append(span);
    }
    if (text.getBBox().width <= middleWidth) return;
  }
  text.textContent = words.join(' ');
  text.style.removeProperty('font-size');
}

// A short counter row can fit on a phone if its labels scale up as the
// diagram scales down. Keep scrolling for larger diagrams and longer edits.
function fitRow(svg, scene) {
  if (scene.subgraphs?.length !== 1 || scene.nodes.length > 3 ||
      scene.edges.some(({ points }) => points.length !== 2 || points[0].y !== points[1].y) ||
      svg.querySelector('text[data-edge-source], polygon, circle, line')) return;
  const heading = svg.querySelector('[data-subgraph-id] text');
  const group = scene.subgraphs[0];
  if (scene.nodes.some(node => node.x < group.x || node.x + node.width > group.x + group.width ||
      node.y < group.y || node.y + node.height > group.y + group.height)) return;
  const headingSize = parseFloat(getComputedStyle(heading).fontSize);
  let max = Math.min(26, headingSize * (group.width - 32) / heading.getComputedTextLength());
  for (const cell of svg.querySelectorAll('[data-node-id]')) {
    const shape = cell.querySelector('[data-node-shape]');
    const text = cell.querySelector('text');
    if (text.children.length > 1) return;
    const box = shape.getBBox();
    const width = text.getComputedTextLength();
    const size = parseFloat(getComputedStyle(text).fontSize);
    max = Math.min(max, box.height * 0.55, size * (box.width - 12) / width);
  }
  if (!Number.isFinite(max) || max < 14) return;
  // Reserve space above the baseline for the larger group heading.
  heading.setAttribute('y', group.y + 32);
  // Use half the outer margin so narrow screens can fit the group border.
  // Aim for 14 screen pixels, allowing 11 before the row must scroll.
  const inset = Math.min(group.x, scene.width - group.x - group.width) / 2;
  const width = scene.width - 2 * inset;
  svg.setAttribute('viewBox', `${inset} 0 ${width} ${scene.height}`);
  svg.style.minWidth = `${width * 11 / max}px`;
  svg.dataset.rowSize = max;
}

export function sizeRowLabels(svg) {
  if (!svg?.dataset.rowSize) return;
  const size = Math.min(Number(svg.dataset.rowSize), Math.max(14, 14 * svg.viewBox.baseVal.width / svg.clientWidth));
  for (const text of svg.querySelectorAll('text')) text.style.fontSize = `${size}px`;
}

export function present(svg, scene, animated) {
  const labels = [];
  let top = 0;
  let bottom = scene.height;
  let loop = false;
  const grouped = svg.querySelector('[data-subgraph-id]');
  const nodes = new Map(scene.nodes.map(node => [node.id, node]));
  const ports = new Map();
  const firstRow = Math.min(...scene.nodes.map(node => node.y));
  for (const group of svg.querySelectorAll('[data-node-id]')) {
    const text = group.querySelector('text:not([data-completion-node-id])');
    labels.push(text.textContent);
    if (animated) continue;
    const box = nodes.get(group.dataset.nodeId);
    ports.set(box.id, box.y);
    // Keep the engine's outline and label sizing for preparation hexagons.
    const diamond = group.querySelector('polygon');
    if (diamond && diamond.points.numberOfItems !== 4) continue;
    if (diamond && !grouped) {
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      // Preserve the side ports of a horizontal decision.
      const verticalPort = scene.edges.some(edge =>
        (edge.source === box.id && edge.points[0].y !== y) ||
        (edge.target === box.id && edge.points.at(-1).y !== y));
      if (verticalPort) continue;
      diamond.setAttribute('points', `${x},${y - 46} ${box.x + box.width},${y} ${x},${y + 46} ${box.x},${y}`);
      top = Math.min(top, y - 54);
      bottom = Math.max(bottom, y + 54);
      ports.set(box.id, y - 46);
      wrap(text, 52, 74);
    } else if (group.querySelector(':scope > rect[data-node-shape]')) {
      wrap(text, box.width - 12);
    }
  }

  // A backward edge between steps in the first row otherwise retraces
  // the outgoing branches. Give it its own lane above the question.
  const leftToRight = scene.edges.some(edge => nodes.get(edge.source).x < nodes.get(edge.target).x);
  if (!animated && !grouped && leftToRight) {
    for (const path of svg.querySelectorAll('path[data-edge-source]')) {
      const start = nodes.get(path.dataset.edgeSource);
      const end = nodes.get(path.dataset.edgeTarget);
      if (start.x <= end.x || start.y !== end.y || start.y !== firstRow) continue;
      const label = path.nextElementSibling;
      const x = start.x + start.width / 2;
      const target = end.x + end.width / 2;
      top -= 28;
      path.setAttribute('d', `M${x} ${ports.get(start.id)} V${top + 8} H${target} V${ports.get(end.id)}`);
      if (label?.matches('text[data-edge-source]')) {
        label.setAttribute('x', (x + target) / 2);
        label.setAttribute('y', top);
        label.setAttribute('text-anchor', 'middle');
        top -= 16;
      }
      loop = true;
    }
  }

  svg.setAttribute('aria-label', `Flowchart with ${labels.join(', ')}.`);
  svg.setAttribute('viewBox', `0 ${top} ${scene.width} ${bottom - top}`);
  svg.removeAttribute('height');
  svg.style.minWidth = `${scene.width * (animated ? 0.85 : 0.93)}px`;
  svg.style.maxWidth = `${scene.width * 1.45}px`;
  if (grouped && !animated) fitRow(svg, scene);
  if (loop) return 'This guide wraps labels and draws the return arrow above the steps for clarity.';
  return animated ? '' : 'This guide fits labels to the steps for readability.';
}
