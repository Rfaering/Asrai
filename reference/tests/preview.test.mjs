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
