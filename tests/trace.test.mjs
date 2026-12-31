import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const request = {
  protocolVersion: 1, operation: 'previewTrace', colorScheme: 'light', reducedMotion: false,
  source: 'graph LR; endStep; right; left; from --> pin --> left --> endStep; pin --> right --> endStep; from --> endStep; from --> side; idle',
};
const replay = (events, options) => execute({ ...request, events, elapsedMs: 800, ...options });
const pin = { type: 'click', id: 'pin' };
const view = direction => ({ type: 'view', direction });
const both = view('both');

test('both walks retain a converging branch in model order and reject a bypass between lit nodes', async () => {
  const baseline = await execute({ ...request, operation: 'render' });
  const result = await replay([pin, both]);
  assert.deepEqual(result.scene, baseline.scene);
  assert.deepEqual(result.trace, {
    anchor: 'pin', direction: 'both', nodes: ['endStep', 'right', 'left', 'from'], edges: [0, 1, 2, 3, 4],
  });
  assert.match(result.svg, /data-edge-source="from" data-edge-target="endStep" [^>]+opacity="0.35"/);
  assert.match(result.svg, /data-node-id="side" opacity="0.35"/);
  assert.equal(result.svg.match(/<circle data-edge-source/g).length, 5);
  const hold = await replay([both, pin], { elapsedMs: 1800 });
  assert.deepEqual(hold.trace, result.trace);
  assert.doesNotMatch(hold.svg, /<circle data-edge-source/);
  assert.deepEqual(await replay([pin, both], { reducedMotion: true }), hold);
  assert.deepEqual(await execute({ ...request, operation: 'render' }), baseline);
});

test('each cycle arrow keeps its direction and parallel exits survive both walks', async () => {
  const options = { source: 'graph LR; a --> b --> c --> a; c --> d; c --> d', colorScheme: 'dark' };
  const anchor = { type: 'enter', id: 'a' };
  const trace = direction => replay([anchor, view(direction)], options);
  const result = await trace('both');
  assert.deepEqual(result.trace, { anchor: 'a', direction: 'both', nodes: ['b', 'c', 'd'], edges: [0, 1, 2, 3, 4] });
  const colors = svg => [...svg.matchAll(/<circle data-edge-source[^>]+fill="(#[\da-f]+)"/g)].map(match => match[1]);
  const blue = '#7ed9ff', orange = '#ffb576';
  assert.deepEqual(colors(result.svg), [orange, orange, blue, orange, orange]);
  assert.match(result.svg, /data-node-id="c"><rect [^>]+stroke="#ffb576"/);
  const upstream = await trace('upstream');
  assert.deepEqual(upstream.trace.nodes, ['b', 'c']);
  assert.deepEqual(colors(upstream.svg), [blue, blue, blue]);
  assert.deepEqual(colors((await trace('downstream')).svg), Array(5).fill(orange));
});

test('Focus keeps the original last incident edge paint for reciprocal neighbors', async () => {
  const options = { source: 'graph LR; a --> b --> a' };
  for (const [id, neighbor, color] of [['a', 'b', '#126183'], ['b', 'a', '#9b420c']]) {
    const anchor = { type: 'enter', id };
    const pinned = await replay([anchor], { ...options, operation: 'previewPin' });
    const hover = await replay([{ type: 'pointerenter', id }], { ...options, operation: 'preview' });
    const outline = new RegExp(`data-node-id="${neighbor}"><rect [^>]+stroke="${color}"`);
    assert.match(pinned.svg, outline);
    assert.match(hover.svg, outline);
    assert.deepEqual(await replay([anchor, both, view('focus')], options), { ...pinned, trace: null });
  }
});

test('changing view alone stays quiet and clearing preserves the direction until the next pin', async () => {
  const upstream = view('upstream');
  const hover = { type: 'focus', id: 'pin' };
  const rest = await replay([]);
  assert.equal(rest.trace, null);
  assert.deepEqual(await replay([upstream]), rest);
  assert.deepEqual(await replay([both, hover]), await replay([hover]));
  for (const clear of [pin, { type: 'canvas' }, { type: 'escape' }]) {
    const events = [hover, pin, upstream, clear];
    assert.deepEqual(await replay(events), rest);
    const again = await replay([...events, { type: 'enter', id: 'pin' }]);
    assert.deepEqual(again.trace, { anchor: 'pin', direction: 'upstream', nodes: ['from'], edges: [0] });
  }
  const isolated = await replay([upstream, pin, { type: 'tap', id: 'idle' }]);
  assert.deepEqual(isolated.trace, { anchor: 'idle', direction: 'upstream', nodes: [], edges: [] });
  assert.match(isolated.svg, /data-node-id="idle"><rect [^>]+stroke-width="4"/);
  assert.doesNotMatch(isolated.svg, /<circle data-edge-source/);
});

test('view commands are exclusive to Trace replay and reject invalid directions', async () => {
  for (const operation of ['preview', 'previewPin']) await assert.rejects(replay([both], { operation }), TypeError);
  await assert.rejects(replay([pin, view('sideways')]), TypeError);
  await assert.rejects(replay([both], { elapsedMs: -1 }), TypeError);
});
