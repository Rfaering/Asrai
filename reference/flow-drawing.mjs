// Runs in the pinned browser, only after the static SVG safety check.
// Read primitives and computed paint. No verdict is inferred from a shape name supplied by the product.
export function inspectFlowDrawing({study, routes}) {
  const svg = document.querySelector('svg');
  const all = (root, selector) => [...root.querySelectorAll(selector)];
  const close = (x, y) => Math.abs(x - y) < 0.1;
  function translatedOnly(el) {
    const { a,b,c,d } = svg.getCTM().inverse().multiply(el.getCTM());
    return a === 1 && d === 1 && !b && !c;
  }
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
    if (!translatedOnly(el) || el.closest('defs,marker') || el.querySelector('[transform]') || !w || !h) return 'invalid';
    const tag = el.localName;
    const children = [...el.children];
    const border = shape => painted(shape, 'stroke') && painted(shape, 'fill');
    if (tag !== 'g' && !border(el)) return 'invalid';
    if (tag === 'circle' && close(w,h)) return 'circle';
    if (tag === 'rect') {
      if (study?.scheme && [el.rx.baseVal.value,el.hasAttribute('ry') ? el.ry.baseVal.value : el.rx.baseVal.value]
          .every(r => r >= 12 && r <= 18 && r < h / 2)) return 'rect';
      if (!study?.scheme && el.rx.baseVal.value === 0 && el.ry.baseVal.value === 0) return 'rect';
      if (w > h && close(el.rx.baseVal.value, h / 2) && close(el.ry.baseVal.value || el.rx.baseVal.value, h / 2)) return 'stadium';
    }
    if (tag === 'polygon' && el.points.length === 4) {
      const vertices = [[x+w/2,y], [x+w,y+h/2], [x+w/2,y+h], [x,y+h/2]];
      const order = [...el.points].map(p => vertices.findIndex(([u,v]) => close(p.x,u) && close(p.y,v)));
      if (!order.includes(-1) && new Set(order).size === 4 &&
          order.every((n,i) => Math.abs(n - order[(i+1)%4]) !== 2)) return 'diamond';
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
    const viewport = marker.hasAttribute('viewBox') ? marker.viewBox.baseVal :
      {x:0, y:0, width:marker.markerWidth.baseVal.value, height:marker.markerHeight.baseVal.value};
    const contains = (x,y) => x >= viewport.x && x <= viewport.x + viewport.width &&
      y >= viewport.y && y <= viewport.y + viewport.height;
    if (box.width <= 0 || box.height <= 0 || !contains(box.x,box.y) ||
        !contains(box.x+box.width,box.y+box.height) ||
        !contains(marker.refX.baseVal.value,marker.refY.baseVal.value) ||
        marker.markerWidth.baseVal.value * box.width < 2 * viewport.width ||
        marker.markerHeight.baseVal.value * box.height < 2 * viewport.height) return 'invalid';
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

  // Measure the exported artwork at its own size and again as a smaller embed.
  // Read client pixels so a transform cannot disguise a shrunken label.
  function iconMetrics(group, shape, label) {
    // The decoration is separate from the outline used for attachment tests.
    const [outline, tile, text] = group.children;
    if (outline !== shape || text !== label || !tile.matches('g[role="presentation"]') ||
        tile.children.length !== 2 || !translatedOnly(tile)) return null;
    const [background, glyph] = tile.children;
    if (!background.matches('rect') || !glyph.matches('path') ||
        !painted(background,'fill') || !painted(glyph,'stroke') ||
        [tile, background, glyph].some(e => e.hasAttribute('aria-label') ||
          e.hasAttribute('aria-labelledby') || e.hasAttribute('data-node-shape') ||
          e.getAttributeNames().some(a => a.startsWith('marker-'))) ||
        [background,glyph].some(e => e.children.length || e.hasAttribute('transform'))) return null;
    const bg = getComputedStyle(background), ink = getComputedStyle(glyph);
    const box = background.getBBox();
    if (box.x || box.y || box.width !== 34 || box.height !== 34 ||
        background.rx.baseVal.value !== 9 || (background.hasAttribute('ry') && background.ry.baseVal.value !== 9) ||
        bg.stroke !== 'none' || ink.fill !== 'none' || ink.strokeWidth !== '2px' ||
        ink.strokeDasharray !== 'none' || ink.strokeLinecap !== 'round' || ink.strokeLinejoin !== 'round' ||
        ['markerStart','markerMid','markerEnd'].some(k => ink[k] !== 'none')) return null;
    return { path: glyph.getAttribute('d'), tile:bg.fill, ink:ink.stroke };
  }

  function measure(group, el, labels) {
    const [label] = labels;
    const decorated = study.icons && group.children.length === 3;
    if (labels.length !== 1 || label.children.length || label.closest('defs,marker') ||
        group.children.length !== (decorated ? 3 : 2) || !translatedOnly(label) || !translatedOnly(el) ||
        !(el.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING)) return null;
    const css = getComputedStyle(label);
    if (css.stroke !== 'none') return null;
    const parts = el.matches('g') ? [...el.children] : [el];
    if (!(parts[0] instanceof SVGGeometryElement)) return null;
    const result = {
      font: parseFloat(css.fontSize), text: css.fill,
      parts: parts.map(part => {
        const paint = getComputedStyle(part);
        return { width: parseFloat(paint.strokeWidth), fill: paint.fill, stroke: paint.stroke };
      }),
      samples: [],
    };
    if (decorated) result.icon = iconMetrics(group,el,label);
    const inverse = parts[0].getScreenCTM().inverse();
    const ink = label.getBoundingClientRect();
    // Probe the sloping decision boundary and the cylinder body, clear of its lid.
    const lid = parts[1]?.getBoundingClientRect();
    result.inside = (!lid || ink.top >= lid.bottom + 4) &&
      [ink.left-4, ink.right+4].every(x => [ink.top-4, ink.bottom+4].every(y =>
        parts[0].isPointInFill(new DOMPoint(x,y).matrixTransform(inverse))));
    for (const scale of [1, .75]) {
      svg.style.transform = 'scale(' + scale + ')';
      const box = el.getBoundingClientRect(), text = label.getBoundingClientRect();
      const tile = decorated && group.children[1].firstElementChild?.getBoundingClientRect();
      result.samples.push({ scale, height: text.height, width: text.width,
        ...(tile && { inset:tile.left-box.left, gap:text.left-tile.right,
          center:(tile.top+tile.bottom-box.top-box.bottom)/2 }),
        left: text.left-box.left, right: box.right-text.right,
        top: text.top-box.top, bottom: box.bottom-text.bottom });
    }
    svg.style.removeProperty('transform');
    return result;
  }
  const nodes = all(svg, 'g[data-node-id]').map(group => {
    const el = group.querySelector('[data-node-shape]');
    const labels = all(group,'text');
    return {
      id: group.dataset.nodeId, shape: outline(el), fill: getComputedStyle(el).fill,
      stroke: getComputedStyle(el).stroke,
      ...(study && { metrics: measure(group, el, labels) }),
      weights: labels.flatMap(text => [text,...all(text,'tspan')].map(t=>getComputedStyle(t).fontWeight)),
      visible: labels.every(t => painted(t,'fill') && t.getBBox().width > 0 &&
        (!!study || [t,...all(t,'tspan')].every(part => getComputedStyle(part).fill === 'rgb(23, 43, 68)'))),
    };
  });
  // Measure the actual viewport and painted apex, not the marker ID or path end.
  // In the connector studies one local marker unit is one scene unit.
  function ornament(path, side) {
    const ref = getComputedStyle(path)[side === 'start' ? 'markerStart' : 'markerEnd'];
    const marker = document.getElementById(/#([\w.-]+)/.exec(ref)?.[1]);
    const shape = marker?.firstElementChild;
    if (!shape || !marker.matches('marker') || marker.children.length !== 1 ||
        marker.getAttribute('markerUnits') !== 'userSpaceOnUse' || !marker.hasAttribute('viewBox') ||
        marker.hasAttribute('transform') || shape.hasAttribute('transform') ||
        !painted(shape,'fill') || getComputedStyle(shape).fill !== getComputedStyle(path).stroke ||
        getComputedStyle(shape).stroke !== 'none') return;
    const box = shape.getBBox(), view = marker.viewBox.baseVal;
    if (!close(view.width,marker.markerWidth.baseVal.value) || !close(view.height,marker.markerHeight.baseVal.value) ||
        box.x < view.x || box.y < view.y || box.x+box.width > view.x+view.width ||
        box.y+box.height > view.y+view.height) return;
    const x = marker.refX.baseVal.value, y = marker.refY.baseVal.value;
    if (!close(y,box.y + box.height/2)) return;
    if (shape.matches('circle') && close(x,box.x + box.width/2) && box.width >= 4 && box.width <= 6) return 'port';
    if (!shape.matches('polygon,path') || !close(x,box.x+box.width) ||
        box.width < 9 || box.width > 14 || box.height < 7 || box.height > 12) return;
    // Sample the nose and both flanks. Moving refX alone leaves a gap.
    const filled = (u,v) => shape.isPointInFill(new DOMPoint(x-u*box.width,y+v*box.height));
    if (filled(.01,0) && [-1,1].every(s => !filled(.1,s*.15) && filled(.65,s*.22))) return 'arrow';
  }
  const toScene = el => svg.getCTM().inverse().multiply(el.getCTM());
  function labelBox(label) {
    const {x,y,width,height} = label.getBBox();
    const at = new DOMPoint(x,y).matrixTransform(toScene(label));
    const edge = label.hasAttribute('data-edge-source');
    return {x:at.x,y:at.y,width,height,edge,source:label.dataset.edgeSource,target:label.dataset.edgeTarget,
      visible:translatedOnly(label) && !label.children.length && painted(label,'fill') &&
        (!edge || getComputedStyle(label).fill === 'rgb(23, 43, 68)') &&
        getComputedStyle(label).stroke === 'none' && height >= 10 && width > 0};
  }
  let remaining = 24000;
  function trace(path) {
    const length = path.getTotalLength(), steps = Math.ceil(length);
    if (!(steps > 0 && steps <= remaining) || getComputedStyle(path).fill !== 'none' ||
        getComputedStyle(path).markerMid !== 'none' || ((path.getAttribute('d') ?? '').match(/m/gi) ?? []).length !== 1) return;
    remaining -= steps;
    const matrix = toScene(path);
    const samples = Array.from({length:steps+1},(_,i) => {
      const {x,y} = path.getPointAtLength(length*i/steps).matrixTransform(matrix);
      return {x,y};
    });
    // A subpixel reversal can flip an auto-oriented arrow even if every
    // sampled position agrees. Check the actual first and last commands.
    const data = path.getAttribute('d');
    const number = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
    const commands = data.match(/[a-df-z][^a-df-z]*/gi) ?? [];
    const parts = commands.map(c => ({op:c[0],args:(c.match(number) ?? []).map(Number)}));
    if (parts[0]?.op !== 'M' || parts[1]?.op !== 'L' || parts.at(-1).op !== 'L' ||
        parts.some(({op,args})=>args.length !== ({M:2,L:2,Q:4,C:6})[op] || !args.every(Number.isFinite))) return;
    function tipAlongPath(side) {
      const start = side === 'start';
      const tip = start ? samples[0] : samples.at(-1);
      const back = start ? samples[3] : samples.at(-4);
      const [x,y] = parts.at(start ? 1 : -2).args.slice(-2);
      const p = new DOMPoint(x,y).matrixTransform(matrix);
      const run = Math.hypot(tip.x-p.x,tip.y-p.y);
      const projection = (tip.x-p.x)*(tip.x-back.x)+(tip.y-p.y)*(tip.y-back.y);
      if (run >= 2 && projection >= .96*run*Math.hypot(tip.x-back.x,tip.y-back.y)) return ornament(path,side);
    }
    return {length,samples,start:tipAlongPath('start'),end:tipAlongPath('end')};
  }
  const paths = all(svg,'path[data-edge-source][data-edge-target]');
  const edges = paths.map(path => {
    const css = getComputedStyle(path);
    const marker = document.getElementById(/#([\w.-]+)/.exec(css.markerEnd)?.[1]);
    return {
      source: path.dataset.edgeSource, target: path.dataset.edgeTarget,
      start: tip(path,'start'), end: tip(path,'end'),
      ...(study?.scheme && {port:ornament(path,'start') === 'port'}),
      ...(routes && {trace:trace(path)}),
      arrowFill: marker?.firstElementChild && getComputedStyle(marker.firstElementChild).fill,
      color: css.stroke, width: parseFloat(css.strokeWidth), dash: css.strokeDasharray,
      offset: parseFloat(css.strokeDashoffset), d: path.getAttribute('d'),
      visible: translatedOnly(path) && !path.closest('defs,marker') && painted(path,'stroke') && path.getTotalLength() > 0,
    };
  });
  const artwork = all(svg,'line,ellipse,rect,circle,path,polygon,polyline,text').filter(el => !el.closest('defs,marker'));
  // The engine paints an opaque white rect behind the entire scene.
  const background = artwork[0];
  const canvas = svg.viewBox.baseVal;
  if (background?.matches('svg > rect') && !background.hasAttribute('transform') &&
      ['x','y','width','height'].every(k => background.getBBox()[k] === canvas[k]) &&
      (study ? painted(background,'fill') : getComputedStyle(background).fill === 'rgb(255, 255, 255)') && getComputedStyle(background).stroke === 'none' &&
      !background.rx.baseVal.value && !background.ry.baseVal.value) artwork.shift();
  const extras = artwork.filter(el =>
    !el.closest('defs,marker,g[data-node-id],g[data-subgraph-id]') && !paths.includes(el) &&
    !el.matches('text[data-edge-source][data-edge-target]'));
  return { nodes, edges, extra: extras.length,
    ...(routes && {labels:all(svg,'text').map(labelBox)}),
    ...(study && { canvas: getComputedStyle(background).fill,
      standalone: (!study.icons || (!svg.matches('[aria-label],[aria-labelledby]') &&
        !svg.querySelector('[aria-label],[aria-labelledby],desc') &&
        svg.querySelectorAll('title').length === 1)) && !svg.hasAttribute('transform') && svg.width.baseVal.value === canvas.width &&
        svg.height.baseVal.value === canvas.height && svg.width.baseVal.unitType === SVGLength.SVG_LENGTHTYPE_NUMBER &&
        svg.height.baseVal.unitType === SVGLength.SVG_LENGTHTYPE_NUMBER &&
        svg.getAttribute('role') === 'img' && !!svg.querySelector(':scope > title')?.textContent.trim() }),
    labelsVisible: all(svg, 'text[data-edge-source]').every(t => painted(t,'fill') && t.getBBox().width > 0 && !t.closest('defs,marker')) };
}
