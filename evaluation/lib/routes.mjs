import { containsPoint } from './geometry.mjs';

const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const nearBox = (p,b,pad) => p.x >= b.x-pad && p.x <= b.x+b.width+pad &&
  p.y >= b.y-pad && p.y <= b.y+b.height+pad;
const center = (b,axis) => b[axis] + (axis === 'x' ? b.width : b.height)/2;
const listed = (pairs,e) => pairs?.some(([a,b]) => a === e.source && b === e.target);

// Walk the declared polyline once, independently of Chromium's SVG path walker.
function walk(points, steps) {
  const lengths = [0];
  for (let i=1;i<points.length;i++) {
    const d = distance(points[i-1],points[i]);
    if (!(d > 0)) return;
    lengths.push(lengths[i-1]+d);
  }
  const length = lengths.at(-1);
  if (!(length >= 16 && length <= 4096)) return;
  steps ??= Math.ceil(length);
  let i = 1;
  const samples = Array.from({length:steps+1},(_,k) => {
    const at = length*k/steps;
    while (i < points.length-1 && at > lengths[i]) i++;
    const a = points[i-1], b = points[i], t = (at-lengths[i-1])/(lengths[i]-lengths[i-1]);
    return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
  });
  return {length,samples};
}

// A short bevel on a square elbow is still abrupt at the scale of a label.
function abrupt(path) {
  for (let i=3;i<path.length-3;i++) {
    const a = path[i-3], b = path[i], c = path[i+3];
    const dot = (b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y);
    if (dot < .85*distance(a,b)*distance(b,c) || distance(a,c) < 5) return true;
  }
  return false;
}

// Permit crossings, but catch a run of shared ink even in reverse order.
// Each key names a two-unit square visited by an earlier route.
function sharedRun(path, cells, index) {
  let common = 0, shared = false;
  for (const {x,y} of path) {
    const key = Math.floor(x/2)+','+Math.floor(y/2);
    if (!cells.has(key)) cells.set(key,index);
    common = cells.get(key) === index ? 0 : common+1;
    if (common >= 14) shared = true;
  }
  return shared;
}

export function routeFailures(scene,model,rules) {
  const failures = new Map(), ports = new Map(), cells = new Map();
  const axis = ['LR','RL'].includes(model.direction) ? 'x' : 'y';
  const cross = axis === 'x' ? 'y' : 'x';
  const sign = ['RL','BT'].includes(model.direction) ? -1 : 1;
  const boxes = new Map(scene.nodes.map(b=>[b.id,b]));
  const shapes = new Map(model.nodes.map(n=>[n.id,n.shape]));
  for (const [i,e] of scene.edges.entries()) {
    const {source,target,points} = e;
    if (source !== model.edges[i]?.source || target !== model.edges[i]?.target) return ['route order differs'];
    const a = boxes.get(source), b = boxes.get(target);
    const path = walk(points)?.samples;
    const fail = why => {
      if (!failures.has(why)) failures.set(why,why+' on '+source+' → '+target+' (#'+(i+1)+')');
    };
    if (!path) { fail('invalid route length or zero step'); continue; }
    const start = points[0], end = points.at(-1);
    const loop = source === target;
    const forward = rules.lanes && source === model.nodes[1].id ? -sign : sign;
    if (!loop) {
      if ((center(b,axis)-center(a,axis))*forward <= 0 ||
          (end[axis]-start[axis])*forward < 16 ||
          (path[3][axis]-start[axis])*forward < 2.7 ||
          (end[axis]-path.at(-4)[axis])*forward < 2.7) fail('wrong flow direction or tangent');
      const straight = rules.lanes || listed(rules.straight,e);
      if (straight && (points.length !== 2 || Math.abs(start[cross]-end[cross]) > .1 ||
          Math.abs(center(a,cross)-center(b,cross)) > .1)) fail('expected a straight run');
      if (listed(rules.turn,e)) {
        const departure = p => Math.abs((p.x-start.x)*(end.y-start.y) -
          (p.y-start.y)*(end.x-start.x)) / distance(start,end);
        if (Math.abs(center(a,cross)-center(b,cross)) < 32 || Math.abs(start[cross]-end[cross]) < 20 ||
            !path.some(p=>departure(p) >= 2)) fail('expected a lane change');
      }
    } else if (!path.some(p=>!nearBox(p,a,12))) fail('collapsed loop');
    if (abrupt(path)) fail('abrupt turn');
    if (sharedRun(path,cells,i)) fail('overlapping lanes');
    for (const [id,p] of [[source,start],[target,end]]) {
      const existing = ports.get(id) ?? [];
      if (existing.some(q=>distance(p,q) < 10)) fail('ports too close at '+id);
      existing.push(p);
      ports.set(id,existing);
    }
    for (const node of scene.nodes) {
      const shape = shapes.get(node.id);
      if (path.slice(2,-2).some(p => nearBox(p,node,0) &&
          containsPoint(shape,node,p.x-center(node,'x'),p.y-center(node,'y')))) fail('route cuts through '+node.id);
    }
  }
  if (rules.lanes) {
    const mid = center(boxes.get(model.nodes[0].id),cross);
    const lanes = scene.edges.map(e=>e.points[0][cross]-mid);
    if (Math.min(...lanes) > -10 || Math.max(...lanes) < 10) failures.set('lanes','expected lanes on both sides of center');
  }
  return [...failures.values()];
}

export function drawnRouteFailures(scene,model,drawing,scheme) {
  if (!drawing?.labels || drawing.edges.length !== model.edges.length) return ['missing route measurements'];
  const failures = new Set(), reported = new Set(), cells = new Map();
  for (const label of drawing.labels) {
    if (!label.visible || label.x < 0 || label.y < 0 || label.x+label.width > scene.width ||
        label.y+label.height > scene.height) failures.add('hidden or clipped label');
    if (label.edge && scene.nodes.some(n => label.x < n.x+n.width && label.x+label.width > n.x &&
        label.y < n.y+n.height && label.y+label.height > n.y)) failures.add('edge label overlaps a node');
  }
  for (const [i,e] of model.edges.entries()) {
    const trace = drawing.edges[i]?.trace;
    const fail = why => {
      if (!reported.has(why)) failures.add(why+' on '+e.source+' → '+e.target+' (#'+(i+1)+')');
      reported.add(why);
    };
    if (!trace) { fail('missing continuous SVG route'); continue; }
    const path = trace.samples;
    const declared = walk(scene.edges[i].points,path.length-1);
    if (!declared || Math.abs(declared.length-trace.length) > .75 ||
        path.some((p,k)=>distance(p,declared.samples[k]) > .75)) fail('drawn path differs from scene');
    if (abrupt(path)) fail('abrupt SVG turn');
    if (sharedRun(path,cells,i)) fail('overlapping SVG lanes');
    if (e.directed && trace.end !== 'arrow' || e.startTip && trace.start !== 'arrow') fail('misplaced or unclear arrowhead');
    if (scheme && e.directed && !e.startTip && trace.start !== 'port') fail('missing source port');
    if (path.some(p=>drawing.labels.some(label=>nearBox(p,label,2)))) fail('route obscures text');
    if (e.label && !drawing.labels.some(label => label.edge && label.source === e.source &&
        label.target === e.target && path.some(p=>nearBox(p,label,20)))) fail('label too far from its route');
    if (drawing.labels.some(label => label.edge && path.some((p,k) =>
        ((e.directed && k >= path.length-15) || (e.startTip && k <= 14)) && nearBox(p,label,6)))) {
      fail('arrowhead crowds edge label');
    }
  }
  return [...failures];
}
