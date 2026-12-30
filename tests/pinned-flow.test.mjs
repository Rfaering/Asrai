import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const request = {
  protocolVersion: 1, operation: 'previewPin', colorScheme: 'dark', reducedMotion: false,
  source: 'graph LR; first --> middle --> last; second --> middle; first --> side',
};
const replay = (events, elapsedMs = 0, options) => execute({ ...request, events, elapsedMs, ...options });
const pin = { type: 'click', id: 'middle' };
const next = { type: 'tap', id: 'first' };
const hover = { type: 'pointerenter', id: 'last' };
const focus = { type: 'focus', id: 'middle' };

test('one pin overrides both kinds of preview, transfers and clears without fallback', async () => {
  const baseline = await execute({ ...request, operation: 'render' });
  const rest = await replay([]);
  assert.equal(rest.svg, baseline.svg);
  const pinned = await replay([pin], 625);
  assert.deepEqual(pinned.scene, baseline.scene);
  assert.deepEqual(pinned.targets, ['first', 'middle', 'last', 'second', 'side']);
  const events = [focus, pin, hover, { type: 'blur', id: 'middle' }, { type: 'focus', id: 'second' }];
  assert.deepEqual(await replay(events, 625), pinned);
  for (const type of ['tap', 'click', 'enter']) {
    assert.deepEqual(await replay([{ type, id: 'middle' }], 625), pinned);
    assert.deepEqual(await replay([...events, { type, id: 'middle' }]), rest);
  }
  assert.deepEqual(await replay([...events, next], 250), await replay([next], 250));
  for (const type of ['canvas', 'escape']) {
    const clear = [...events, next, { type }];
    assert.deepEqual(await replay(clear), rest);
    assert.deepEqual(await replay([...clear, hover]), await replay([hover]));
  }
  assert.deepEqual(await execute({ ...request, operation: 'render' }), baseline);
});

test('pulses reach both ports, hold with quiet paint, then restart together', async () => {
  const start = await replay([pin]);
  const end = await replay([pin], 1600);
  const quiet = await replay([focus], 0, { operation: 'preview' });
  for (const [view, port] of [[start, 0], [end, -1]]) {
    const expected = view.scene.edges.filter(edge => edge.source === 'middle' || edge.target === 'middle')
      .map(({ source, target, points }) => {
        const { x, y } = points.at(port);
        const color = target === 'middle' ? '#7ed9ff' : '#ffb576';
        return `<circle data-edge-source="${source}" data-edge-target="${target}" cx="${x}" cy="${y}" r="4" fill="${color}"/>`;
      });
    assert.equal(view.svg, quiet.svg.replace('</svg>', expected.join('') + '</svg>'));
  }
  for (const time of [1601, 1800, 1999]) assert.deepEqual(await replay([pin], time), quiet);
  assert.deepEqual(await replay([pin], 2000), start);
  assert.deepEqual(await replay([pin], 2350), await replay([pin], 350));
  assert.deepEqual(await replay([pin, hover], 800, { reducedMotion: true }), quiet);
});

test('reject invalid samples, even if a pin would mask an unknown event', async () => {
  for (const elapsedMs of [-1, 1.5, '800']) await assert.rejects(replay([pin], elapsedMs), TypeError);
  await assert.rejects(replay([pin, { type: 'drag', id: 'last' }]), TypeError);
  await assert.rejects(replay([pin, { type: 'tap', id: 'missing' }]), TypeError);
});
