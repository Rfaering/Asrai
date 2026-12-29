import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const render = (source, colorScheme) => execute({ protocolVersion: 1, operation: 'render', source, colorScheme });

test('one Unicode label grows its own column and leaves the other gaps intact', async () => {
  for (const direction of ['LR', 'RL']) {
    const source = `flowchart ${direction}\nA[Order] --> B[Pick] --> C{Ready?} --> D[(Archive)]`;
    const label = 'Vérifier la commande à retirer au café du marché';
    const short = await render(source);
    const long = await render(source.replace('Pick', `"${label}"`), 'light');
    const growth = long.scene.nodes[1].width - short.scene.nodes[1].width;
    assert.ok(growth > 160);
    assert.equal(long.scene.width - short.scene.width, growth);
    assert.equal(long.scene.height, short.scene.height);
    const gaps = scene => scene.edges.map(({ points }) => Math.abs(points[0].x - points.at(-1).x));
    assert.deepEqual(gaps(long.scene), gaps(short.scene));
    assert.ok(long.svg.includes(`>${label}</text>`));
    assert.equal(long.svg.match(/font-size="16"/g).length, 4);
    assert.match(long.svg, /<polygon data-node-shape=/);
    assert.match(long.svg, /<ellipse /);
  }
});

test('wide and narrow labels of equal length get different boxes at the same type size', async () => {
  const { scene, svg } = await render('flowchart TB\nA[Will WWW] --> B[ill illi]');
  const [wide, narrow] = scene.nodes;
  assert.ok(wide.width > narrow.width);
  assert.equal(wide.x + wide.width / 2, narrow.x + narrow.width / 2);
  assert.equal(svg.match(/font-size="16"/g).length, 2);
});

test('a join leaves room for the neighboring branch to continue in its own row', async () => {
  const { scene } = await render('flowchart LR\nA --> B --> E\nA --> C --> E\nA --> D --> F --> G');
  const row = id => scene.nodes.find(node => node.id === id).y;
  assert.equal(row('B'), row('E'));
  assert.equal(row('D'), row('F'));
  assert.equal(row('D'), row('G'));
  assert.ok(row('B') < row('C') && row('C') < row('D'));
});

test('preserves straight motion through a fork when shifting a row would introduce a bend', async () => {
  for (const [graph, suffix] of [
    ['A --> B\nA --> C --> D --> E\nD --> F', ''],
    ['A(A) --> B(B)\nA --> C(C) --> D(D) --> E(E)\nD --> F(F)', ' with handoff'],
  ]) {
    const baseline = await render(`flowchart LR\n${graph}`);
    const source = `animated-flowchart LR\n${graph}\nanimation {\n  move D -> E from 100ms to 1000ms${suffix}\n}`;
    const frame = await execute({ protocolVersion: 1, operation: 'renderFrame', source, timestampMs: 300 });
    assert.deepEqual(frame.scene, baseline.scene);
    assert.equal(frame.scene.edges.find(edge => edge.target === 'E').points.length, 2);
    assert.match(frame.svg, /data-animation-marker="true"/);
  }
});

test('a run of wide pictographs fits with padding at full type size', async () => {
  const label = '🍵'.repeat(15);
  const { scene, svg } = await render(`flowchart LR\nA["${label}"]`, 'light');
  // The pinned browser measured this label at 329.53 units on Windows.
  assert.ok(scene.nodes[0].width >= 330 + 32);
  assert.match(svg, /font-size="16"/);
  assert.ok(svg.includes(`>${label}</text>`));
});

test('static color schemes share one layout and preserve partial author overrides', async () => {
  const source = `---
config:
  theme: base
  themeVariables:
    primaryTextColor: "#714628"
    lineColor: "#9E7051"
---
flowchart LR
A[Counter] --> B[Counter]`;
  const { scene } = await execute({ protocolVersion: 1, operation: 'layout', source });
  for (const [scheme, canvas, node, border] of [
    ['light', '#f4f6ed', '#ffffff', '#a8baae'],
    ['dark', '#10201c', '#20352e', '#52695f'],
    [undefined, '#ffffff', '#eff6ff', '#31577d'],
  ]) {
    const result = await render(source, scheme);
    assert.deepEqual(result.scene, scene);
    assert.ok(result.svg.includes(`<rect width="${scene.width}" height="${scene.height}" fill="${canvas}"/>`));
    assert.ok(result.svg.includes(`data-node-shape="true" fill="${node}" stroke="${border}"`));
    assert.equal(result.svg.match(/fill="#714628">Counter<\/text>/g).length, 2);
    assert.match(result.svg, /<marker [^>]+><path [^>]+fill="#9E7051"/);
    assert.match(result.svg, /<path data-edge-source="A" [^>]+stroke="#9E7051"/);
    assert.equal(result.svg.includes('rx="16"'), !!scheme);
    assert.equal(result.svg.includes('font-weight="600"'), !!scheme);
  }
});

test('a static color scheme cannot change a timed frame', async () => {
  const request = {
    protocolVersion: 1, operation: 'renderFrame', timestampMs: 200,
    source: 'animated-flowchart LR\nA --> B\nanimation {\n  at 100ms activate B\n}',
  };
  const baseline = await execute(request);
  assert.match(baseline.svg, /fill="#fde68a"/);
  assert.deepEqual(await execute({ ...request, colorScheme: 'dark' }), baseline);
});
