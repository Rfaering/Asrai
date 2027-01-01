import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowser } from '../browser.mjs';
import { exercisePreview } from '../../evaluation/lib/preview.mjs';
import { comparePreview } from '../../evaluation/lib/preview-paint.mjs';

// Authored samples, independent of any product renderer or event logic.
const input = '#126183', output = '#9b420c', focus = '#215f47';
const tip = color => '<marker id="tip"><path d="M0 0 L6 4 L0 8 Z" fill="' + color + '"/></marker>';
const node = (id, x, color, width) => '<g data-node-id="' + id + '"><rect data-node-shape="true" x="' + x +
  '" width="40" height="30" fill="#ffffdd" stroke="' + color + '" stroke-width="' + width + '"/></g>';
function sample(edge, width, left, right) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="30"><defs>' + tip(edge) +
    '</defs><path data-edge-source="a" data-edge-target="b" d="M40 15 L80 15" stroke="' + edge +
    '" stroke-width="' + width + '" marker-end="url(#tip)"/>' + left + right + '</svg>';
}
const svg = sample('black', 1, node('a', 0, 'black', 1), node('b', 80, 'black', 1));
const a = sample(output, 2.5, node('a', 0, focus, 4), node('b', 80, output, 2.5));
const b = sample(input, 2.5, node('a', 0, input, 2.5), node('b', 80, focus, 4));
const expected = { target: 'a', transfer: 'b', incoming: [], outgoing: ['b'], scheme: 'light', sample: 'keyboard' };
const model = { nodes: [{ id:'a', label:'Mix' }, { id:'b', label:'Mix' }], edges: [{ source:'a', target:'b' }] };
const scene = { width:120, height:30, nodes: model.nodes.map(({id}, i) => ({ id, x:i*80, y:0, width:40, height:30 })) };

test('browser replays hover, Tab, Escape, transfer and blur in both motion settings', async t => {
  const browser = await createBrowser();
  t.after(() => browser.close());
  const samples = [
    svg, a, svg, b, a, svg, // initial, hover, leave, transfer, rapid return, Escape
    a, a, svg, b,           // Tab, repeatability, Escape, next
    a, svg, a, svg,         // take over and clear with each input
    a, svg, a, svg,         // ignore departures from older inputs
  ];
  async function run(mutate) {
    const count = [0, 0];
    const request = async (operation, {events, reducedMotion}) => {
      assert.equal(operation, 'preview');
      const i = count[Number(reducedMotion)]++;
      if (i === 7) assert.deepEqual(events.at(-1), {type:'focus', id:'a'});
      const result = {status:'ok', scene, targets:['a','b'], svg:samples[i]};
      mutate?.(result, i, reducedMotion);
      return result;
    };
    const result = await exercisePreview({browser, model, expected, rest:{scene,svg}, request, inspect:async () => []});
    assert.deepEqual(count, [samples.length, samples.length]);
    assert.equal(result.svg, a);
  }
  await run();
  await assert.rejects(run(r => { r.targets.reverse(); }), /keyboard targets/);
  await assert.rejects(run((r,i) => { if (i===2) r.svg = a; }), /leave: failed/);
  await assert.rejects(run((r,i) => { if (i===4) r.svg = b; }), /rapid return: stale/);
  await assert.rejects(run((r,i) => { if (i===6) r.svg = svg; }), /keyboard: stale/);
  await assert.rejects(run((r,i) => { if (i===11) r.svg = b; }), /no focus revival: failed/);
  await assert.rejects(run((r,i) => { if (i===13) r.svg = b; }), /no hover revival: failed/);
  await assert.rejects(run((r,i,reduced) => { if (reduced && i===1) r.svg = svg; }), /hover: stale/);
});

test('pinned pulses follow a curved arrow, transfer, clear and respect reduced motion', async t => {
  const browser = await createBrowser();
  t.after(() => browser.close());
  // An authored quadratic bends above the chord. Reflect its symmetry at half length.
  const curve = text => text.replace('M40 15 L80 15', 'M40 15 Q60 1 80 15');
  const page = await browser.page();
  const dot = (x, y, color = output) => '<circle data-edge-source="a" data-edge-target="b" cx="' +
    x + '" cy="' + y + '" fill="' + color + '" r="4"/>';
  const overlay = (text, pulse) => text.replace('</svg>', pulse + '</svg>');
  const mid = dot(60, 8);
  const verify = drawing => page.evaluate(comparePreview, { rest: curve(svg), svg: drawing, ...expected, progress: 0.5 });
  assert.equal(await verify(overlay(curve(a), mid)), null);
  for (const wrong of [dot(60, 15), dot(60, 8, input), mid + mid, '', dot('NaN', 8),
    mid.replace('r="4"', 'r="4" opacity="0"'), mid.replace('source="a"', 'source="b"')]) {
    assert.ok(await verify(overlay(curve(a), wrong)));
  }
  await page.close();

  // Independent straight-line answers for the complete sequence in each mode.
  const views = [svg, ...Array(11).fill(a), b, b, svg, a, svg,
      a, a, a, b, svg, svg, // quiet Tab, Enter, Tab, transfer, toggle, Escape
      a, b, svg, a];        // touch, transfer, toggle, quiet hover
  const run = async mutate => {
    const count = [0, 0];
    const request = async (operation, {events, elapsedMs, reducedMotion}) => {
      assert.equal(operation, 'previewPin');
      const index = count[Number(reducedMotion)]++;
      const view = views[index];
      const ms = elapsedMs % 2000;
      const activated = ['click','enter','tap'].includes(events.at(-1)?.type);
      const moving = !reducedMotion && view !== svg && ms <= 1600 && (ms !== 0 || activated);
      const result = {status:'ok', scene, targets:['a','b'],
        svg: moving ? overlay(view, dot(40 + ms / 40, 15, view === a ? output : input)) : view};
      mutate?.(result, events, elapsedMs, reducedMotion);
      return result;
    };
    const sample = await exercisePreview({browser, model, expected:{...expected, sample:'pin',elapsedMs:800},
      rest:{scene,svg}, request, inspect:async () => []});
    assert.equal(sample.svg, overlay(a, dot(60, 15)));
    assert.deepEqual(count, [views.length, views.length]);
  };
  await run();
  await assert.rejects(run((r,e,ms) => { if (ms === 400) r.svg = overlay(a,dot(70,15)); }), /pulse missed/);
  await assert.rejects(run((r,e,ms) => { if (ms === 600) r.svg = b; }), /ignore hover/);
  await assert.rejects(run((r,e) => { if (e.at(-1)?.type === 'canvas') r.svg = a; }), /canvas: pin did not clear/);
  await assert.rejects(run((r,e,ms,reduced) => {
    if (reduced && ms === 800) r.svg = overlay(a,dot(60,15));
  }), /preview changed/);
});

test('one-hop paint rejects extra neighbors, wrong tips, changed routes, fill or playback', async t => {
  const browser = await createBrowser();
  t.after(() => browser.close());
  const page = await browser.page();
  const extra = node('c', 160, 'black', 1);
  const rest = svg.replace('</svg>', extra + '</svg>');
  const correct = a.replace('</svg>', extra.replace('<g ', '<g opacity="0.35" ') + '</svg>');
  const verify = svg => page.evaluate(comparePreview, { rest, svg, ...expected });
  assert.equal(await verify(correct), null);
  assert.equal(await verify(correct.replaceAll('tip', 'outgoing')), null);
  for (const wrong of [
    correct.replace(' opacity="0.35"', ''), correct.replace(tip(output), tip(input)),
    correct.replace('80 15', '81 15'), correct.replace('#ffffdd', '#ffffff'),
    correct.replace('stroke-width="4"', 'stroke-width="2.5"'),
    correct.replace('</svg>', '<circle r="3"/></svg>'),
    correct.replace('<path data-', '<path stroke-dashoffset="2" data-'),
  ]) assert.ok(await verify(wrong));
});

test('Trace compares selection, directed coverage and paint independently of the product', async t => {
  const browser = await createBrowser();
  t.after(() => browser.close());
  const vacant = (selected, other) => sample('black', 1, selected, other)
    .replace('<path data-', '<path opacity="0.35" data-');
  const dim = id => node(id, id === 'a' ? 0 : 80, 'black', 1).replace('<g ', '<g opacity="0.35" ');
  const onlyA = vacant(node('a', 0, focus, 4), dim('b'));
  const onlyB = vacant(dim('a'), node('b', 80, focus, 4));
  const trace = (anchor, direction, neighbor) => ({
    anchor, direction, nodes: neighbor ? [neighbor] : [], edges: neighbor ? [0] : [],
  });
  const forward = trace('a','both','b');
  // Scripted answers for a single arrow. Empty directions still show the anchor.
  const answers = [
    [svg], [a], [a,null,60], [a,forward,60], [a,forward,60], [a,forward,50],
    [onlyA,trace('a','upstream')], [a,trace('a','downstream','b'),70],
    [a,trace('a','downstream','b')], [a,null,60], [svg], [a], [a,trace('a','downstream','b'),70],
    [onlyB,trace('b','downstream')], [b,trace('b','upstream','a'),60],
    [b,trace('b','both','a'),60], [svg], [svg],
  ];
  const run = async mutate => {
    const count = [0,0];
    const request = async (operation, {events, reducedMotion}) => {
      assert.equal(operation, 'previewTrace');
      const i = count[Number(reducedMotion)]++;
      const [paint, state = null, x] = answers[i];
      if (i === 3) assert.deepEqual(events.at(-1), {type:'view',direction:'both'});
      if (i === 9) assert.deepEqual(events.at(-1), {type:'view',direction:'focus'});
      if (i === 12 || i === 13) assert.equal(events.findLast(e => e.type === 'view').direction, 'downstream');
      if (i === 13) assert.deepEqual(events.at(-1), {type:'tap',id:'b'});
      const dot = '<circle data-edge-source="a" data-edge-target="b" cx="' + x +
        '" cy="15" r="4" fill="' + (paint === b ? input : output) + '"/>';
      const result = {status:'ok', scene, targets:['a','b'], trace:structuredClone(state),
        svg: x && !reducedMotion ? paint.replace('</svg>', dot + '</svg>') : paint};
      mutate?.(result, i, reducedMotion, dot);
      return result;
    };
    const anchors = {a:{upstream:[],downstream:['b']}, b:{upstream:['a'],downstream:[]}};
    await exercisePreview({browser, model, expected:{...expected, sample:'trace', elapsedMs:800, anchors},
      rest:{scene,svg}, request, inspect:async () => []});
    assert.deepEqual(count, [answers.length,answers.length]);
  };
  await run();
  await assert.rejects(run((r,i) => { if (i === 3) r.trace.nodes.push('b'); }), /wrong trace/);
  await assert.rejects(run((r,i) => { if (i === 3) r.trace.edges = []; }), /wrong trace/);
  await assert.rejects(run((r,i) => { if (i === 5) r.trace.anchor = 'b'; }), /wrong trace/);
  await assert.rejects(run((r,i) => { if (i === 6) r.svg = a; }), /upstream:/);
  await assert.rejects(run((r,i) => { if (i === 7) r.svg = r.svg.replace('cx="70"', 'cx="50"'); }), /pulse missed/);
  await assert.rejects(run((r,i) => { if (i === 9) r.svg = svg; }), /back to Focus/);
  await assert.rejects(run((r,i) => { if (i === 12) r.trace.direction = 'both'; }), /keyboard pin/);
  await assert.rejects(run((r,i) => { if (i === 13) r.trace.direction = 'both'; }), /transfer to b/);
  await assert.rejects(run((r,i,reduced,dot) => {
    if (reduced && i === 3) r.svg = a.replace('</svg>', dot + '</svg>');
  }), /both:/);
});

test('Compare paths checks endpoint state, the chosen parallel lane and Escape against the original Trace', async t => {
  const browser = await createBrowser();
  t.after(() => browser.close());
  // Two arrows share endpoints. Only the y coordinate identifies the selected lane.
  const ends = node('a', 0, focus, 4) + node('b', 80, focus, 4);
  const dim = node('b', 80, 'black', 1).replace('<g ', '<g opacity="0.35" ');
  const paths = (lanes, nodes) => {
    const arrows = [10, 20].map((y, i) => {
      const active = lanes?.includes(i);
      return '<path data-edge-source="a" data-edge-target="b" d="M40 ' + y + ' L80 ' + y +
        '" stroke="' + (active ? output : 'black') + '" stroke-width="' + (active ? 2.5 : 1) +
        '" marker-end="url(#' + (active ? 'lit' : 'tip') + ')"' +
        (lanes && !active ? ' opacity="0.35"' : '') + '/>';
    });
    return '<svg xmlns="http://www.w3.org/2000/svg"><defs>' + tip('black') +
      tip(output).replace('id="tip"', 'id="lit"') + '</defs>' + arrows.join('') + nodes + '</svg>';
  };
  const rest = paths(null, node('a', 0, 'black', 1) + node('b', 80, 'black', 1));
  const trace = { anchor:'a', direction:'both', nodes:['b'], edges:[0,1] };
  const query = { anchor:'a', endpoint:'b', routes:[[0],[1]] };
  const waiting = { anchor:'a', endpoint:null, routes:[], locked:false, selected:null };
  const quiet = { ...query, locked:false, selected:null };
  const all = { ...quiet, locked:true };
  const first = { ...all, selected:1 }, second = { ...all, selected:2 };
  const script = [
    null, trace, trace, waiting, quiet, waiting, quiet, waiting, trace,
    all, all, all, all, first, second, all, second, trace, all, null,
  ];
  const dot = (x,y) => '<circle data-edge-source="a" data-edge-target="b" cx="' + x +
    '" cy="' + y + '" r="4" fill="' + output + '"/>';
  const overlay = (s,dots) => s.replace('</svg>', dots + '</svg>');
  const run = async mutate => {
    const count = [0,0];
    const request = async (operation, {events, reducedMotion}) => {
      const i = count[Number(reducedMotion)]++;
      assert.equal(operation, i === 1 ? 'previewTrace' : 'previewPaths');
      if (i === 13 || i === 14) assert.deepEqual(events.at(-1), {type:'route', selected:i-12});
      if (i === 17) assert.deepEqual(events.slice(-2), [{type:'route', selected:2}, {type:'escape'}]);
      const state = script[i];
      const result = {status:'ok', scene, targets:['a','b'], svg:rest, trace:null, paths:null};
      if (state === trace) {
        result.trace = structuredClone(trace);
        result.svg = paths([0,1], node('a', 0, focus, 4) + node('b', 80, output, 2.5));
        if (!reducedMotion) result.svg = overlay(result.svg, dot(60,10) + dot(60,20));
        if (i === 1) delete result.paths;
      } else if (state) {
        result.paths = structuredClone(state);
        const lanes = state === waiting ? [] : state.selected ? [state.selected-1] : [0,1];
        result.svg = paths(lanes, state === waiting ? node('a', 0, focus, 4) + dim : ends);
        if (!reducedMotion && state.locked && i !== 12) {
          // Only the two individual comparison samples use 1200 ms.
          const x = i === 11 ? 50 : (i === 13 || i === 14) ? 70 : 60;
          result.svg = overlay(result.svg, lanes.map(l => dot(x, l ? 20 : 10)).join(''));
        }
      }
      mutate?.(result, i, reducedMotion);
      return result;
    };
    await exercisePreview({browser, model:{...model,edges:[...model.edges,...model.edges]},
      expected:{sample:'paths', scheme:'light', queries:[query], elapsedMs:800},
      rest:{scene,svg:rest}, request, inspect:async () => []});
    assert.deepEqual(count, [script.length,script.length]);
  };
  await run();
  await assert.rejects(run((r,i) => { if (i === 4) r.svg = overlay(r.svg,dot(60,10)); }), /hover:/);
  await assert.rejects(run((r,i) => { if (i === 9) r.paths.routes.pop(); }), /lock: wrong/);
  await assert.rejects(run((r,i) => { if (i === 11) r.paths.endpoint = 'a'; }), /locked during preview/);
  await assert.rejects(run((r,i) => { if (i === 14) r.svg = r.svg.replace('cy="20"', 'cy="10"'); }), /pulse missed/);
  await assert.rejects(run((r,i,reduced) => { if (reduced && i === 13) r.svg = paths([1], ends); }), /route 1:/);
  await assert.rejects(run((r,i) => { if (i === 17) { r.trace = null; r.paths = all; } }), /Escape did not restore/);
});

test('folding keeps a hidden pair and its original answer even when no arrow remains', async t => {
  const browser = await createBrowser();
  t.after(() => browser.close());
  // A tiny authored replay for the paint and state checks, independent of layout.
  const box = (id, x) => ({ id, x, y: 30, width: 96, height: 62 });
  const scene = { width: 320, height: 120, nodes: [box('a', 10), box('b', 190)],
    edges: [{ source: 'a', target: 'b' }],
    subgraphs: [{ id: 'G', x: 0, y: 0, width: 320, height: 120 }] };
  const closed = { ...scene, nodes: [box('G', 110)], edges: [], subgraphs: [] };
  const model = { nodes: scene.nodes, edges: scene.edges, subgraphs: [{ id: 'G', nodeIds: ['a','b'] }] };
  const query = { anchor: 'a', endpoint: 'b', routes: [[0]] };
  const expected = { sample: 'fold', group: 'G', scheme: 'light', elapsedMs: 800, queries: [query] };
  const rest = { scene, svg: sample('black', 1, node('a', 0, 'black', 1), node('b', 80, 'black', 1)) };
  async function run(mutate) {
    const request = async (operation, {events, reducedMotion}) => {
      assert.equal(operation, 'previewFold');
      const folded = events.at(-1)?.type === 'fold' || events.at(-1)?.type === 'canvas';
      const locked = events.some(e => e.type === 'enter') && events.at(-1)?.type !== 'canvas';
      let svg = rest.svg;
      if (folded) {
        svg = '<svg xmlns="http://www.w3.org/2000/svg"><defs/>' +
          node('G', 0, locked ? focus : 'black', locked ? 4 : 1) + '</svg>';
      } else if (locked) {
        svg = sample(output, 2.5, node('a', 0, focus, 4), node('b', 80, focus, 4));
        if (!reducedMotion) svg = svg.replace('</svg>', '<circle data-edge-source="a" data-edge-target="b" ' +
          'cx="60" cy="15" r="4" fill="' + output + '"/></svg>');
      }
      const result = { status: 'ok', scene: folded ? closed : scene, svg,
        folded: folded ? ['G'] : [], targets: folded ? ['G'] : ['a','b'], edgeIndices: folded ? [] : [0],
        groupPin: null, trace: null, paths: locked ? { ...query, locked: true, selected: null } : null };
      if (locked && folded) mutate?.(result);
      return result;
    };
    return exercisePreview({ browser, model, expected, rest, request, inspect: async () => [] });
  }
  assert.deepEqual((await run()).paths.routes, [[0]]);
  await assert.rejects(run(r => { r.paths.routes = []; }), /original answer/);
  await assert.rejects(run(r => { r.targets.push('a'); }), /visible targets/);
  await assert.rejects(run(r => { r.edgeIndices.push(0); }), /edge positions/);
  await assert.rejects(run(r => { r.svg = r.svg.replace('width="4"', 'width="1"'); }), /fold paint/);
});
