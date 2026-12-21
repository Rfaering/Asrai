import { isDeepStrictEqual as equal } from 'node:util';
import { paletteFailures } from '../evaluation/lib/palette.mjs';

// The reference DB has a placeholder vertex for a group used as an endpoint or metadata target.
// Compare members, actual rendered nodes and named edges separately from that placeholder.
export function referenceFlowFailures({ graph, projection = graph }, { model, visual, svg }) {
  if (!model || !visual || !svg) return ['missing reference rendering'];
  const failures = [];
  const groups = graph.subgraphs ?? [];
  const expectedNodes = graph.nodes.map(({ id, label, shape, bold }) =>
    ({ id, label: bold ? '**' + label + '**' : label, shape }));
  const nodes = model.nodes.filter(node => !groups.some(group => group.id === node.id));
  const edges = graph.edges.map(({ source, target, label, directed }) => ({ source, target, label, directed }));
  if (!equal(nodes, expectedNodes) || !equal(edges, model.edges) || graph.direction !== model.direction ||
      !equal(groups.map(({ id, label, nodeIds, parentId }) => ({ id, label, nodeIds: [...nodeIds].sort(), parentId })),
        (model.subgraphs ?? []).map(group => ({ ...group, nodeIds: [...group.nodeIds].sort() })))) {
    failures.push('reference topology, label or shape differs');
  }
  if (visual.nodes.length !== projection.nodes.length || visual.links.length !== projection.edges.length) {
    failures.push('reference visible coverage differs');
  }
  for (const { label, fill, bold } of projection.nodes) {
    const node = visual.nodes.find(n => n.text === label && (n.weight === '700') === !!bold);
    if (!node) failures.push('reference node label or weight differs');
    if (fill) failures.push(...paletteFailures({ fill }, { fill: [node?.fill] }));
  }
  for (const [i, edge] of projection.edges.entries()) {
    const link = visual.links[i];
    const dash = edge.animate ? '9px, 5px' : edge.stroke === 'dotted' ? '2px' : '0px';
    if (!link || link.start !== (edge.startTip ? 'point' : null) ||
        link.end !== (edge.directed ? edge.endTip ?? 'point' : null) ||
        link.width !== (edge.stroke === 'thick' ? '3.5px' : '1px') || link.dash !== dash ||
        (edge.id && link.id !== edge.id) || link.animation !== (edge.animate ? 'dash' : 'none') ||
        (edge.animate && link.duration !== '20s')) failures.push('reference stroke, ID, motion or tip differs');
    if (edge.color) failures.push(...paletteFailures({ stroke: edge.color }, { stroke: [link?.color] }));
  }
  const position = id => visual.nodes.find(n => n.text === id);
  const local = groups.find(g => g.direction === 'LR');
  if (local && !(position(local.nodeIds[0])?.x < position(local.nodeIds[1])?.x)) failures.push('reference group direction differs');
  if (graph.edges.some(e => e.minSpan) && projection.edges.length > 1 &&
      !(position('B')?.x > position('C')?.x)) failures.push('reference minimum span differs');
  if (graph.edges.some(e => e.invisible) && !(position('A')?.x < position('B')?.x)) failures.push('reference invisible ordering differs');
  return failures;
}
