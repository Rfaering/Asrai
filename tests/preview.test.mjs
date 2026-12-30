import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const source = `flowchart LR
  first[Mix] --> __proto__[Blend] --> last[Mix]
  first --> other[Rest]
  style __proto__ fill:#758785
  icon __proto__ chef`;
const request = { protocolVersion: 1, source, colorScheme: 'light', reducedMotion: false, operation: 'preview' };
const replay = (events, options) => execute({ ...request, events, ...options });
const enter = { type: 'pointerenter', id: '__proto__' };
const focus = { type: 'focus', id: '__proto__' };
const leave = { type: 'pointerleave', id: '__proto__' };
const blur = { type: 'blur', id: '__proto__' };
const escape = { type: 'escape' };

test('only incident paths and their endpoints change emphasis, including both marker ends', async () => {
  const baseline = await execute({ ...request, operation: 'render' });
  const active = await replay([enter]);
  assert.deepEqual(active.scene, baseline.scene);
  assert.deepEqual(active.targets, ['first', '__proto__', 'last', 'other']);
  assert.deepEqual(active, await replay([focus], { reducedMotion: true }));
  assert.match(active.svg, /data-node-id="__proto__"><rect [^>]+fill="#758785" stroke="#215f47" stroke-width="4"[^>]+><g role="presentation"/);
  assert.match(active.svg, /data-node-id="first"><rect [^>]+stroke="#126183"/);
  assert.match(active.svg, /data-node-id="last"><rect [^>]+stroke="#9b420c"/);
  assert.match(active.svg, /data-node-id="other" opacity="0.35"/);
  assert.match(active.svg, /data-edge-source="first" data-edge-target="other" [^>]+opacity="0.35"/);
  for (const [from, to, color] of [['first', '__proto__', '#126183'], ['__proto__', 'last', '#9b420c']]) {
    const path = active.svg.split('\n').find(line => line.includes(`data-edge-source="${from}" data-edge-target="${to}"`));
    assert.ok(path.includes(`stroke="${color}" stroke-width="2.5"`));
    const markers = [...path.matchAll(/marker-(?:start|end)="url\(#([\w-]+)\)"/g)];
    assert.equal(markers.length, 2);
    for (const [, id] of markers) {
      assert.match(active.svg, new RegExp(`<marker id="${id}"[^>]+><(?:path|circle) [^>]+fill="${color}"`));
    }
  }
  assert.doesNotMatch(active.svg, /tabindex|onfocus|<script|<animate/i);
  assert.deepEqual(await execute({ ...request, operation: 'render' }), baseline);
});

test('input ownership changes even without an intervening paint and never falls back', async () => {
  const rest = await replay([]);
  const active = await replay([focus]);
  const next = { type: 'focus', id: 'last' };
  assert.deepEqual(await replay([enter, focus, leave]), active);
  assert.deepEqual(await replay([focus, enter, blur]), active);
  assert.deepEqual(await replay([focus, next, blur]), await replay([next]));
  assert.deepEqual(await replay([focus, enter, leave]), rest);
  assert.deepEqual(await replay([enter, focus, blur]), rest);
  assert.deepEqual(await replay([enter, focus, escape, leave]), rest);
  assert.deepEqual(await replay([focus, enter, escape, blur, next]), await replay([next]));
  assert.equal(rest.svg, (await execute({ ...request, operation: 'render' })).svg);
});

test('a dark preview keeps label markup inert and restores the exact authored export', async () => {
  const options = { source: 'graph TD; A["<img src=x> & Café"]', colorScheme: 'dark' };
  const event = { type: 'focus', id: 'A' };
  const active = await replay([event], options);
  assert.match(active.svg, /stroke="#d9fd79" stroke-width="4"/);
  assert.match(active.svg, /&lt;img src=x&gt; &amp; Café/);
  const baseline = await execute({ ...request, ...options, operation: 'render' });
  assert.equal((await replay([event, escape], options)).svg, baseline.svg);
});

test('preview rejects invalid events and retains parser diagnostics', async () => {
  await assert.rejects(replay([{ type: 'focus', id: 'missing' }]), TypeError);
  await assert.rejects(replay([{ type: 'click', id: 'last' }]), TypeError);
  const invalid = { source: 'graph TD; A[' };
  assert.deepEqual(await replay([], invalid), await execute({ ...request, ...invalid, operation: 'render' }));
});
