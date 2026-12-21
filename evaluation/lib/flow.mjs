import { isDeepStrictEqual as equal } from 'node:util';
import { paletteFailures } from './palette.mjs';
import { geometryFailures } from './geometry.mjs';

export function layoutFlowFailures(scene, { leftOf, above, spanControl, model }, baseline) {
  const failures = [];
  const node = (s,id) => s?.nodes?.find(n => n.id === id);
  for (const [pair,axis,size] of [[leftOf,'x','width'],[above,'y','height']]) {
    if (!pair) continue;
    const a = node(scene,pair[0]), b = node(scene,pair[1]);
    if (!a || !b || !(a[axis]+a[size] < b[axis])) failures.push('relative node order differs');
  }
  if (spanControl) {
    const gap = s => node(s,'B')?.x - node(s,'A')?.x - node(s,'A')?.width;
    if (geometryFailures(baseline,model).length || !(gap(baseline) > 0 && gap(scene) >= gap(baseline) + 24) ||
        (node(scene,'C') && !(node(scene,'B').x > node(scene,'C').x))) failures.push('minimum span did not increase');
  }
  for (const n of model.nodes) {
    if (['rect','rounded','diamond'].includes(n.shape)) continue;
    const bounds = node(scene,n.id);
    for (const {source,points} of scene.edges) {
      if (source === n.id && (Math.abs(points[0].x-bounds.x-bounds.width) > 1 ||
          Math.abs(points[0].y-bounds.y-bounds.height/2) > 1)) failures.push('shape needs right-center attachment');
    }
  }
  return failures;
}

export function drawingFlowFailures(model, drawing, dash) {
  if (!drawing) return ['missing flowchart inspection'];
  const failures = [];
  if (drawing.extra || !drawing.labelsVisible) failures.push('unexpected SVG content or hidden edge text');
  for (const node of model.nodes) {
    const actual = drawing.nodes.find(n => n.id === node.id);
    if (!actual?.visible || actual.shape !== node.shape || !actual.weights.length ||
        actual.weights.some(weight => weight !== (node.bold ? '700' : '400'))) {
      failures.push('node outline or text differs: ' + node.id);
    }
    failures.push(...paletteFailures({fill: node.fill ?? '#eff6ff', stroke:'#31577d'},
      {fill:[actual?.fill],stroke:[actual?.stroke]}));
  }
  if (drawing.edges.length !== model.edges.length) failures.push('visible edge count differs');
  for (const [i, edge] of model.edges.entries()) {
    const actual = drawing.edges[i];
    if (!actual?.visible || actual.source !== edge.source || actual.target !== edge.target ||
        actual.start !== (edge.startTip ?? null) || actual.end !== (edge.directed ? edge.endTip ?? 'arrow' : null)) {
      failures.push('edge order, visibility or tips differ: ' + i);
      continue;
    }
    const pattern = edge.animate ? '9px, 5px' : edge.stroke === 'dotted' ? '2px, 3px' : 'none';
    const offset = edge.animate ? dash?.offset ?? 900 : 0;
    if (actual.width !== (edge.stroke === 'thick' ? 3.5 : 1.5) || actual.dash !== pattern ||
        actual.offset !== offset) failures.push('edge width, dash or phase differs: ' + i);
    const color = edge.color ?? '#475569';
    failures.push(...paletteFailures({stroke:color},{stroke:[actual.color]}));
    if (actual.end === 'arrow' && actual.arrowFill !== actual.color) failures.push('arrow paint differs');
  }
  return failures;
}

export function dashFailures(model, baseline, frame, dash) {
  const failures = drawingFlowFailures(model,frame,dash);
  const target = model.edges.find(edge => edge.animate);
  if (!target || target.source !== dash.source || target.target !== dash.target) failures.push('wrong animated edge');
  const withoutPhase = drawing => drawing?.edges.map(({offset,...edge}) => edge);
  if (!equal(withoutPhase(baseline),withoutPhase(frame))) failures.push('dash animation changed route or paint');
  return failures;
}
