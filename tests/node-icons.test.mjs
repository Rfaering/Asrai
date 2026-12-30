import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const run = (operation, source, options) => execute({ protocolVersion: 1, operation, source, ...options });

test('icons bind by existing ID across relabeling, including icon as a node and edge endpoint', async () => {
  const source = `flowchart TB
    icon --> __proto__ --> toString
    icon\t__proto__\tdatabase; icon icon chef
    style icon fill:#FfEaCD
    icon[Mix] --> toString[Mix]
    __proto__["icon icon chef"]`;
  const { model } = await run('parse', source);
  assert.deepEqual(model.nodes, [
    { id: 'icon', label: 'Mix', shape: 'rect', fill: '#ffeacd', icon: 'chef' },
    { id: '__proto__', label: 'icon icon chef', shape: 'rect', icon: 'database' },
    { id: 'toString', label: 'Mix', shape: 'rect' },
  ]);
  assert.deepEqual(model.edges.map(({ source, target }) => [source, target]), [
    ['icon', '__proto__'], ['__proto__', 'toString'], ['icon', 'toString'],
  ]);
});

test('a tile keeps the long label and arrow aligned in all three exports', async () => {
  const plain = 'flowchart LR\nA["Café & pâtisserie"] --> B[Mix]\nstyle A fill:#758785';
  const source = `${plain}\nicon A coffee`;
  const baseline = await run('render', plain);
  const { scene } = await run('layout', source);
  const [a, b] = scene.nodes;
  assert.equal(a.width, baseline.scene.nodes[0].width + 44);
  assert.equal(a.height, baseline.scene.nodes[0].height);
  assert.equal(b.width, 96);
  assert.equal(scene.edges[0].points[0].x, a.x + a.width);
  assert.equal(scene.edges[0].points.at(-1).x, b.x);
  assert.doesNotMatch(baseline.svg, /role="presentation"/);
  for (const colorScheme of [undefined, 'light', 'dark']) {
    const result = await run('render', source, { colorScheme });
    assert.deepEqual(result.scene, scene);
    const { svg } = result;
    const dark = colorScheme === 'dark';
    assert.equal(svg.match(/role="presentation"/g).length, 1);
    assert.match(svg, /data-node-id="A"><rect [^>]+fill="#758785"[^>]+\/><g role="presentation"/);
    assert.ok(svg.includes(`transform="translate(${a.x + 12} ${a.y + a.height / 2 - 17})"`));
    assert.ok(svg.includes(`fill="${dark ? '#2a4b42' : '#dcf1e6'}"`));
    assert.ok(svg.includes(`stroke="${dark ? '#d6f9e4' : '#185340'}"`));
    assert.ok(svg.includes(`</g><text x="${a.x + a.width / 2 + 22}"`));
    assert.match(svg, /font-size="16"[^>]*>Café &amp; pâtisserie<\/text>/);
    assert.ok(svg.includes(`<text x="${b.x + b.width / 2}"`));
  }
});

test('unrecognized names and injected payloads fail at the name in the original line', async () => {
  const prefix = '  A; icon\tA  ';
  for (const name of ['Chef', 'teapot', 'constructor', '__proto__', 'toString', 'coffee chef', '<path/>', 'url(#cup)']) {
    const source = `graph RL\r\n${prefix}${name}`;
    const result = await run('validate', source);
    assert.equal(result.accepted, false, source);
    const [error] = result.diagnostics;
    const unknown = /^\w+$/.test(name);
    assert.equal(error.code, unknown ? 'ASRAI_UNSUPPORTED' : 'ASRAI_SYNTAX');
    assert.equal(error.line, 2);
    assert.equal(error.column, prefix.length + 1);
    if (unknown) assert.ok(error.message.includes(name));
    for (const operation of ['parse', 'layout', 'render']) assert.deepEqual(await run(operation, source), result);
  }
});

test('a tile cannot replace a blank label, before or after relabeling', async () => {
  for (const [source, line, column] of [
    ['flowchart LR\nA[ ]\nicon A coffee', 3, 6],
    ['flowchart LR\nA\nicon A coffee\nA["   "]', 4, 1],
  ]) {
    const result = await run('validate', source);
    assert.equal(result.accepted, false);
    const [error] = result.diagnostics;
    assert.equal(error.code, 'ASRAI_UNSUPPORTED');
    assert.equal(error.line, line);
    assert.equal(error.column, column);
    assert.match(error.message, /nonblank label/);
    for (const operation of ['parse', 'layout', 'render']) assert.deepEqual(await run(operation, source), result);
  }
  const plain = 'flowchart LR\nA[ ] --> B["   "]';
  assert.deepEqual((await run('parse', plain)).model.nodes, [
    { id: 'A', label: '', shape: 'rect' },
    { id: 'B', label: '', shape: 'rect' },
  ]);
  assert.doesNotMatch((await run('render', plain)).svg, /<text|role="presentation"/);
});

test('one icon per existing rectangular step, only on static diagrams', async () => {
  for (const body of [
    'icon A chef; A',
    'subgraph A; B; end; icon A chef',
    'A; icon A chef; icon A chef',
    'A[(Store)]; icon A database',
    'A; icon A coffee; A{Ready?}',
  ]) {
    const result = await run('validate', `graph LR\n${body}`);
    assert.equal(result.accepted, false, body);
    assert.equal(result.diagnostics[0].code, 'ASRAI_UNSUPPORTED');
  }
  const frame = await run('renderFrame', 'animated-flowchart LR\nA\nicon A coffee\nanimation {\n  at 0ms activate A\n}', { timestampMs: 0 });
  assert.equal(frame.diagnostics[0].code, 'ASRAI_UNSUPPORTED');
});
