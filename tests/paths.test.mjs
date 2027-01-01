import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';
import { indexConnections } from '../src/trace.mjs';

const request = {
  protocolVersion: 1, operation: 'previewPaths', colorScheme: 'dark', reducedMotion: false, elapsedMs: 800,
  source: 'graph LR; b --> last; a --> b --> a; b --> last; a --> last; last --> a; wait',
};
const input = (type, id) => ({ type, id });
const pin = input('click', 'a');
const trace = [pin, { type: 'view', direction: 'upstream' }];
const compare = [...trace, { type: 'paths' }];
const lock = [...compare, input('tap', 'last')];
const route = selected => ({ type: 'route', selected });
const replay = (events, options) => execute({ ...request, events, ...options });

test('travel order is independent of drawing order and previous trace direction', async () => {
  const all = await replay(lock);
  assert.deepEqual(all.paths, {
    anchor: 'a', endpoint: 'last', locked: true, routes: [[4], [1, 0], [1, 3]], selected: null,
  });
  assert.equal(all.trace, null);
  const pulses = svg => [...svg.matchAll(/<circle data-edge-source="(\w+)" data-edge-target="(\w+)"/g)]
    .map(([, from, to]) => from + to);
  assert.deepEqual(pulses(all.svg), ['blast', 'ab', 'blast', 'alast']);
  const second = await replay([...lock, route(2)]);
  assert.deepEqual(second.paths, { ...all.paths, selected: 2 });
  assert.deepEqual(pulses(second.svg), ['blast', 'ab']);
  assert.deepEqual(await replay([...lock, route(2), route(null)]), all);
  const quiet = await replay([...compare, input('focus', 'last')]);
  assert.deepEqual(quiet.paths, { ...all.paths, locked: false });
  assert.equal(quiet.svg, (await replay(lock, { reducedMotion: true })).svg);
  assert.equal(quiet.svg, (await replay(lock, { elapsedMs: 1700 })).svg);
});

test('stale departures cannot end another preview, displace a lock or resurrect a cleared pin', async () => {
  const waiting = await replay(compare);
  const preview = [...compare, input('focus', 'last'), input('pointerenter', 'b'), input('blur', 'last')];
  assert.equal((await replay(preview)).paths.endpoint, 'b');
  assert.deepEqual(await replay([...preview, input('pointerleave', 'b')]), waiting);
  const locked = [...lock, route(3), input('focus', 'b'), input('pointerenter', 'wait'), input('blur', 'b')];
  assert.deepEqual(await replay(locked), await replay([...lock, route(3)]));
  assert.deepEqual(await replay([...locked, input('enter', 'b')]), await replay([...compare, input('click', 'b')]));
  const escape = { type: 'escape' };
  assert.deepEqual(await replay([...locked, escape]), await replay(trace));
  assert.deepEqual(await replay([...preview, escape]), await replay(trace));
  assert.deepEqual(await replay([...locked, escape, escape]), await replay([]));
  assert.deepEqual(await replay([...locked, { type: 'canvas' }]), await replay([]));
  await assert.rejects(replay(compare, { operation: 'previewTrace' }), TypeError);
  await assert.rejects(replay([...lock, route(4)]), TypeError);
});

test('numeric lane ties, exactly 16 routes, overflow and no answer', async () => {
  const source = 'graph LR; a --> b; a --> b; b --> c; b --> c; c --> d; c --> d; ' +
    'd --> e; e --> f; e --> f; f --> g; d --> e; idle --> a';
  const to = id => replay([...compare, input('click', id)], { source });
  const { paths } = await to('e');
  assert.equal(paths.routes.length, 16);
  assert.deepEqual(paths.routes.slice(0, 3), [[0, 2, 4, 6], [0, 2, 4, 10], [0, 2, 5, 6]]);
  for (const [endpoint, routes] of [['g', null], ['idle', []]]) {
    const result = await to(endpoint);
    assert.deepEqual(result.paths, { anchor: 'a', endpoint, locked: true, routes, selected: null });
    assert.doesNotMatch(result.svg, /<circle data-edge-source|stroke-width="2.5"/);
    assert.equal(result.svg.match(/stroke-width="4"/g).length, 2);
    const preview = await replay([...compare, input('pointerenter', endpoint)], { source });
    assert.equal(preview.svg, result.svg);
    assert.deepEqual(preview.paths, { ...result.paths, locked: false });
  }
});

test('branching stress: enormous dead ends can reach the endpoint only through a visited step', () => {
  const nodes = Array.from({ length: 250 }, (_, id) => ({ id }));
  const edges = [];
  function link(source, target) {
    edges.push({ source, target, directed: true });
  }
  link(0, 1);
  link(1, 2);
  link(1, 3);
  for (let from = 3; from < nodes.length; from++) {
    link(from, 1);
    for (let to = from + 1; to < nodes.length; to++) link(from, to);
  }
  const { paths } = indexConnections({ nodes, edges });
  assert.deepEqual(paths(0, 2), [[0, 1]]);
  assert.equal(paths(0, 249), null);
});
