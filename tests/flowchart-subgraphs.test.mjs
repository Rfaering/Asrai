import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../src/index.mjs';

const run = (source, operation = 'parse') => execute({ protocolVersion: 1, operation, source });

test('membership uses the deepest related mention, independently of declaration order', async () => {
  for (const before of [true, false]) {
    const outside = 'A --> B';
    const source = `flowchart LR\n${before ? outside : ''}\nsubgraph outer [Outer]\nA\nsubgraph inner ["Inner; 日本語"]\nA[Final]\nend\nA\nend\n${before ? '' : outside}`;
    const { model } = await run(source);
    assert.deepEqual(model.subgraphs, [
      { id: 'outer', label: 'Outer', parentId: null, nodeIds: [] },
      { id: 'inner', label: 'Inner; 日本語', parentId: 'outer', nodeIds: ['A'] },
    ]);
    assert.equal(model.nodes.find(node => node.id === 'A').label, 'Final');
    assert.deepEqual(model.edges, [{ source: 'A', target: 'B', label: '', directed: true }]);
  }
});

test('edge endpoints claim membership and cross-group links in a common ancestor preserve it', async () => {
  const { model } = await run('flowchart TB; subgraph root; subgraph left; A --> B; end; subgraph right; C; end; B --> C; end');
  assert.deepEqual(model.subgraphs.map(group => group.nodeIds), [[], ['A', 'B'], ['C']]);
  assert.deepEqual(model.edges.map(edge => [edge.source, edge.target]), [['A', 'B'], ['B', 'C']]);
});

test('rejects invalid grouping consistently across all operations', async () => {
  const cases = [
    ['subgraph g; A', 'ASRAI_SYNTAX'],
    ['A; end', 'ASRAI_SYNTAX'],
    ['subgraph g; end', 'ASRAI_UNSUPPORTED'],
    ['subgraph g; A; end; subgraph g; B; end', 'ASRAI_UNSUPPORTED'],
    ['g; subgraph g; A; end', 'ASRAI_UNSUPPORTED'],
    ['subgraph g; A; end; B --> g', 'ASRAI_UNSUPPORTED'],
    ['B --> g; subgraph g; A; end', 'ASRAI_UNSUPPORTED'],
    ['g --> h; subgraph g; A; end; subgraph h; B; end', 'ASRAI_UNSUPPORTED'],
    ['g --> B; subgraph g; subgraph h; B; end; end', 'ASRAI_UNSUPPORTED'],
    ['g[Node] --> B; subgraph g; A; end', 'ASRAI_UNSUPPORTED'],
    ['g --- B; subgraph g; A; end', 'ASRAI_UNSUPPORTED'],
    ['subgraph g; A; end; g <--> B', 'ASRAI_UNSUPPORTED'],
    ['g --> B; subgraph g; A; end; g@{ view: collapsed }', 'ASRAI_UNSUPPORTED'],
    ['g --> B; style g fill:#abcdef; subgraph g; A; end', 'ASRAI_UNSUPPORTED'],
    ['g --> B; icon g coffee; subgraph g; A; end', 'ASRAI_UNSUPPORTED'],
    ['subgraph g; A; end; subgraph h; A; end', 'ASRAI_UNSUPPORTED'],
    ['subgraph g; direction LR; A; end', 'ASRAI_UNSUPPORTED'],
    ['subgraph g [" "]; A; end', 'ASRAI_SYNTAX'],
    ['subgraph g [Label] junk; A; end', 'ASRAI_SYNTAX'],
  ];
  for (const [body, code] of cases) {
    const source = `flowchart TB; ${body}`;
    const expected = await run(source, 'validate');
    assert.equal(expected.accepted, false, body);
    assert.equal(expected.diagnostics[0].code, code, body);
    for (const operation of ['parse', 'layout', 'render']) assert.deepEqual(await run(source, operation), expected);
  }
});

const contains = (outer, inner) => inner.x >= outer.x && inner.y >= outer.y
  && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
const separate = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

test('a forward frame reference preserves node order, nested membership and ordinary edges', async () => {
  const source = [
    'flowchart LR', 'counter --> pickup', 'subgraph counter [Service desk]',
    'subgraph drinks; grind --> brew; end', 'end', 'pickup[Collect order]',
  ].join('\n');
  const { model } = await run(source);
  assert.deepEqual(model.nodes.map(node => node.id), ['pickup', 'grind', 'brew']);
  assert.equal(model.nodes[0].label, 'Collect order');
  assert.deepEqual(model.edges, [
    { source: 'counter', target: 'pickup', label: '', directed: true, groupSource: true },
    { source: 'grind', target: 'brew', label: '', directed: true },
  ]);
  assert.deepEqual(model.subgraphs, [
    { id: 'counter', label: 'Service desk', parentId: null, nodeIds: [] },
    { id: 'drinks', label: 'drinks', parentId: 'counter', nodeIds: ['grind', 'brew'] },
  ]);
  const { scene } = await run(source, 'layout');
  const [outer, inner] = scene.subgraphs;
  assert.ok(contains(outer, inner));
  assert.equal(scene.edges[0].points[0].x, outer.x + outer.width);
});

test('a group arrow joins the frame and the outside node on their facing sides', async () => {
  for (const [direction, axis, size, forward] of [
    ['TB', 'y', 'height', true], ['BT', 'y', 'height', false],
    ['LR', 'x', 'width', true], ['RL', 'x', 'width', false],
  ]) {
    const source = 'flowchart ' + direction + '; out{Ready?}; subgraph Team [Counter]; A; end; Team --> out';
    const { scene, svg } = await run(source, 'render');
    assert.deepEqual(scene, (await run(source, 'layout')).scene);
    const [frame] = scene.subgraphs;
    const [target, member] = scene.nodes;
    assert.ok(contains(frame, member) && separate(frame, target));
    const { points } = scene.edges[0];
    const start = points[0], end = points.at(-1);
    assert.equal(start[axis], frame[axis] + (forward ? frame[size] : 0));
    assert.equal(end[axis], target[axis] + (forward ? 0 : target[size]));
    assert.ok(forward ? start[axis] < end[axis] : start[axis] > end[axis]);
    assert.doesNotMatch(svg, /data-node-id="Team"/);
    assert.match(svg, /data-subgraph-id="Team"/);
    assert.match(svg, /<path data-edge-source="Team" data-edge-target="out" [^>]+marker-end=/);
    assert.ok(svg.includes('d="M' + start.x + ' ' + start.y + ' '));
  }
});

test('a wide target does not move the source port beyond the actual frame', async () => {
  const { scene } = await run('flowchart TB; g --> B[Collect your order at the pickup counter]; subgraph g; A; end', 'layout');
  const [frame] = scene.subgraphs;
  const [target] = scene.nodes;
  assert.ok(target.width > 2 * frame.width);
  assert.deepEqual(scene.edges[0].points[0], { x: frame.x + frame.width / 2, y: frame.y + frame.height });
});

test('frame resolution respects statement boundaries and reports incomplete declarations', async () => {
  const { model } = await run('flowchart TB\n%% subgraph A\nA --> B["note; subgraph A; end"]');
  assert.deepEqual(model.nodes.map(node => node.id), ['A', 'B']);
  assert.equal(Object.hasOwn(model.edges[0], 'groupSource'), false);
  const { diagnostics } = await run('flowchart TB\nTeam --> B\nsubgraph Team\nA\n', 'validate');
  assert.equal(diagnostics[0].code, 'ASRAI_SYNTAX');
  assert.equal(diagnostics[0].line, 4);
});

test('frame endpoints remain unsupported in node-only previews and timed animation', async () => {
  const source = 'flowchart LR\nsubgraph g; A; end; g --> B';
  for (const request of [
    { operation: 'preview', source, colorScheme: 'light', reducedMotion: true, events: [] },
    { operation: 'renderFrame', source: 'animated-' + source + '\nanimation {\nmove g -> B from 0ms to 100ms\n}', timestampMs: 50 },
  ]) {
    const result = await execute({ protocolVersion: 1, ...request });
    assert.equal(result.diagnostics[0].code, 'ASRAI_UNSUPPORTED');
  }
});

test('nested and sibling rectangles contain members and exclude unrelated nodes in all directions', async () => {
  for (const direction of ['TB', 'BT', 'LR', 'RL']) {
    const source = `flowchart ${direction}; subgraph root; A; subgraph nested; B; C; B --> C; end; end; subgraph sibling; D; end; X; A --> D; C --> X; B --> B; B --> C`;
    const { scene, svg } = await run(source, 'render');
    const [root, nested, sibling] = scene.subgraphs;
    const [a, b, c, d, x] = scene.nodes;
    assert.ok(contains(root, a) && contains(root, nested) && contains(nested, b) && contains(nested, c) && contains(sibling, d));
    assert.ok(separate(root, sibling) && separate(root, x) && separate(nested, a) && separate(sibling, x));
    for (const box of [...scene.nodes, ...scene.subgraphs]) {
      assert.ok(contains({ x: 0, y: 0, width: scene.width, height: scene.height }, box));
      assert.ok(box.width > 0 && box.height > 0 && Object.values(box).filter(value => typeof value === 'number').every(Number.isFinite));
    }
    for (let i = 0; i < scene.nodes.length; i++) for (let j = i + 1; j < scene.nodes.length; j++) assert.ok(separate(scene.nodes[i], scene.nodes[j]));
    assert.equal((svg.match(/data-subgraph-shape="true"/g) ?? []).length, 3);
    assert.deepEqual(await run(source, 'render'), { status: 'ok', scene, svg });
  }
});

test('group rendering escapes hostile labels and keeps plain diagrams unchanged in shape', async () => {
  const { svg } = await run('flowchart LR; subgraph group ["<script>alert(1)</script> & 日本語"]; A; end', 'render');
  assert.ok(svg.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; 日本語'));
  assert.ok(!svg.includes('<script>'));
  assert.equal(Object.hasOwn((await run('flowchart TB; A')).model, 'subgraphs'), false);
  assert.equal(Object.hasOwn((await run('flowchart TB; A', 'layout')).scene, 'subgraphs'), false);
});

test('quoted group delimiters and long Unicode titles survive semicolon statements', async () => {
  const label = '日本語; [brackets] {braces} (round) & '.repeat(20);
  const source = `flowchart TB; subgraph outer ["${label}"]; subgraph inner; A; end; end`;
  const { model } = await run(source);
  assert.equal(model.subgraphs[0].label, label.trim());
  assert.deepEqual(model.subgraphs[0].nodeIds, []);
  const { scene, svg } = await run(source, 'render');
  assert.ok(contains(scene.subgraphs[0], scene.subgraphs[1]));
  assert.ok(svg.includes(label.trim().replaceAll('&', '&amp;')));
  assert.ok(!svg.includes('NaN') && !svg.includes('Infinity'));
});

test('grouped two-node edges follow diagram direction even when target is declared first', async () => {
  for (const direction of ['TB', 'BT', 'LR', 'RL']) {
    const { scene } = await run(`flowchart ${direction}; subgraph target; B; end; subgraph source; A; end; A --> B`, 'layout');
    const [b, a] = scene.nodes;
    if (direction === 'TB') assert.ok(a.y + a.height < b.y);
    if (direction === 'BT') assert.ok(b.y + b.height < a.y);
    if (direction === 'LR') assert.ok(a.x + a.width < b.x);
    if (direction === 'RL') assert.ok(b.x + b.width < a.x);
  }
});
