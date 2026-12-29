import { inspectFlowDrawing } from './flow-drawing.mjs';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const directory = fileURLToPath(new URL('.', import.meta.url));
async function bounded(operation) {
  let timer;
  try{return await Promise.race([operation,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('reference browser evaluation timeout')),10000);})]);}
  finally{clearTimeout(timer);}
}
export async function createBrowser() {
  const dist = resolve(directory, 'node_modules/mermaid/dist');
  const server = createServer(async (req,res) => {
    try {
      if (req.url === '/') { res.setHeader('Content-Type','text/html'); res.end('<!doctype html><html><body></body></html>'); return; }
      const target=resolve(dist, '.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
      if (!target.startsWith(dist+sep)) { res.writeHead(403).end(); return; }
      res.setHeader('Content-Type', target.endsWith('.mjs') || target.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
      res.end(await readFile(target));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes);});
  const origin=`http://127.0.0.1:${server.address().port}`;
  let browser;
  try { browser=await chromium.launch({headless:true}); } catch(error) { server.close(); throw error; }
  const context=await browser.newContext({viewport:{width:1280,height:960},deviceScaleFactor:1,locale:'en-US',timezoneId:'UTC',colorScheme:'light',serviceWorkers:'block'});
  await context.route('**/*',route=> new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
  return {
    version: browser.version(),
    async page() { const page=await context.newPage(); page.setDefaultTimeout(10000); await page.goto(origin); return page; },
    async close() { await browser.close(); await new Promise(yes=>server.close(yes)); },
  };
}
export async function observe(browser, source, config, { render=false, recordPalette=false, recordFlow=false }={}) {
  const page=await browser.page();
  try {
    const result=await bounded(page.evaluate(async ({source,config,render,recordPalette,recordFlow})=>{
      const {default:mermaid}=await import('/mermaid.esm.min.mjs');
      mermaid.initialize(config);
      let parsed;
      try { parsed=await mermaid.parse(source,{suppressErrors:true}); }
      catch(error) { return {accepted:false,error:String(error.message)}; }
      if (!parsed) return {accepted:false};
      if (parsed.diagramType === 'xychart') {
        // Public rendered output only. The zero tick, not the padded rectangle bottom, anchors values.
        const {svg} = await mermaid.render('asraiOracle', source);
        document.body.innerHTML = svg;
        await document.fonts.ready;
        const boxes = selector => [...document.querySelectorAll('svg ' + selector)].map(el => {
          const {x, y, width, height} = el.getBoundingClientRect();
          return {text: el.textContent.trim(), center: x + width / 2, y, width, height};
        });
        const labels = boxes('text');
        const ticks = boxes('.ticks :is(line,path)').filter(t => t.width && !t.height);
        const tick = value => {
          const label = labels.find(l => l.text === String(value));
          const matches = ticks.filter(t => label && Math.abs(t.y - label.y - label.height / 2) < 4);
          if (matches.length !== 1) throw new Error('Missing XY tick ' + value);
          return matches[0].y;
        };
        const zero = tick(0), span = zero - tick(10);
        if (!(span > 0)) throw new Error('Invalid XY range');
        const bars = boxes('[class^="bar-plot-"] rect').sort((a,b) => a.center - b.center).map(rect => {
          const label = labels.find(l => l.y > zero && Math.abs(l.center - rect.center) < 3);
          if (!label || !rect.width || !rect.height) throw new Error('Missing XY bar or category');
          return {label: label.text, value: Number(((zero - rect.y) * 10 / span).toFixed(3))};
        });
        return {accepted:true, diagramType:parsed.diagramType, svg,
          model:{type:'xychart', orientation:'vertical', domain:[0,10], bars}, visual:{tickSpan:span}};
      }
      // Reference-only observation adapter. DB methods are version-specific, never product APIs.
      const diagram=await mermaid.mermaidAPI.getDiagramFromText(source);
      const db=diagram.db;
      const raw=db.getVertices();
      const vertices=raw instanceof Map ? [...raw.values()] : Object.values(raw);
      const shape={square:'rect',rect:'rect',round:'rounded',rounded:'rounded',diamond:'diamond'};
      const model={type:'flowchart',direction:db.getDirection()==='TD'?'TB':db.getDirection(),
        nodes:vertices.map(v=>({id:v.id,label:v.text??v.id,shape:shape[v.type]??v.type??'rect'})),
        edges:db.getEdges().map(e=>({source:e.start,target:e.end,label:e.text??'',directed:e.type!=='arrow_open'}))};
      const groups=db.getSubGraphs();
      if (groups.length) {
        const groupIds=new Set(groups.map(({id})=>id));
        const parents=new Map();
        for (const {id,nodes} of groups) {
          for (const member of nodes) if (groupIds.has(member)) parents.set(member,id);
        }
        model.subgraphs=groups.map(({id,title,nodes})=>({
          id,label:title,parentId:parents.get(id)??null,nodeIds:nodes.filter(member=>!groupIds.has(member)),
        }));
      }
      const result={accepted:true,diagramType:parsed.diagramType,model};
      if (render) {
        const {svg}=await mermaid.render('asraiOracle',source);
        document.body.innerHTML=svg;
        await document.fonts.ready;
        result.svg=svg;
        const element=document.querySelector('svg');
        result.visual={viewBox:element.getAttribute('viewBox'),nodeCount:element.querySelectorAll('g.node').length,edgeCount:element.querySelectorAll('path.flowchart-link').length};
        if (recordFlow) {
          // Observe the returned SVG, including the computed animation, without reading implementation code.
          const tip = (path, side) => {
            const url = path.getAttribute('marker-' + side);
            if (!url) return null;
            return ['point', 'circle', 'cross'].find(name => url.includes('-' + name)) ?? 'unknown';
          };
          result.visual.links = [...element.querySelectorAll('path.flowchart-link')].map(path => {
            const style = getComputedStyle(path);
            return {
              id: path.getAttribute('data-id'), start: tip(path, 'start'), end: tip(path, 'end'),
              width: style.strokeWidth, dash: style.strokeDasharray, color: style.stroke,
              animation: style.animationName, duration: style.animationDuration,
            };
          });
          result.visual.nodes = [...element.querySelectorAll('g.node')].map(node => {
            const text = node.querySelector('text');
            const shape = node.querySelector('.label-container');
            const rect = node.getBoundingClientRect();
            return {
              // Wrapped rows have no intervening whitespace in SVG textContent.
              text: text?.querySelector(':scope > tspan.row')
                ? [...text.querySelectorAll(':scope > tspan.row')].map(row => row.textContent).join(' ')
                : text?.textContent,
              fill: shape && getComputedStyle(shape).fill,
              weight: text && getComputedStyle(text.querySelector('tspan:last-child tspan') ?? text).fontWeight,
              x: rect.x + rect.width / 2, y: rect.y + rect.height / 2,
            };
          });
        }
        if (recordPalette) {
          const colors = (selector, property) => [...element.querySelectorAll(selector)].map((shape) => getComputedStyle(shape)[property]);
          result.visual.palette = {
            nodeFill: colors('g.node > .label-container', 'fill'),
            nodeBorder: colors('g.node > .label-container', 'stroke'),
            nodeText: colors('g.node text', 'fill'),
            connector: colors('path.flowchart-link', 'stroke'),
            arrowhead: colors('marker path', 'fill'),
            edgeText: colors('g.edgeLabel text', 'fill'),
            groupBorder: colors('g.cluster > rect', 'stroke'),
            groupText: colors('g.cluster-label text', 'fill'),
          };
        }
        if (groups.length) {
          result.visual.subgraphs=[...element.querySelectorAll('g.cluster')].map(group=>({
            id:group.id.replace(/^asraiOracle-/, ''),
            label:group.querySelector('.cluster-label')?.textContent.trim(),
            hasBounds:(group.querySelector('rect')?.width.baseVal.value ?? 0)>0 &&
              (group.querySelector('rect')?.height.baseVal.value ?? 0)>0,
          }));
        }
      }
      return result;
    },{source,config,render,recordPalette,recordFlow}));
    if (result.svg) result.svgSha256=createHash('sha256').update(result.svg).digest('hex');
    return result;
  } finally { await page.close(); }
}
export async function inspectSvg(browser, svg, { recordPalette=false, recordFrame=false, markerProgress, route, inspectFlow=false, nodeStudy, routes, xy=false }={}) {
  const page=await browser.page();
  try {
    // Inspect as inert XML before attaching to a DOM. No candidate script is executed.
    const inspected=await bounded(page.evaluate(({svg,recordPalette,recordFrame,markerProgress,route,inspectFlow,xy})=>{
      const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
      const failures=[];
      if (doc.querySelector('parsererror') || doc.documentElement.localName!=='svg' || doc.documentElement.namespaceURI!=='http://www.w3.org/2000/svg') return {failures:['invalid SVG XML']};
      const allowed=new Set(['svg','g','rect','circle','ellipse','polygon','polyline','line','path','text','tspan','defs','marker','title','desc']);
      const attributes=new Set(['xmlns','id','role','aria-labelledby','aria-label','data-node-id','data-node-shape','data-edge-source','data-edge-target','viewBox','width','height','x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','d','points','transform','fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-dasharray','opacity','fill-opacity','stroke-opacity','font-family','font-size','font-weight','text-anchor','dominant-baseline','dx','dy','marker-start','marker-mid','marker-end','markerWidth','markerHeight','refX','refY','orient','markerUnits','preserveAspectRatio']);
      if (inspectFlow) attributes.add('stroke-dashoffset');
      attributes.add('data-subgraph-id');
      attributes.add('data-subgraph-shape');
      if (recordFrame) {
        attributes.add('data-completion-node-id');
        attributes.add('data-animation-marker');
      }
      for (const el of doc.querySelectorAll('*')) {
        if (!allowed.has(el.localName)) failures.push('unsafe or unsupported SVG element');
        for (const attr of el.attributes) {
          if(!attributes.has(attr.name) || /[\\\u0000-\u001f]/.test(attr.value)) failures.push('unsafe or unsupported SVG attribute');
          if (/^on/i.test(attr.name) || /href$/i.test(attr.name) || /(?:javascript:|data:|https?:|@import|expression\s*\()/i.test(attr.value) && attr.name!=='xmlns' || /url\s*\(/i.test(attr.value) && !/^url\(#[A-Za-z_][\w.-]*\)$/.test(attr.value)) failures.push('unsafe SVG attribute');
        }
      }
      if (failures.length) return {failures:[...new Set(failures)]};
      document.body.append(document.importNode(doc.documentElement,true));
      const svgElement=document.querySelector('svg');
      if (xy) return {failures};
      const visible=el=>{
        for(let current=el;current&&current!==document.body;current=current.parentElement){const style=getComputedStyle(current);if(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0)return false;}
        return true;
      };
      const opacityOf = (element) => {
        let opacity = 1;
        for (let current = element; current && current !== document.body; current = current.parentElement) {
          opacity *= Number(getComputedStyle(current).opacity);
        }
        return opacity;
      };
      const painted=color=>color!=='none' && !/^rgba\(.*,[ ]*0\)$/.test(color);
      const matrixFor=el=>svgElement.getCTM().inverse().multiply(el.getCTM());
      const bounds=(el,matrix=matrixFor(el))=>{
        const b=el.getBBox();
        const points=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix));
        const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y));
        return {x,y,width:Math.max(...points.map(p=>p.x))-x,height:Math.max(...points.map(p=>p.y))-y};
      };
      const nodePaint = [];
      const nodeOpacities = [];
      const labelBounds = [];
      let colorContext;
      if (recordFrame) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        colorContext = canvas.getContext('2d', { willReadFrequently: true });
      }
      const visibleColor = (color) => {
        if (color === 'none') return null;
        colorContext.clearRect(0, 0, 1, 1);
        colorContext.fillStyle = 'transparent';
        colorContext.fillStyle = color;
        colorContext.fillRect(0, 0, 1, 1);
        const rgba = colorContext.getImageData(0, 0, 1, 1).data;
        return rgba[3] > 0 ? rgba.join(',') : null;
      };
      // Sample the union of the actual filled outlines in diagram coordinates.
      // A cylinder's internal rim and the bars in a subroutine are not ports.
      const outlines = new Map();
      function checkAttachment(id, point) {
        const parts = outlines.get(id);
        if (!parts) return; // Subgraph endpoints have a separate frame check.
        const inside = p => parts.some(({ el, inverse }) => el.isPointInFill(p.matrixTransform(inverse)));
        const center = inside(point);
        for (let i = 0; i < 16; i++) {
          const angle = i * Math.PI / 8;
          if (inside(new DOMPoint(point.x + Math.cos(angle), point.y + Math.sin(angle))) !== center) return;
        }
        failures.push('SVG edge endpoint detached from drawn outline: ' + id);
      }
      const nodes=[...svgElement.querySelectorAll('g[data-node-id]')].map(group=>{
        const shape=group.querySelector('[data-node-shape]');
        if(!shape){failures.push('SVG node is missing its shape');return {id:group.getAttribute('data-node-id')};}
        const b=bounds(shape);
        if(!visible(shape))failures.push('SVG node is invisible');
        const parts = shape.matches('g') ? [...shape.querySelectorAll('rect,circle,ellipse,polygon,path')] : [shape];
        outlines.set(group.dataset.nodeId, parts.filter(el => {
          const style = getComputedStyle(el);
          return el instanceof SVGGeometryElement && visible(el) && !el.closest('defs,marker') &&
            (painted(style.fill) && Number(style.fillOpacity) > 0 ||
             painted(style.stroke) && Number(style.strokeOpacity) > 0 && parseFloat(style.strokeWidth) > 0);
        }).map(el => ({ el, inverse: matrixFor(el).inverse() })));
        if (recordFrame) {
          const style = getComputedStyle(shape);
          const fill = Number(style.fillOpacity) > 0 ? visibleColor(style.fill) : null;
          const stroke = Number(style.strokeOpacity) > 0 && Number.parseFloat(style.strokeWidth) > 0
            ? visibleColor(style.stroke) : null;
          nodePaint.push({ id: group.getAttribute('data-node-id'), fill, stroke });
          const opacity = opacityOf(shape);
          nodeOpacities.push({ id: group.getAttribute('data-node-id'), fill: opacity * Number(style.fillOpacity),
            stroke: opacity * Number(style.strokeOpacity) });
          if (fill === null && stroke === null) failures.push('SVG node paint is invisible');
        }
        const texts=[...group.querySelectorAll(recordFrame ? 'text:not([data-completion-node-id])' : 'text')];
        for(const text of texts){const t=bounds(text);if(!visible(text)||getComputedStyle(text).fill==='none')failures.push('SVG label is invisible');if(t.x<b.x-2||t.y<b.y-2||t.x+t.width>b.x+b.width+2||t.y+t.height>b.y+b.height+2)failures.push('SVG label outside node bounds');}
        if (recordFrame) labelBounds.push(...texts.map(text => bounds(text)));
        return {id:group.getAttribute('data-node-id'),...b,label:texts.map(t=>t.textContent).join('')};
      });
      const arrowhead = [];
      const edgePaths = [];
      const edgePaint = [];
      let drawnRoute;
      const uniformScale = ({ a, b, c, d }) => {
        const scale = Math.hypot(a, b);
        const limit = 1e-6 * scale;
        return Number.isFinite(scale) && scale > 0 && Math.abs(Math.hypot(c, d) - scale) <= limit &&
          Math.abs((a * c + b * d) / scale) <= limit ? scale : 0;
      };
      const markerTargets = [];
      const edges=[...svgElement.querySelectorAll('path[data-edge-source][data-edge-target]')].map(path=>{
        const matrix=matrixFor(path),length=path.getTotalLength();
        const first=path.getPointAtLength(0),last=path.getPointAtLength(length);
        const start=first.matrixTransform(matrix),end=last.matrixTransform(matrix);
        checkAttachment(path.dataset.edgeSource, start);
        checkAttachment(path.dataset.edgeTarget, end);
        if(!visible(path)||getComputedStyle(path).stroke==='none'||Number.parseFloat(getComputedStyle(path).strokeWidth)<=0)failures.push('SVG edge is invisible');
        const marker=/^url\(#([A-Za-z_][\w.-]*)\)$/.exec(path.getAttribute('marker-end')??'');
        const markerElement=marker?svgElement.querySelector(`[id="${marker[1]}"]`):null;
        if (recordFrame) {
          const source = path.getAttribute('data-edge-source');
          const target = path.getAttribute('data-edge-target');
          const scale = uniformScale(matrix);
          const style = getComputedStyle(path);
          const arrows = [...(markerElement?.querySelectorAll('path, polygon, polyline, line, rect, circle, ellipse') ?? [])];
          // A highlighted edge may reference its own recolored copy of the static marker.
          const arrowGeometry = markerElement && [markerElement, ...markerElement.querySelectorAll('*')].map(el => [
            el.localName, el.childElementCount, ...el.getAttributeNames().sort()
              .filter(name => name !== 'id' && name !== 'fill').map(name => [name, el.getAttribute(name)]),
          ]);
          edgePaint.push({
            source, target, arrowGeometry, stroke: visibleColor(style.stroke), width: Number.parseFloat(style.strokeWidth) * scale,
            opacity: opacityOf(path) * Number(style.strokeOpacity), dash: style.strokeDasharray,
            arrows: arrows.map(shape => {
              const paint = getComputedStyle(shape);
              return { fill: visibleColor(paint.fill), opacity: visible(shape) ? opacityOf(shape) * Number(paint.fillOpacity) : 0 };
            }),
          });
          if (route && source === route.source && target === route.target && scale) {
            // Sample each expected corner at its distance from the source along the actual SVG.
            let offset = 0;
            const points = route.routed.points.map(([x, y], i, vertices) => {
              if (i) offset += Math.hypot(x - vertices[i - 1][0], y - vertices[i - 1][1]);
              const point = path.getPointAtLength(offset / scale).matrixTransform(matrix);
              return { x: point.x, y: point.y };
            });
            drawnRoute = { points, length: length * scale };
          }
          edgePaths.push({
            source, target,
            data: path.getAttribute('d'), matrix: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
            straight: Math.abs(length - Math.hypot(last.x - first.x, last.y - first.y)) <= 0.01,
          });
          if (markerProgress !== undefined && markerElement?.localName === 'marker') {
            const point = path.getPointAtLength(length * markerProgress).matrixTransform(matrix);
            markerTargets.push({ source, target, x: point.x, y: point.y });
          }
        }
        if (recordPalette && markerElement?.localName === 'marker') {
          const shapes = [...markerElement.querySelectorAll('path, polygon, polyline, line, rect, circle, ellipse')];
          arrowhead.push(...(shapes.length ? shapes.map((shape) => getComputedStyle(shape).fill) : ['none']));
        }
        return {source:path.getAttribute('data-edge-source'),target:path.getAttribute('data-edge-target'),directed:markerElement?.localName==='marker',points:[{x:start.x,y:start.y},{x:end.x,y:end.y}]};
      });
      const edgeLabels=[...svgElement.querySelectorAll('text[data-edge-source][data-edge-target]')].map(text=>({source:text.getAttribute('data-edge-source'),target:text.getAttribute('data-edge-target'),label:text.textContent}));
      const subgraphs=[...svgElement.querySelectorAll('[data-subgraph-id]')].map(group=>{
        const id=group.getAttribute('data-subgraph-id');
        const frames=group.querySelectorAll(':scope > [data-subgraph-shape]');
        const labels=group.querySelectorAll(':scope > text');
        const [frame]=frames, [label]=labels;
        if (group.localName!=='g' || group.closest('defs,marker') || frames.length!==1 ||
            !frame.matches('rect[data-subgraph-shape="true"]') || labels.length!==1) {
          failures.push('SVG subgraph needs one rectangular frame and one text label');
          return {id};
        }
        const rect=bounds(frame),text=bounds(label);
        const style=getComputedStyle(frame),labelStyle=getComputedStyle(label);
        if (!visible(frame)||!painted(style.stroke)||Number(style.strokeOpacity)===0||!(Number.parseFloat(style.strokeWidth)>0)) {
          failures.push('SVG subgraph border is invisible');
        }
        if (!visible(label)||!painted(labelStyle.fill)||Number(labelStyle.fillOpacity)===0||text.width<=0||text.height<=0) {
          failures.push('SVG subgraph label is invisible');
        }
        if (text.x<rect.x-1||text.y<rect.y-1||text.x+text.width>rect.x+rect.width+1||text.y+text.height>rect.y+rect.height+1) {
          failures.push('SVG subgraph label outside its boundary');
        }
        return {id,...rect,label:label.textContent};
      });
      const viewBox=svgElement.viewBox.baseVal;
      if(viewBox.x!==0||viewBox.y!==0||viewBox.width<=0||viewBox.height<=0)failures.push('SVG viewBox must start at zero with positive dimensions');
      for(const text of svgElement.querySelectorAll('text')) {
        const b=bounds(text);
        if(!visible(text)||getComputedStyle(text).fill==='none')failures.push('SVG text is invisible');
        if(b.x<0||b.y<0||b.x+b.width>viewBox.width||b.y+b.height>viewBox.height)failures.push('SVG text outside canvas');
      }
      const result = {failures:[...new Set(failures)],text:[...svgElement.querySelectorAll('text')].map(t=>t.textContent).join('\n'),edgeLabels,scene:{width:viewBox.width,height:viewBox.height,nodes,edges,...(subgraphs.length?{subgraphs}:{})}};
      if (recordFrame) {
        const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width &&
          a.y < b.y + b.height && b.y < a.y + a.height;
        const paintsBefore = (first, last) => Boolean(first?.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING);
        const nodeShapes = [...svgElement.querySelectorAll('[data-node-shape]')];
        const completedNodes = [];
        const drawnChecks = [];
        for (const mark of svgElement.querySelectorAll('[data-completion-node-id]')) {
          const id = mark.getAttribute('data-completion-node-id');
          const node = nodes.find((entry) => entry.id === id);
          if (mark.parentElement?.getAttribute('data-node-id') !== id ||
              mark.closest('defs,marker') || !node) {
            failures.push(`invalid visible completion checkmark for ${id}`);
            continue;
          }
          const box = bounds(mark);
          const style = getComputedStyle(mark);
          if (mark.localName === 'path') {
            const matrix = matrixFor(mark);
            const scale = uniformScale(matrix);
            const length = mark.getTotalLength();
            const strokeWidth = Number.parseFloat(style.strokeWidth) * scale;
            const pad = strokeWidth / 2;
            if (!visible(mark) || style.fill !== 'none' || visibleColor(style.stroke) !== '22,101,52,255' ||
                !paintsBefore(mark.parentElement.querySelector('[data-node-shape]'), mark) ||
                Number(style.strokeOpacity) * opacityOf(mark) !== 1 || style.strokeLinecap !== 'round' || style.strokeLinejoin !== 'round' ||
                style.strokeDasharray !== 'none' || !scale || Math.abs(strokeWidth - 2) > 0.25 ||
                !Number.isFinite(length) || length <= 0 || box.x - pad < node.x || box.y - pad < node.y ||
                box.x + box.width + pad > node.x + node.width || box.y + box.height + pad > node.y + node.height) {
              failures.push(`invalid visible drawn check for ${id}`);
            }
            const points = [0, 0.25, 0.5, 0.75, 1].map(fraction => {
              const { x, y } = mark.getPointAtLength(length * fraction).matrixTransform(matrix);
              return { x, y };
            });
            drawnChecks.push({ id, length: length * scale, points });
            continue;
          }
          if (mark.localName !== 'text' || mark.textContent.trim() !== '✓' || !visible(mark) || !visibleColor(style.fill) ||
              Number(style.fillOpacity) <= 0 || box.width <= 0 || box.height <= 0 ||
              box.x < node.x || box.y < node.y || box.x + box.width > node.x + node.width ||
              box.y + box.height > node.y + node.height) {
            failures.push(`invalid visible completion checkmark for ${id}`);
          }
          completedNodes.push(id);
        }
        const markers = [];
        for (const marker of svgElement.querySelectorAll('[data-animation-marker]')) {
          const style = getComputedStyle(marker);
          if (!marker.matches('circle[data-animation-marker="true"]') || marker.closest('defs,marker') ||
              !visible(marker) || !visibleColor(style.fill) || Number(style.fillOpacity) <= 0 ||
              marker.r.baseVal.value <= 0) {
            failures.push('invalid visible animation marker');
            continue;
          }
          const matrix = matrixFor(marker);
          const box = bounds(marker, matrix);
          const { width, height } = box;
          // A diagonal line can have positive bounds along both axes.
          const determinant = matrix.a * matrix.d - matrix.b * matrix.c;
          if (!Number.isFinite(determinant) || determinant === 0 ||
              !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
            failures.push('invalid visible animation marker');
            continue;
          }
          const center = new DOMPoint(marker.cx.baseVal.value, marker.cy.baseVal.value).matrixTransform(matrix);
          const radius = marker.r.baseVal.value * uniformScale(matrix);
          const circleBounds = { x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2 };
          markers.push({
            source: marker.getAttribute('data-edge-source'), target: marker.getAttribute('data-edge-target'),
            x: center.x, y: center.y, radius, fill: visibleColor(style.fill),
            opaque: Number(style.fillOpacity) * opacityOf(marker) === 1 && visibleColor(style.fill)?.endsWith(',255'),
            aboveNodes: nodeShapes.every(shape => paintsBefore(shape, marker)),
            clearsLabels: !labelBounds.some(label => overlaps(label, circleBounds)),
          });
        }
        Object.assign(result, { nodePaint, nodeOpacities, edgePaths, edgePaint, drawnRoute, completedNodes, drawnChecks, markers, markerTargets,
          failures: [...new Set(failures)] });
      }
      if (recordPalette) {
        const colors = (selector, property) => [...svgElement.querySelectorAll(selector)].map((shape) => getComputedStyle(shape)[property]);
        result.palette = {
          nodeFill: colors('[data-node-shape]', 'fill'),
          nodeBorder: colors('[data-node-shape]', 'stroke'),
          nodeText: colors('g[data-node-id] text', 'fill'),
          connector: colors('path[data-edge-source][data-edge-target]', 'stroke'),
          arrowhead,
          edgeText: colors('text[data-edge-source][data-edge-target]', 'fill'),
          groupBorder: colors('[data-subgraph-shape]', 'stroke'),
          groupText: colors('g[data-subgraph-id] > text', 'fill'),
        };
      }
      if (recordPalette || recordFrame || inspectFlow) result.title = svgElement.querySelector(':scope > title')?.textContent;
      return result;
    },{svg,recordPalette,recordFrame,markerProgress,route,inspectFlow,xy}));
    if (xy && !inspected.failures.length) return await bounded(page.evaluate(measureBars));
    if (inspectFlow && !inspected.failures.length) inspected.flow = await bounded(page.evaluate(inspectFlowDrawing, {study:nodeStudy, routes}));
    return inspected;
  } finally { await page.close(); }
}


// Runs in Chromium after the common inert XML and attribute checks. XY001 uses a
// small flat drawing vocabulary so no metadata, clipping or transforms can hide a bar.
function measureBars() {
  const svg = document.querySelector('svg');
  const fail = message => ({failures: [message]});
  const profile = {
    svg: ['xmlns','role','width','height','viewBox'],
    title: [],
    rect: ['x','y','width','height','fill'],
    line: ['x1','y1','x2','y2','stroke','stroke-width'],
    text: ['x','y','fill','font-size','text-anchor','dominant-baseline','font-family'],
  };
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    const allowed = profile[el.localName];
    if (!allowed || el.namespaceURI !== svg.namespaceURI || (el !== svg && (el.parentElement !== svg || el.localName === 'svg')) ||
        el.getAttributeNames().some(name => !allowed.includes(name))) return fail('unsupported XY drawing');
  }
  const {x, y, width, height} = svg.viewBox.baseVal;
  if (x || y || !width || !height || Number(svg.getAttribute('width')) !== width ||
      Number(svg.getAttribute('height')) !== height || svg.getAttribute('role') !== 'img' ||
      svg.querySelectorAll('title').length !== 1) return fail('invalid XY viewport or accessible image');
  const elements = tag => [...svg.querySelectorAll(tag)];
  const rects = elements('rect'), lines = elements('line'), texts = elements('text');
  if (rects.length !== 3 || lines.length !== 2 || texts.length !== 5) return fail('missing or extra XY marks');
  const context = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
  for (const el of [...rects, ...lines, ...texts]) {
    const style = getComputedStyle(el);
    const color = el.localName === 'line' ? style.stroke : style.fill;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = 'transparent';
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [r,g,b,a] = context.getImageData(0, 0, 1, 1).data;
    if (a !== 255 || Math.min(r,g,b) > 230 || color.includes('url(')) return fail('invisible XY paint');
  }
  const box = el => {
    const {x,y,width,height} = el.getBBox();
    return {x,y,width,height};
  };
  if (texts.some(el => el.x.baseVal.numberOfItems !== 1 || el.y.baseVal.numberOfItems !== 1)) {
    return fail('XY labels require one position per word');
  }
  const labels = texts.map(el => ({...box(el), text:el.textContent.trim()}));
  for (const [i, label] of labels.entries()) {
    const {x,y,width:w,height:h} = label;
    if (w <= 0 || h < 8 || x < 0 || y < 0 || x + w > width || y + h > height ||
        labels.slice(0,i).some(b => x < b.x+b.width && x+w > b.x && y < b.y+b.height && y+h > b.y)) {
      return fail('clipped or overlapping XY labels');
    }
  }
  const bars = rects.map(box).sort((a,b) => a.x - b.x);
  const ticks = lines.sort((a,b) => box(a).y - box(b).y);
  const [tenY, zeroY] = ticks.map(el => box(el).y);
  for (const [i, line] of ticks.entries()) {
    const tick = box(line), stroke = parseFloat(getComputedStyle(line).strokeWidth);
    const label = labels.find(l => l.text === (i ? '0' : '10'));
    if (!label || tick.height !== 0 || !(stroke >= 1 && stroke <= 2) ||
        tick.x < 0 || tick.x + tick.width > width || tick.x > bars[0].x ||
        tick.x + tick.width < bars[2].x + bars[2].width ||
        label.x + label.width > tick.x || Math.abs(label.y + label.height / 2 - tick.y) > 3) {
      return fail('XY scale or tick label differs');
    }
  }
  const categories = labels.filter(l => l.y > zeroY).sort((a,b) => a.x - b.x);
  if (categories.length !== 3) return fail('missing XY categories below bars');
  for (const [i, bar] of bars.entries()) {
    const label = categories[i];
    if (Math.abs(label.x + label.width / 2 - bar.x - bar.width / 2) > 2) return fail('misaligned XY category');
    bar.label = label.text;
  }
  return {failures:[], title:svg.querySelector('title').textContent.trim(), scene:{width,height,zeroY,tenY,bars}};
}
