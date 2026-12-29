import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowser, inspectSvg } from '../browser.mjs';
import { readCases } from '../../evaluation/lib/contract.mjs';
import { drawingFlowFailures, dashFailures } from '../../evaluation/lib/flow.mjs';

const cases = await readCases(new Set(['FC042','FC043']),1729);
const graph = id => cases.find(f => f.id === id).graph;
const svg = body => '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="150" viewBox="0 0 360 150" role="img"><title>Control</title>'+body+'</svg>';
const box = '<rect width="100" height="60"/>';
const node = (id, primitive = box, paint = '#eff6ff', bold = 400) =>
  `<g data-node-id="${id}" transform="translate(${id==='A'?10:220} 20)">${primitive.replace(/^(<\w+)/,'$1 data-node-shape="true" fill="'+paint+'" stroke="#31577d"')}<text fill="#172b44" font-size="12" x="35" y="33" font-weight="${bold}">${id}</text></g>`;
const triangle = '<path fill="#475569" d="M0 0 L8 4 L0 8 Z"/>';
const circle = '<circle cx="4" cy="4" r="3" fill="#475569"/>';
const cross = '<line stroke="#475569" x1="0" x2="8" y1="0" y2="8"/><line stroke="#475569" x1="0" x2="8" y1="8" y2="0"/>';

test('transformed SVG paths meet the drawn silhouette, including compound shapes', async t => {
  const browser = await createBrowser();
  t.after(() => browser.close());
  const diamond = '<polygon points="50,0 100,30 50,60 0,30"/>';
  for (const [outline, tip, detached] of [
    [diamond, '25 15', '0 15'],
    ['<polygon points="0,30 20,0 80,0 100,30 80,60 20,60"/>', '10 15', '0 15'],
    ['<circle cx="30" cy="30" r="30"/>', '6 12', '0 12'],
    ['<rect width="100" height="60" rx="30"/>', '6 12', '0 12'],
    ['<rect width="100" height="60" rx="10"/>', '4 2', '0 0'],
    ['<g><path d="M0 10 V50 A50 10 0 0 0 100 50 V10 Z"/><ellipse cx="50" cy="10" rx="50" ry="10"/></g>', '20 2', '20 18'],
    ['<g>'+box+'<line x1="10" x2="10" y1="0" y2="60"/><line x1="90" x2="90" y1="0" y2="60"/></g>', '0 30', '10 30'],
    ['<path d="M0 0 H100 V54 Q75 66 50 54 Q25 42 0 54 Z"/>', '25 48', '25 60'],
  ]) {
    const inspect = (end, start = '-110 30') => inspectSvg(browser, svg(node('A') + node('B', outline) +
      `<path data-edge-source="A" data-edge-target="B" transform="translate(220 20)" d="M${start} L${end}" stroke="black"/>`),
      {inspectFlow:true});
    const valid = await inspect(tip);
    assert.deepEqual(valid.failures, [], outline);
    if (outline === diamond) {
      assert.equal(valid.flow.nodes[1].shape, 'diamond');
      assert.match((await inspect(tip, '-120 30')).failures.join(), /detached.*A/);
    }
    assert.match((await inspect(detached)).failures.join(), /detached.*B/, outline);
  }
});
function connection({marker=triangle, start=false, end=true, width=1.5, pattern='', offset=0}={}) {
  const arrow = '="url(#tip)"';
  return svg(node('A')+node('B')+`<defs><marker id="tip" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto-start-reverse">${marker}</marker></defs>
    <path data-edge-source="A" data-edge-target="B" d="M110 50 L220 50" stroke="#475569" stroke-width="${width}" stroke-dashoffset="${offset}" ${pattern ? 'stroke-dasharray="'+pattern+'"' : ''}${start?' marker-start'+arrow:''}${end?' marker-end'+arrow:''}/>`);
}

test('browser distinguishes widths, gaps, each tip, paint and deterministic dash movement',async t=>{
  const browser=await createBrowser();
  t.after(()=>browser.close());
  async function inspect(source) {
    const drawing=await inspectSvg(browser,source,{inspectFlow:true});
    assert.deepEqual(drawing.failures,[]);
    return drawing.flow;
  }
  const solid=await inspect(connection());
  const background = '<rect width="360" height="150" fill="#ffffff"/>';
  const dotted = connection({pattern:'2 3'});
  const checkDots = async markup => drawingFlowFailures(graph('dotted'),await inspect(markup));
  assert.deepEqual(await checkDots(dotted.replace('</title>','</title>'+background)),[]);
  assert.ok((await checkDots(dotted.replace('</svg>',background+'</svg>'))).length);
  assert.ok((await checkDots(dotted.replace('<marker ','<marker viewBox="50 50 8 8" '))).length);
  assert.ok((await checkDots(dotted.replace('#172b44','#eff6ff'))).length);
  const controls = {
    dotted:{pattern:'2 3'},'dotted-open':{pattern:'2 3',end:false},
    thick:{width:3.5},'thick-open':{width:3.5,end:false},
    'circle-tip':{marker:circle},'cross-tip':{marker:cross},'both-tips':{start:true},
  };
  for (const [id,options] of Object.entries(controls)) {
    const result = await inspect(connection(options));
    assert.deepEqual(drawingFlowFailures(graph(id),result),[],id);
    assert.ok(drawingFlowFailures(graph(id),solid).length,id);
  }
  assert.ok(drawingFlowFailures(graph('dotted'),await inspect(connection(controls['dotted-open']))).length);
  assert.ok(drawingFlowFailures(graph('thick'),await inspect(connection({width:3.5,pattern:'2 3'}))).length);
  const model=graph('edge-motion');
  const animated = offset => inspect(connection({pattern:'9 5',offset}));
  const base=await animated(900), frame=await animated(895.5);
  const dash={source:'A',target:'B',offset:895.5};
  assert.deepEqual(dashFailures(model,base,frame,dash),[]);
  assert.ok(dashFailures(model,base,base,dash).length);
  assert.ok(dashFailures(model,base,frame,{...dash,target:'X'}).length);
  const colored=connection().replaceAll('#475569','#cc0000');
  assert.deepEqual(drawingFlowFailures(graph('edge-stroke'),await inspect(colored)),[]);
  assert.ok(drawingFlowFailures(graph('edge-stroke'),await inspect(colored.replace('#cc0000','#475569'))).length);
  for(const id of ['node-fill','fill-class','bold']){
    const good = id==='bold'?node('A',box,'#eff6ff',700):node('A',box,'#ffeecc');
    assert.deepEqual(drawingFlowFailures(graph(id),await inspect(svg(good))),[]);
    assert.ok(drawingFlowFailures(graph(id),await inspect(svg(node('A')))).length);
  }
  assert.ok((await inspectSvg(browser,connection())).failures.length);
  assert.ok((await inspectSvg(browser,svg('<animate/>'),{inspectFlow:true})).failures.length);
});

test('each new outline is measured independently of metadata and rejects a rectangle',async t=>{
  const browser=await createBrowser();
  t.after(()=>browser.close());
  const examples={
    circle:'<circle cx="50" cy="30" r="30"/>',
    stadium:'<rect width="100" height="60" rx="30" ry="30"/>',
    hexagon:'<polygon points="0,30 20,0 80,0 100,30 80,60 20,60"/>',
    cylinder:'<g><path d="M0 10 V50 A50 10 0 0 0 100 50 V10 Z"/><ellipse cx="50" cy="10" rx="50" ry="10"/></g>',
    subroutine:'<g>'+box+'<line x1="10" x2="10" y1="0" y2="60"/><line x1="90" x2="90" y1="0" y2="60"/></g>',
    document:'<path d="M0 0 H100 V54 Q75 66 50 54 Q25 42 0 54 Z"/>',
  };
  const measure = async primitive=>{
    const d = await inspectSvg(browser,svg(node('A',primitive)),{inspectFlow:true});
    assert.deepEqual(d.failures,[]);
    return d.flow;
  };
  const rect=await measure(box);
  const stretched=await measure('<circle transform="scale(2 1)" cx="25" cy="30" r="30"/>');
  assert.ok(drawingFlowFailures(graph('circle'),stretched).length);
  for(const [id,primitive] of Object.entries(examples)){
    assert.deepEqual(drawingFlowFailures(graph(id),await measure(primitive)),[],id);
    assert.ok(drawingFlowFailures(graph(id),rect).length);
  }
});
