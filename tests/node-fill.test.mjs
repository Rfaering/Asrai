import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const run = (operation, source, options) => execute({ protocolVersion: 1, operation, source, ...options });

test('tinting Barista leaves Kitchen, labels, borders and every café route unchanged', async () => {
  const cafe = `flowchart LR
  app[Mobile app] --> account[Account] --> points[Loyalty] --> rewards[Rewards] --> coupon[Voucher]
  app --> desk[Order desk] --> bar[Barista] --> pack[Pack order] --> pickup[Pickup]
  kiosk[Kiosk] --> desk --> food[Kitchen] --> pack --> deliver[Delivery]
  counter[Counter] --> desk --> payment[Payment] --> receipt[Receipt] --> email[Email]
  desk --> inventory[Inventory] --> restock[Restock] --> supplier[Supplier] --> shipment[Shipment]`;
  const source = `${cafe}\n  style bar fill:#FfEEcC`;
  const { model } = await run('parse', cafe);
  model.nodes.find(node => node.id === 'bar').fill = '#ffeecc';
  assert.deepEqual((await run('parse', source)).model, model);
  assert.deepEqual(await run('layout', source), await run('layout', cafe));

  const baseline = await run('render', cafe);
  const { scene, svg } = await run('render', source);
  assert.deepEqual(scene, baseline.scene);
  assert.match(svg, /data-node-id="bar"><rect [^>]*fill="#ffeecc"[^>]*stroke="#31577d"[^>]*\/><text [^>]*>Barista<\/text>/);
  assert.match(svg, /data-node-id="food"><rect [^>]*fill="#eff6ff"[^>]*\/><text [^>]*>Kitchen<\/text>/);
  assert.equal(svg.replace('fill="#ffeecc"', 'fill="#eff6ff"'), baseline.svg);
});

test('style remains a node ID and its fill survives a later shape and label', async () => {
  const source = `flowchart TB
    style --> _next2; style style fill:#9aF2BC
    style{Ready?} --> _next2["style style fill:#123456"]`;
  const { model } = await run('parse', source);
  assert.deepEqual(model.nodes, [
    { id: 'style', label: 'Ready?', shape: 'diamond', fill: '#9af2bc' },
    { id: '_next2', label: 'style style fill:#123456', shape: 'rect' },
  ]);
  assert.equal(model.edges.length, 2);
  const { svg } = await run('render', source);
  assert.match(svg, /data-node-id="style"><polygon [^>]*fill="#9af2bc"/);
  assert.match(svg, />style style fill:#123456<\/text>/);
});

test('only a complete opaque hex literal is accepted as fill', async () => {
  for (const color of ['', '#abc', '#ffeeccff', 'ffeecc', '#g0ffee', 'red', 'url(#paint)', '#ffeecc,stroke:red', '#ffeecc" onload="x']) {
    const source = `flowchart LR\r\nA\r\n  style A fill:${color}`;
    const result = await run('validate', source);
    assert.equal(result.accepted, false, source);
    const [diagnostic] = result.diagnostics;
    assert.equal(diagnostic.code, 'ASRAI_SYNTAX');
    assert.equal(diagnostic.line, 3);
    assert.equal(diagnostic.column, 16);
    for (const operation of ['parse', 'layout', 'render']) assert.deepEqual(await run(operation, source), result);
  }
});

test('a single fill requires an existing node and cannot combine with other paint rules', async () => {
  const graph = 'flowchart LR\nA --> B\nstyle A fill:#abcdef';
  for (const source of [
    'flowchart LR\nstyle A fill:#abcdef\nA',
    'flowchart LR\nsubgraph S\nA\nend\nstyle S fill:#abcdef',
    `${graph}\nstyle A fill:#123456`,
    `${graph}\nstyle B fill:#123456`,
    `---\nconfig:\n  theme: base\n  themeVariables:\n    primaryColor: "#123456"\n---\n${graph}`,
  ]) {
    const result = await run('validate', source);
    assert.equal(result.accepted, false, source);
    assert.equal(result.diagnostics[0].code, 'ASRAI_UNSUPPORTED');
  }
  const animated = `animated-${graph}\nanimation {\n  at 0ms activate A\n}`;
  const frame = await run('renderFrame', animated, { timestampMs: 0 });
  assert.equal(frame.diagnostics[0].code, 'ASRAI_UNSUPPORTED');
});
