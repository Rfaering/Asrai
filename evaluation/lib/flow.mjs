import { iconFailures } from './icons.mjs';
import { isDeepStrictEqual as equal } from 'node:util';
import { paletteFailures } from './palette.mjs';
import { geometryFailures } from './geometry.mjs';

// An implementation could otherwise hide an attachment defect by collapsing
// both paths onto one vertex. Check ports in the scene and again on the SVG.
function diamondPortsMatch(scene, model) {
  const horizontal = model.direction === 'LR' || model.direction === 'RL';
  const axis = horizontal ? 'x' : 'y';
  const cross = horizontal ? 'y' : 'x';
  const first = scene.edges[0];
  if (first.source !== first.target) {
    const sign = model.direction === 'BT' ? -1 : 1;
    if (sign * (first.points.at(-1)[axis] - first.points[0][axis]) <= 0) return false;
  }
  for (const { id, shape } of model.nodes) {
    if (shape !== 'diamond') continue;
    const box = scene.nodes.find(node => node.id === id);
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const offsets = [];
    for (const { source, target, points } of scene.edges) {
      const start = points[0], end = points.at(-1);
      if (source === target) {
        if (source !== id) continue;
        if (start[cross] <= center[cross] || end[cross] <= center[cross]) return false;
        offsets.push(start[axis] - center[axis], end[axis] - center[axis]);
      } else {
        if (id !== source && id !== target) continue;
        if (Math.abs(start[cross] - end[cross]) > 0.1) return false;
        const [port, other] = source === id ? [start, end] : [end, start];
        if ((port[axis] - center[axis]) * (other[axis] - port[axis]) <= 0) return false;
        offsets.push(port[cross] - center[cross]);
      }
    }
    if (offsets.length === 1) {
      if (Math.abs(offsets[0]) > 0.1) return false;
    } else if (!(Math.min(...offsets) <= -2 && Math.max(...offsets) >= 2)) return false;
  }
  return true;
}

export function layoutFlowFailures(scene, { leftOf, above, spanControl, model, diamondPorts }, baseline, routes) {
  const failures = [];
  if (diamondPorts && !diamondPortsMatch(scene, model)) failures.push('diamond ports must preserve distinct offset lanes or the centered control');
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
    if (['rect','rounded','diamond'].includes(n.shape) || (routes?.lanes && n.shape === 'circle')) continue;
    const bounds = node(scene,n.id);
    for (const {source,points} of scene.edges) {
      if (source === n.id && (Math.abs(points[0].x-bounds.x-bounds.width) > 1 ||
          Math.abs(points[0].y-bounds.y-bounds.height/2) > 1)) failures.push('shape needs right-center attachment');
    }
  }
  return failures;
}

export function drawingFlowFailures(model, drawing, dash, study) {
  if (!drawing) return ['missing flowchart inspection'];
  const failures = [];
  const paint = study && nodePaint(study);
  if (study) {
    if (!drawing.standalone) failures.push('expected an accessible, intrinsic-size export');
    failures.push(...paletteFailures({canvas:paint.canvas}, {canvas:[drawing.canvas]}));
  }
  if (drawing.extra || !drawing.labelsVisible) failures.push('unexpected SVG content or hidden edge text');
  for (const node of model.nodes) {
    const actual = drawing.nodes.find(n => n.id === node.id);
    if (!actual?.visible || actual.shape !== node.shape || !actual.weights.length ||
        actual.weights.some(weight => weight !== (node.bold ? '700' : study?.scheme ? '600' : '400'))) {
      failures.push('node outline or text differs: ' + node.id);
    }
    if (study) {
      const expectedPaint = node.fill ? {...paint, fill:node.fill} : paint;
      failures.push(...labelFailures(node,actual?.metrics,expectedPaint));
      if (study.icons && actual?.metrics) failures.push(...iconFailures(node,actual.metrics,study.scheme));
    }
    failures.push(...paletteFailures({fill: node.fill ?? paint?.fill ?? '#eff6ff', stroke:paint?.stroke ?? '#31577d'},
      {fill:[actual?.fill],stroke:[actual?.stroke]}));
  }
  if (drawing.edges.length !== model.edges.length) failures.push('visible edge count differs');
  for (const [i, edge] of model.edges.entries()) {
    const actual = drawing.edges[i];
    // An optional centered port in a themed export is decoration, never a semantic tip.
    const port = study?.scheme && edge.directed && !edge.startTip && actual?.port;
    if (!actual?.visible || actual.source !== edge.source || actual.target !== edge.target ||
        actual.start !== (port ? 'circle' : edge.startTip ?? null) || actual.end !== (edge.directed ? edge.endTip ?? 'arrow' : null)) {
      failures.push('edge order, visibility or tips differ: ' + i);
      continue;
    }
    const pattern = edge.animate ? '9px, 5px' : edge.stroke === 'dotted' ? '2px, 3px' : 'none';
    const offset = edge.animate ? dash?.offset ?? 900 : 0;
    if (actual.width !== (edge.stroke === 'thick' ? 3.5 : 1.5) || actual.dash !== pattern ||
        actual.offset !== offset) failures.push('edge width, dash or phase differs: ' + i);
    const color = edge.color ?? paint?.line ?? '#475569';
    failures.push(...paletteFailures({stroke:color},{stroke:[actual.color]}));
    if (actual.end === 'arrow' && actual.arrowFill !== actual.color) failures.push('arrow paint differs');
  }
  return failures;
}

function nodePaint({scheme,colors}) {
  const palette = {
    light: {canvas:'#F4F6ED', fill:'#FFFFFF', text:'#17271F', stroke:'#A8BAAE', line:'#798D82'},
    dark: {canvas:'#10201C', fill:'#20352E', text:'#F2F7EF', stroke:'#52695F', line:'#80988D'},
    classic: {canvas:'#FFFFFF', fill:'#EFF6FF', text:'#172B44', stroke:'#31577D', line:'#475569'},
  };
  return {...palette[scheme ?? 'classic'], ...colors};
}

function labelFailures(node, metrics, paint) {
  if (!metrics) return ['expected a single unscaled label above its outline: ' + node.id];
  const {font, parts, inside, samples, text} = metrics;
  const failures = paletteFailures({text:paint.text, fill:paint.fill, stroke:paint.stroke},
    {text:[text], fill:parts.map(p=>p.fill), stroke:parts.map(p=>p.stroke)});
  if (parts.some(p => !(p.width >= 1 && p.width <= 1.5))) failures.push('outline width: ' + node.id);
  if (!inside) failures.push('label crosses inner contour: ' + node.id);
  if (font !== 16 || samples.length !== 2 || samples.some(s =>
      !(s.height >= 14*s.scale && s.width > 0 &&
        Math.min(s.left,s.right) >= 16*s.scale && Math.min(s.top,s.bottom) >= 12*s.scale &&
        Math.abs(s.left-s.right-(node.icon ? 44*s.scale : 0)) <= 4*s.scale && Math.abs(s.top-s.bottom) <= 6*s.scale))) {
    failures.push('type, padding or centering: ' + node.id);
  }
  return failures;
}

export function nodeSpacingFailures(scene, model, short) {
  const failures = [];
  const boxes = new Map(scene.nodes.map(n => [n.id,n]));
  for (const [i,a] of scene.nodes.entries()) {
    if (a.height < 56 || a.width < 96 ||
        (model.nodes.find(n=>n.id===a.id).shape === 'rect' && a.height > 68)) {
      failures.push('node dimensions: ' + a.id);
    }
    for (const b of scene.nodes.slice(i+1)) {
      const gap = Math.max(a.x-b.x-b.width,b.x-a.x-a.width,a.y-b.y-b.height,b.y-a.y-a.height);
      if (gap < 20) failures.push('node separation: ' + a.id + ' and ' + b.id);
    }
  }
  // A reciprocal pair has one horizontal gap. The first arrow establishes
  // its left-to-right order, and the return arrow uses that same gap.
  const forward = new Set();
  for (const {source,target} of model.edges) {
    if (forward.has(JSON.stringify([target,source]))) continue;
    forward.add(JSON.stringify([source,target]));
    const a=boxes.get(source), b=boxes.get(target);
    if (b.x < a.x+a.width+20) failures.push('left-to-right spacing: ' + source + ' to ' + target);
  }
  if (short && !(boxes.get('desk').width >= short.nodes.find(n=>n.id==='desk')?.width + 160)) {
    failures.push('long Order desk edit must widen the node');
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
