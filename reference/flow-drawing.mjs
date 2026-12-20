// Runs in the pinned browser, only after the static SVG safety check.
// Read primitives and computed paint. No verdict is inferred from a shape name supplied by the product.
export function inspectFlowDrawing() {
  const svg = document.querySelector('svg');
  const all = (root, selector) => [...root.querySelectorAll(selector)];
  const close = (x, y) => Math.abs(x - y) < 0.1;
  function painted(el, property) {
    const css = getComputedStyle(el);
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      if (Number(getComputedStyle(p).opacity) !== 1) return false;
    }
    return css[property] !== 'none' && !css[property].startsWith('rgba(') &&
      Number(css[property + 'Opacity']) === 1 && (property !== 'stroke' || parseFloat(css.strokeWidth) > 0);
  }
  function outline(el) {
    const { x, y, width: w, height: h } = el.getBBox();
    if (el.closest('defs,marker') || el.querySelector('[transform]') || !w || !h) return 'invalid';
    const tag = el.localName;
    const children = [...el.children];
    const border = shape => painted(shape, 'stroke') && painted(shape, 'fill');
    if (tag !== 'g' && !border(el)) return 'invalid';
    if (tag === 'circle') return 'circle';
    if (tag === 'rect') {
      if (el.rx.baseVal.value === 0 && el.ry.baseVal.value === 0) return 'rect';
      if (w > h && close(el.rx.baseVal.value, h / 2) && close(el.ry.baseVal.value || el.rx.baseVal.value, h / 2)) return 'stadium';
    }
    if (tag === 'polygon' && el.points.length === 6) {
      const points = [...el.points].map(p => [(p.x - x) / w, (p.y - y) / h]);
      const sides = points.every(([u,v], i) => {
        const [u1,v1] = points[(i+1)%6], [u2,v2] = points[(i+2)%6];
        return (u1-u)*(v2-v1) - (v1-v)*(u2-u1) > 0.01;
      });
      if (sides && [[0,.5],[1,.5]].every(([a,b]) => points.some(([u,v]) => close(u,a) && close(v,b))) &&
          [0,1].every(v => points.filter(([a,b]) => a > .05 && a < .95 && close(b,v)).length === 2)) return 'hexagon';
    }
    if (tag === 'g' && children.length === 3 && children[0].matches('rect') && border(children[0])) {
      const [left,right] = children.slice(1).map(line => line.getBBox()).sort((a,b) => a.x-b.x);
      if (children.slice(1).every(line => line.matches('line') && painted(line,'stroke')) &&
          [left,right].every(b => b.width === 0 && close(b.height,h) && close(b.y,y)) &&
          left.x > x && left.x < x+w*.3 && right.x < x+w && right.x > x+w*.7) return 'subroutine';
    }
    // Probe the filled contour, independent of how the path commands were written.
    const inside = (path, a, b) => path.isPointInFill(new DOMPoint(x+a*w,y+b*h));
    if (tag === 'path' && /[cqst]/i.test(el.getAttribute('d')) &&
        [.05,.25,.5,.75,.95].every(a => inside(el,a,.05) && inside(el,a,.7))) {
      const wave = [.01,.25,.5,.75,.99].map(a => inside(el,a,.92));
      if (wave[1] !== wave[3] && wave[0] === wave[4]) return 'doc';
    }
    if (tag === 'g' && children.length === 2 && children[0].matches('path') && children[1].matches('ellipse') &&
        children.every(border)) {
      const [body,lid] = children, rim = lid.getBBox();
      if (close(rim.width,w) && close(rim.y,y) && rim.height > h*.1 && rim.height < h*.5 &&
          /[acq]/i.test(body.getAttribute('d')) && inside(body,.5,.99) &&
          [.03,.97].every(a => inside(body,a,.5) && !inside(body,a,.97))) return 'cylinder';
    }
    return 'invalid';
  }

  function tip(path, side) {
    const url = getComputedStyle(path)[side === 'start' ? 'markerStart' : 'markerEnd'];
    if (url === 'none') return null;
    const id = /#([\w.-]+)/.exec(url)?.[1];
    const markers = all(svg,'marker').filter(m => m.id === id);
    if (markers.length !== 1) return 'invalid';
    const [marker] = markers;
    const orient = marker.getAttribute('orient');
    if ((orient !== 'auto-start-reverse' && (side === 'start' || orient !== 'auto')) ||
        marker.markerWidth.baseVal.value <= 0 || marker.markerHeight.baseVal.value <= 0 ||
        marker.querySelector('[transform]')) return 'invalid';
    const [shape, second] = marker.children;
    if (!shape) return 'invalid';
    const box = shape.getBBox();
    if (box.width <= 0 || box.height <= 0) return 'invalid';
    if (shape.matches('line') && second?.matches('line') && marker.children.length === 2) {
      const slope = l => (l.x2.baseVal.value-l.x1.baseVal.value)*(l.y2.baseVal.value-l.y1.baseVal.value);
      const other = second.getBBox();
      if (slope(shape)*slope(second)<0 && [shape,second].every(l=>painted(l,'stroke')) &&
          ['x','y','width','height'].every(k => close(box[k],other[k]))) return 'cross';
    }
    if (second || !painted(shape,'fill')) return 'invalid';
    if (shape.matches('circle')) return 'circle';
    if (shape.matches('path,polygon')) {
      const inside = (u,v) => shape.isPointInFill(new DOMPoint(box.x+box.width*u,box.y+box.height*v));
      if (inside(.1,.2) && inside(.1,.8) && inside(.85,.5) && !inside(.85,.2) && !inside(.85,.8)) return 'arrow';
    }
    return 'invalid';
  }

  const nodes = all(svg, 'g[data-node-id]').map(group => {
    const el = group.querySelector('[data-node-shape]');
    const labels = all(group,'text');
    return {
      id: group.dataset.nodeId, shape: outline(el), fill: getComputedStyle(el).fill,
      stroke: getComputedStyle(el).stroke,
      weights: labels.flatMap(text => [text,...all(text,'tspan')].map(t=>getComputedStyle(t).fontWeight)),
      visible: labels.every(t => painted(t,'fill') && t.getBBox().width > 0),
    };
  });
  const paths = all(svg,'path[data-edge-source][data-edge-target]');
  const edges = paths.map(path => {
    const css = getComputedStyle(path);
    const marker = document.getElementById(/#([\w.-]+)/.exec(css.markerEnd)?.[1]);
    return {
      source: path.dataset.edgeSource, target: path.dataset.edgeTarget,
      start: tip(path,'start'), end: tip(path,'end'),
      arrowFill: marker?.firstElementChild && getComputedStyle(marker.firstElementChild).fill,
      color: css.stroke, width: parseFloat(css.strokeWidth), dash: css.strokeDasharray,
      offset: parseFloat(css.strokeDashoffset), d: path.getAttribute('d'),
      visible: !path.closest('defs,marker') && painted(path,'stroke') && path.getTotalLength() > 0,
    };
  });
  const extras = all(svg,'line,ellipse,rect,circle,path,polygon,polyline,text').filter(el =>
    !el.closest('defs,marker,g[data-node-id],g[data-subgraph-id]') && !paths.includes(el) &&
    !el.matches('text[data-edge-source][data-edge-target]'));
  return { nodes, edges, extra: extras.length,
    labelsVisible: all(svg, 'text[data-edge-source]').every(t => painted(t,'fill') && t.getBBox().width > 0 && !t.closest('defs,marker')) };
}
