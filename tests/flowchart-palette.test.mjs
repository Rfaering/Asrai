import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const run = (operation, source) => execute({ protocolVersion: 1, operation, source });
const graph = `graph LR
subgraph Intake [Intake]
  A[Receive]
end
A -->|Queued| B{Review}
B --- C(Done)`;

test('a palette changes only node paint and connector strokes and arrowheads', async () => {
  const themed = `---
config:
  theme: base
  themeVariables:
    primaryTextColor: "#122AbC"
    primaryColor: '#EF587a'
    lineColor: "#17304e"
    primaryBorderColor: '#13CA65'
---
${graph}`;

  assert.equal((await run('validate', themed)).accepted, true);
  assert.deepEqual(await run('parse', themed), await run('parse', graph));
  assert.deepEqual(await run('layout', themed), await run('layout', graph));

  const baseline = await run('render', graph);
  const rendered = await run('render', themed);
  assert.deepEqual(rendered.scene, baseline.scene);
  const { svg } = rendered;
  const nodeShapes = [...svg.matchAll(/data-node-shape="true" [^>]+/g)];
  assert.equal(nodeShapes.length, 3);
  for (const [attributes] of nodeShapes) {
    assert.ok(attributes.includes('fill="#EF587a"'));
    assert.ok(attributes.includes('stroke="#13CA65"'));
  }
  assert.deepEqual([...svg.matchAll(/<text [^>]*fill="#122AbC">([^<]+)<\/text>/g)].map(([, label]) => label),
    ['Receive', 'Review', 'Done']);
  assert.equal([...svg.matchAll(/<path data-edge-source=[^>]+stroke="#17304e"/g)].length, 2);
  assert.match(svg, /<marker [^>]+><path [^>]+fill="#17304e"\/><\/marker>/);

  // All other SVG bytes include the accessibility, layout, and inherited text colors.
  const restored = svg.replaceAll('fill="#EF587a"', 'fill="#eff6ff"')
    .replaceAll('stroke="#13CA65"', 'stroke="#31577d"')
    .replaceAll(' fill="#122AbC"', '')
    .replaceAll('stroke="#17304e"', 'stroke="#475569"')
    .replaceAll('fill="#17304e"', 'fill="#475569"');
  assert.equal(restored, baseline.svg);
});

test('partial and base-only palettes retain defaults and accept CRLF and trailing spaces', async () => {
  const partial = [
    '---  ',
    '',
    'config:  ',
    '  themeVariables:  ',
    '    primaryBorderColor:   \'#c32fAb\'  ',
    '  ',
    '  theme: base  ',
    '---  ',
    graph.replaceAll('\n', '\r\n'),
  ].join('\r\n');
  const baseline = await run('render', graph);
  assert.deepEqual(await run('render', `---\nconfig:\n  theme: base\n---\n${graph}`), baseline);
  const changed = await run('render', partial);
  assert.deepEqual(changed.scene, baseline.scene);
  assert.equal(changed.svg, baseline.svg.replaceAll('stroke="#31577d"', 'stroke="#c32fAb"'));
  assert.deepEqual(await run('render', graph), baseline);
});

test('palette diagnostics identify offending keys and values in every operation', async () => {
  const cases = [
    ['---\n\nconfig:\n  themeVariables:\n    lineColor: "#123456"\n---', 'ASRAI_SYNTAX', 3, 1],
    ['---\nconfig:\n  theme: base\nconfig:\n---', 'ASRAI_SYNTAX', 4, 1],
    ['---\nconfig:\n  theme: base\n  theme: base\n---', 'ASRAI_SYNTAX', 4, 3],
    ['---\nconfig:\n  theme: base\n  themeVariables:\n---', 'ASRAI_SYNTAX', 4, 3],
    ['---\nconfig:\n  theme: base\n  themeVariables:\n    lineColor:   "#ffffgg"\n---', 'ASRAI_SYNTAX', 5, 18],
    ['---\nconfig:\n  theme: base\n  themeVariables:\n    lineColor: "url(#paint)"\n---', 'ASRAI_SYNTAX', 5, 16],
    ['---\nconfig:\n  theme: base\n  themeVariables:\n    lineColor: #123456\n---', 'ASRAI_SYNTAX', 5, 16],
    ['---\nconfig:\n  theme: base\n  themeVariables:\n    lineColor: "#123456\'\n---', 'ASRAI_SYNTAX', 5, 16],
    ['---\nconfig:\n  theme: base\n  themeVariables:\n    lineColor: "#123456"\n    lineColor: "#abcdef"\n---', 'ASRAI_SYNTAX', 6, 5],
    ['---\nconfig:\n  theme: base\n   themeVariables:\n---', 'ASRAI_SYNTAX', 4, 4],
    ['---\nconfig:\n  theme: base', 'ASRAI_SYNTAX', 1, 1],
    ['---\ntitle: Intake\nconfig:\n  theme: base\n---', 'ASRAI_UNSUPPORTED', 2, 1],
    ['---\nconfig:\n  theme:   forest\n---', 'ASRAI_UNSUPPORTED', 3, 12],
    ['---\nconfig:\n  theme: base\n  themeVariables:\n    constructor: "#123456"\n---', 'ASRAI_UNSUPPORTED', 5, 5],
  ];
  for (const [frontmatter, code, line, column] of cases) {
    const source = `${frontmatter}\n${graph}`;
    const response = await run('validate', source);
    assert.equal(response.accepted, false, source);
    const [{ message, ...location }] = response.diagnostics;
    assert.deepEqual(location, { code, severity: 'error', line, column }, source);
    assert.ok(message, source);
    for (const operation of ['parse', 'layout', 'render']) {
      assert.deepEqual(await run(operation, source), response, source);
    }
  }
});

test('graph diagnostics use original line numbers after frontmatter', async () => {
  const source = '---\r\nconfig:\r\n  theme: base\r\n---\r\ngraph LR\r\n  A -->';
  const { diagnostics: [diagnostic] } = await run('parse', source);
  assert.equal(diagnostic.line, 6);
  assert.equal(diagnostic.column, 5);
  assert.equal(diagnostic.code, 'ASRAI_SYNTAX');
});
