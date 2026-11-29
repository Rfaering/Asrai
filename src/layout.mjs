const nodeWidth = 96;
const nodeHeight = 48;
const margin = 16;
const gap = 48;

export function layoutFlowchart({ direction, nodes, edges }) {
  if (nodes.length !== 2 || edges.length !== 1) return;
  const [{ source, target }] = edges;
  if (source === target) return;

  const horizontal = direction === 'LR' || direction === 'RL';
  const reversed = direction === 'RL' || direction === 'BT';
  const firstId = reversed ? target : source;
  const offsetX = horizontal ? nodeWidth + gap : 0;
  const offsetY = horizontal ? 0 : nodeHeight + gap;

  const sceneNodes = nodes.map(({ id }) => ({
    id,
    x: id === firstId ? margin : margin + offsetX,
    y: id === firstId ? margin : margin + offsetY,
    width: nodeWidth,
    height: nodeHeight,
  }));

  const centerX = margin + nodeWidth / 2;
  const centerY = margin + nodeHeight / 2;
  const points = horizontal
    ? [{ x: margin + nodeWidth, y: centerY }, { x: margin + offsetX, y: centerY }]
    : [{ x: centerX, y: margin + nodeHeight }, { x: centerX, y: margin + offsetY }];
  if (reversed) points.reverse();

  return {
    width: 2 * margin + nodeWidth + offsetX,
    height: 2 * margin + nodeHeight + offsetY,
    nodes: sceneNodes,
    edges: [{ source, target, points }],
  };
}
