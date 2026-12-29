import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const run = (operation, source) => execute({ protocolVersion: 1, operation, source });

test('a long arrow changes spacing without changing the solid line or its tip', async () => {
  const source = 'flowchart LR\nbake[Bake]--->check{Ready?} --> serve[Serve]';
  const { model } = await run('parse', source);
  assert.deepEqual(model.edges, [
    { source: 'bake', target: 'check', label: '', directed: true, minSpan: 2 },
    { source: 'check', target: 'serve', label: '', directed: true },
  ]);
  const { svg } = await run('render', source);
  const paths = svg.match(/<path data-edge-source="[^>]+>/g);
  assert.equal(paths.length, 2);
  assert.doesNotMatch(paths[0], /stroke-dasharray|marker-start/);
  for (const path of paths) assert.match(path, /marker-end="url\(#[^)]+\)"/);
  const width = path => path.match(/stroke-width="([^"]+)"/)[1];
  assert.equal(width(paths[0]), width(paths[1]));
});

test('a two-ended arrow keeps its place in a chain and its reciprocal has a separate path', async () => {
  const source = 'flowchart RL\nA-->B<-->C --- D; C --> B';
  const { model } = await run('parse', source);
  assert.deepEqual(model.edges, [
    { source: 'A', target: 'B', label: '', directed: true },
    { source: 'B', target: 'C', label: '', directed: true, startTip: 'arrow' },
    { source: 'C', target: 'D', label: '', directed: false },
    { source: 'C', target: 'B', label: '', directed: true },
  ]);
  const { scene, svg } = await run('render', source);
  assert.deepEqual(scene, (await run('layout', source.replace('<-->', '-->'))).scene);
  assert.notDeepEqual(scene.edges[1].points, scene.edges[3].points.toReversed());

  const paths = svg.match(/<path data-edge-source="[^>]+>/g);
  assert.deepEqual(paths.map(path => path.includes('marker-start=')), [false, true, false, false]);
  assert.deepEqual(paths.map(path => path.includes('marker-end=')), [true, true, false, true]);
  const arrows = new Map(Array.from(svg.matchAll(/<marker id="([^"]+)"[^>]*orient="([^"]+)"[^>]*><path /g),
    ([, id, orient]) => [id, orient]));
  const start = paths[1].match(/marker-start="url\(#([^)]+)\)"/)[1];
  assert.equal(arrows.get(start), 'auto-start-reverse');
  assert.ok(arrows.has(paths[1].match(/marker-end="url\(#([^)]+)\)"/)[1]));
});

test('a cross belongs to one directed link and leaves x-prefixed targets intact', async () => {
  const source = 'flowchart LR\nexit--xxray --- X --o oven --> ok';
  const { model } = await run('parse', source);
  assert.deepEqual(model.nodes.map(node => node.id), ['exit', 'xray', 'X', 'oven', 'ok']);
  assert.deepEqual(model.edges, [
    { source: 'exit', target: 'xray', label: '', directed: true, endTip: 'cross' },
    { source: 'xray', target: 'X', label: '', directed: false },
    { source: 'X', target: 'oven', label: '', directed: true, endTip: 'circle' },
    { source: 'oven', target: 'ok', label: '', directed: true },
  ]);
  const { scene, svg } = await run('render', source);
  assert.deepEqual(scene, (await run('layout', source.replace('--x', '-->'))).scene);
  const paths = svg.match(/<path data-edge-source="[^>]+>/g);
  assert.doesNotMatch(paths[0], /stroke-dasharray|marker-start/);
  assert.equal(paths[0].match(/stroke-width="([^"]+)"/)[1], paths[3].match(/stroke-width="([^"]+)"/)[1]);
  assert.doesNotMatch(paths[1], /marker-/);
  const markers = new Map(Array.from(svg.matchAll(/<marker id="([^"]+)"[^>]*>(.*?)<\/marker>/g),
    ([, id, shape]) => [id, shape]));
  const tip = path => markers.get(path.match(/marker-end="url\(#([^)]+)\)"/)[1]);
  assert.match(tip(paths[2]), /^<circle /);
  assert.match(tip(paths[3]), /^<path /);
  const diagonals = Array.from(tip(paths[0]).matchAll(/<line x1="(\d+)" y1="(\d+)" x2="(\d+)" y2="(\d+)" [^>]+>/g),
    ([, x1, y1, x2, y2]) => Math.sign((x2 - x1) * (y2 - y1)));
  assert.deepEqual(diagonals.sort(), [-1, 1]);
});

test('destination circles preserve adjacent IDs and stay local to their own links', async () => {
  const source = 'flowchart LR\norder--ooffer --- xray --> ok --o order';
  const { model } = await run('parse', source);
  assert.deepEqual(model.nodes.map(node => node.id), ['order', 'offer', 'xray', 'ok']);
  assert.deepEqual(model.edges, [
    { source: 'order', target: 'offer', label: '', directed: true, endTip: 'circle' },
    { source: 'offer', target: 'xray', label: '', directed: false },
    { source: 'xray', target: 'ok', label: '', directed: true },
    { source: 'ok', target: 'order', label: '', directed: true, endTip: 'circle' },
  ]);
  const { scene, svg } = await run('render', source);
  assert.deepEqual(scene, (await run('layout', source.replaceAll('--o', '-->'))).scene);
  const markers = new Map(Array.from(svg.matchAll(/<marker id="([^"]+)"[^>]*><(circle|path) /g),
    ([, id, shape]) => [id, shape]));
  assert.equal(markers.size, 2);
  const edges = svg.match(/<path data-edge-source="[^>]+>/g);
  const tips = edges.map(path => markers.get(path.match(/marker-end="url\(#([^)]+)\)"/)?.[1]));
  assert.deepEqual(tips, ['circle', undefined, 'path', 'circle']);
  assert.doesNotMatch(edges[1], /marker-end=/);
  assert.doesNotMatch(edges[0], /stroke-dasharray|marker-start/);
});

test('inline solid labels render like pipe labels in a mixed chain', async () => {
  const inline = 'flowchart LR\nwet{Wet batter?} --   Yes   --> bake[Bake longer] -->|Next| check -- retry --> wet';
  const pipes = inline.replace('--   Yes   -->', '-->|Yes|').replace('-- retry -->', '-->|retry|');
  const parsed = await run('parse', inline);
  assert.deepEqual(parsed, await run('parse', pipes));
  assert.deepEqual(parsed.model.nodes.map(node => node.id), ['wet', 'bake', 'check']);
  const rendered = await run('render', inline);
  assert.deepEqual(rendered, await run('render', pipes));
  assert.equal(rendered.svg.match(/>Yes<\/text>/g)?.length, 1);
});

test('an inline dotted arrow keeps its own label and tip in a mixed chain', async () => {
  const source = 'flowchart LR\nA -.  Retry_2\t.-> B -.- C -- wait --> D';
  const { model } = await run('parse', source);
  assert.deepEqual(model.nodes.map(node => node.id), ['A', 'B', 'C', 'D']);
  assert.deepEqual(model.edges, [
    { source: 'A', target: 'B', label: 'Retry_2', directed: true, stroke: 'dotted' },
    { source: 'B', target: 'C', label: '', directed: false, stroke: 'dotted' },
    { source: 'C', target: 'D', label: 'wait', directed: true },
  ]);
  const { scene, svg } = await run('render', source);
  const solid = await run('render', source.replace('-.  Retry_2\t.->', '-->|Retry_2|'));
  assert.deepEqual(scene, solid.scene);
  const paths = svg.match(/<path data-edge-source=[^>]+>/g);
  assert.match(paths[0], /stroke-dasharray="2 3"/);
  assert.match(paths[0], /marker-end=/);
  assert.doesNotMatch(paths[1], /marker-end=/);
  assert.doesNotMatch(paths[2], /stroke-dasharray=/);
  assert.equal(svg.match(/>Retry_2<\/text>/g)?.length, 1);
});

test('only the urgent branch gets a thick arrow and its inline label', async () => {
  const source = 'flowchart LR\nwet{Wet batter?} ==\tRush_2   ==> bake[Bake longer]\nwet -->|No| cool[Cool]';
  const { model } = await run('parse', source);
  assert.deepEqual(model.nodes.map(node => node.id), ['wet', 'bake', 'cool']);
  assert.deepEqual(model.edges, [
    { source: 'wet', target: 'bake', label: 'Rush_2', directed: true, stroke: 'thick' },
    { source: 'wet', target: 'cool', label: 'No', directed: true },
  ]);
  const { scene, svg } = await run('render', source);
  const control = await run('render', source.replace('==\tRush_2   ==>', '-->|Rush_2|'));
  assert.deepEqual(scene, control.scene);
  assert.match(svg, /<path data-edge-source="wet" data-edge-target="bake" [^>]*stroke-width="3\.5"[^>]*marker-end=/);
  assert.equal(svg.match(/>Rush_2<\/text>/g)?.length, 1);
  assert.equal(svg.replace('stroke-width="3.5"', 'stroke-width="1.5"'), control.svg);
});

function polygons(svg) {
  return [...svg.matchAll(/<polygon data-node-shape="true" [^>]+points="([^"]+)"/g)]
    .map(([, points]) => points.split(' ').map(pair => pair.split(',').map(Number)));
}

test('a document keeps its label inert and connects midway along its straight side', async () => {
  const { scene, svg } = await run('render', 'graph LR\nA@{ shape: doc, label: "<script> & Co" } --> B');
  assert.match(svg, />&lt;script&gt; &amp; Co<\/text>/);
  assert.doesNotMatch(svg, /<script>/);
  const [{ x, y, width, height }, b] = scene.nodes;
  assert.deepEqual(scene.edges[0].points, [
    { x: x + width, y: y + height / 2 }, { x: b.x, y: b.y + b.height / 2 },
  ]);
});

test('a document loop meets the two extrema of the rendered wave', async () => {
  const { scene, svg } = await run('render', 'graph LR\nA@{ shape: doc, label: "Invoice" } --> A; A --> A');
  const [{ x, y, width, height }] = scene.nodes;
  const [, path] = svg.match(/<path data-node-shape="true" [^>]+ d="([^"]+)"/);
  assert.equal(path.replace(/[\d. ]/g, ''), 'MHVQQZ');
  const [startX, top, endX, base, rx, ry, midX, midY, lx, ly, left, bottom] = path.match(/[\d.]+/g).map(Number);
  assert.deepEqual([startX, top, endX, left], [x, y, x + width, x]);
  assert.deepEqual([midX, midY, bottom], [x + width / 2, base, base]);
  assert.deepEqual([lx, rx], [x + width / 4, x + 3 * width / 4]);
  // The second loop meets the quadratic midpoints, one above and one below the 92% line.
  const { points } = scene.edges[1];
  assert.deepEqual(points[0], { x: lx, y: (base + ly) / 2 });
  assert.deepEqual(points.at(-1), { x: rx, y: (base + ry) / 2 });
  assert.ok(points[0].y < y + 0.92 * height);
  assert.equal(points.at(-1).y, y + height);
});

test('parallel vertical links meet the wave at different heights and the flat top at one height', async () => {
  const source = 'graph TB\nA@{ shape: doc, label: "Receipt" } --> B@{ shape: doc, label: "Copy" }; A --- B; A --> B';
  const { scene: { nodes: [a, b], edges } } = await run('layout', source);
  const [left, middle, right] = edges.map(edge => edge.points[0].y);
  assert.ok(a.y < left && left < middle && middle < right && right < a.y + a.height);
  for (const { points } of edges) assert.equal(points.at(-1).y, b.y);
});

test('preparation has a flat span for its label and points toward a four-sided decision', async () => {
  const { scene, svg } = await run('render', 'flowchart LR\nprep{{Preheat oven}} --> hot{Ready?}');
  const [{ x, y, width, height }, decision] = scene.nodes;
  const [hexagon, diamond] = polygons(svg);
  assert.equal(diamond.length, 4);
  const left = hexagon[0][0];
  const right = hexagon[1][0];
  assert.ok(x < left && left < right && right < x + width);
  assert.deepEqual(hexagon, [
    [left, y], [right, y], [x + width, y + height / 2],
    [right, y + height], [left, y + height], [x, y + height / 2],
  ]);
  assert.deepEqual(scene.edges[0].points, [
    { x: x + width, y: y + height / 2 }, { x: decision.x, y: decision.y + decision.height / 2 },
  ]);
  const [, labelX, font] = svg.match(/<text x="([^"]+)" [^>]+font-size="([^"]+)">Preheat oven<\/text>/).map(Number);
  assert.equal(labelX, x + width / 2);
  assert.ok(font >= 12 && 'Preheat oven'.length * font < right - left);
});

function onOutline(vertices, { x, y }) {
  return vertices.some(([ax, ay], index) => {
    const [bx, by] = vertices.at(index - 1);
    const length = Math.hypot(ax - bx, ay - by);
    return Math.abs(Math.hypot(x - ax, y - ay) + Math.hypot(x - bx, y - by) - length) < 1e-8;
  });
}

test('parallel arrows extend to both left slopes of a decision without moving their lanes', async () => {
  const source = 'flowchart LR\nA --> B{OK?}\nA --> B';
  const { scene, svg } = await run('render', source);
  const { scene: control } = await run('layout', source.replace('{OK?}', ''));
  const [diamond] = polygons(svg);
  for (const [index, { points }] of scene.edges.entries()) {
    const [start, end] = points;
    const offset = control.edges[index].points[0].y - control.nodes[0].y - control.nodes[0].height / 2;
    const [a, b] = scene.nodes;
    assert.equal(points.length, 2);
    assert.deepEqual(start, { x: a.x + a.width, y: a.y + a.height / 2 + offset });
    assert.equal(end.y, start.y);
    assert.ok(end.x > b.x && end.x < b.x + b.width / 2);
    assert.ok(onOutline(diamond, points[1]));
    assert.ok(svg.includes(`d="M${start.x} ${start.y} L${points[1].x} ${end.y}"`));
  }
  assert.notEqual(scene.edges[0].points[1].y, scene.edges[1].points[1].y);
});

test('opposing links and nested loops meet the diamond slopes in oversized cells', async () => {
  for (const direction of ['LR', 'RL', 'TB', 'BT']) {
    const source = `flowchart ${direction}\nA{Ready} --> B{Done}\nB --> A\nA --> A\nA --> A\nC((Larger cell))`;
    const { scene, svg } = await run('render', source);
    const [a, b] = polygons(svg);
    const [out, back, inner, outer] = scene.edges;
    assert.notDeepEqual(out.points, back.points.toReversed());
    assert.notDeepEqual(inner.points[0], outer.points[0]);
    for (const { source, target, points } of scene.edges) {
      assert.ok(onOutline(source === 'A' ? a : b, points[0]));
      assert.ok(onOutline(target === 'A' ? a : b, points.at(-1)));
    }
  }
});

test('parallel links and loops meet the drawn hexagon segments in every direction', async () => {
  for (const direction of ['LR', 'RL', 'TB', 'BT']) {
    const source = `flowchart ${direction}\nA{{A}} --> B{{Preheat oven}}\nA --- B\nA --> A\nA --> A`;
    const { scene, svg } = await run('render', source);
    const [a, b] = polygons(svg);
    assert.notDeepEqual(scene.edges[0].points, scene.edges[1].points);
    for (const { target, points } of scene.edges) {
      assert.ok(onOutline(a, points[0]));
      assert.ok(onOutline(target === 'A' ? a : b, points.at(-1)));
    }
  }
});

test('links meet the outer subroutine box and its full-height bars leave room for the label', async () => {
  const source = 'flowchart LR\n  cool[Cool] --> frost[[Make frosting]] --> party(Add candles)';
  const { scene, svg } = await run('render', source);
  const [cool, { x, y, width, height }] = scene.nodes;
  assert.ok(width > cool.width);
  assert.deepEqual(scene.edges[0].points.at(-1), { x, y: y + height / 2 });
  assert.deepEqual(scene.edges[1].points[0], { x: x + width, y: y + height / 2 });
  assert.equal(svg.match(/data-node-shape="true"/g).length, 3);
  assert.match(svg, /<g data-node-id="frost"><g data-node-shape="true" [^>]+><rect [^>]+\/><line [^>]+\/><line [^>]+\/><\/g>/);
  const bars = [...svg.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"\/>/g)];
  assert.equal(bars.length, 2);
  for (const [, x1, y1, x2, y2] of bars) {
    assert.equal(x1, x2);
    assert.deepEqual([+y1, +y2], [y, y + height]);
  }
  const [left, right] = bars.map(bar => +bar[1]);
  const [, labelX, font] = svg.match(/<text x="([^"]+)" [^>]+font-size="([^"]+)">Make frosting<\/text>/).map(Number);
  assert.equal(labelX, x + width / 2);
  assert.ok(font >= 12);
  const halfText = 'Make frosting'.length * font / 2;
  assert.ok(x < left && left < labelX - halfText);
  assert.ok(labelX + halfText < right && right < x + width);
});

test('a stadium keeps its quoted label and has deeper corners than an ordinary rounded node', async () => {
  const source = 'flowchart LR\ntimer(["The timer rings ]); A & B"]); timer --> test(Check) --> done';
  const { model } = await run('parse', source);
  assert.deepEqual(model.nodes, [
    { id: 'timer', label: 'The timer rings ]); A & B', shape: 'stadium' },
    { id: 'test', label: 'Check', shape: 'rounded' },
    { id: 'done', label: 'done', shape: 'rect' },
  ]);
  const { scene, svg } = await run('render', source);
  const [{ x, y, width, height }, check] = scene.nodes;
  assert.ok(width > height && width > check.width);
  assert.deepEqual(scene.edges[0].points[0], { x: x + width, y: y + height / 2 });
  assert.ok(svg.includes(`width="${width}" height="${height}" rx="${height / 2}" ry="${height / 2}"/>`));
  assert.match(svg, /<g data-node-id="test"><rect [^>]+ rx="10"\/>/);
  const [, labelX, labelY, font] = svg.match(/<text x="([^"]+)" y="([^"]+)" [^>]+font-size="([^"]+)">The timer rings \]\); A &amp; B<\/text>/).map(Number);
  assert.equal(labelX, x + width / 2);
  assert.equal(labelY, y + height / 2);
  assert.ok(font >= 12);
});

test('one cylinder covers a closed curved body and lid while bare references keep its quoted label', async () => {
  const source = 'flowchart LR\nsubgraph front [Counter]\norder[("Order book )]; A & B")]; order --> pay[Pay]\nend';
  const { model } = await run('parse', source);
  assert.deepEqual(model.nodes, [
    { id: 'order', label: 'Order book )]; A & B', shape: 'cylinder' },
    { id: 'pay', label: 'Pay', shape: 'rect' },
  ]);
  assert.deepEqual(model.subgraphs[0].nodeIds, ['order', 'pay']);
  const { scene, svg } = await run('render', source);
  const [{ x, y, width, height }, pay] = scene.nodes;
  assert.deepEqual(scene.edges[0].points[0], { x: x + width, y: y + height / 2 });
  assert.equal(svg.match(/data-node-shape="true"/g).length, 2);
  assert.match(svg, /<g data-node-id="order"><g data-node-shape="true" [^>]+><path d="M[^"]+ A[^"]+ Z"\/><ellipse /);
  assert.match(svg, /<g data-node-id="pay"><rect data-node-shape="true"/);
  assert.ok(width > pay.width);
  const [, cx, cy, rx, ry] = svg.match(/<ellipse cx="([^"]+)" cy="([^"]+)" rx="([^"]+)" ry="([^"]+)"/).map(Number);
  assert.equal(cx, x + width / 2);
  assert.equal(cy - ry, y);
  assert.equal(2 * rx, width);
  const [, labelY, font] = svg.match(/<text x="[^"]+" y="([^"]+)" [^>]+font-size="([^"]+)">Order book \)\]; A &amp; B<\/text>/).map(Number);
  assert.ok(font >= 12 && labelY - font / 2 > cy + ry && labelY + font / 2 < y + height - ry);
});

test('a circle reuses its node and keeps a long quoted label centered inside the outline', async () => {
  const source = 'flowchart LR\nA(Start) --> B; B(("Baking complete )); cool & serve")); B --> C';
  const { model } = await run('parse', source);
  assert.deepEqual(model.nodes, [
    { id: 'A', label: 'Start', shape: 'rounded' },
    { id: 'B', label: 'Baking complete )); cool & serve', shape: 'circle' },
    { id: 'C', label: 'C', shape: 'rect' },
  ]);
  const result = await run('render', source);
  const { svg, scene } = result;
  const [start, circle, end] = scene.nodes;
  assert.equal(circle.width, circle.height);
  assert.ok(circle.width > start.width);
  assert.equal(start.y + start.height / 2, circle.y + circle.height / 2);
  assert.equal(end.y + end.height / 2, circle.y + circle.height / 2);
  const r = circle.width / 2;
  const cx = circle.x + r;
  const cy = circle.y + r;
  assert.match(svg, /<g data-node-id="B"><circle data-node-shape="true" fill="#eff6ff" stroke="#31577d"/);
  assert.ok(svg.includes(`cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central"`));
  assert.match(svg, />Baking complete \)\); cool &amp; serve<\/text>/);
  assert.deepEqual(scene.edges[0].points.at(-1), { x: cx - r, y: cy });
  assert.deepEqual(scene.edges[1].points[0], { x: cx + r, y: cy });
  assert.deepEqual(await run('render', source), result);
});

test('renders the existing layout as an accessible SVG with distinct edge labels and arrowheads', async () => {
  const source = 'flowchart LR\nA[Start] -->|yes| B(Finish)\nA --- B\nA -->|retry| B\nC{Choice}';
  const { status, scene, svg } = await run('render', source);
  assert.equal(status, 'ok');
  assert.deepEqual(scene, (await run('layout', source)).scene);
  assert.match(svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" role="img"/);
  assert.ok(svg.includes(`viewBox="0 0 ${scene.width} ${scene.height}"`));
  assert.match(svg, /<title>Flowchart<\/title>/);
  assert.match(svg, /<g data-node-id="A"><rect [^>]+\/><text [^>]+>Start<\/text><\/g>/);
  assert.match(svg, /<g data-node-id="B"><rect [^>]+ rx="10"\/><text [^>]+>Finish<\/text><\/g>/);
  assert.match(svg, /<g data-node-id="C"><polygon [^>]+\/><text [^>]+>Choice<\/text><\/g>/);
  const paths = [...svg.matchAll(/<path data-edge-source="A" data-edge-target="B" d="([^"]+)"([^>]+)\/>/g)];
  assert.equal(paths.length, 3);
  assert.equal(new Set(paths.map(([, path]) => path)).size, 3);
  const markerId = /<marker id="([^"]+)"/.exec(svg)?.[1];
  assert.ok(markerId);
  assert.deepEqual(paths.map(([, , attributes]) => attributes.includes(`marker-end="url(#${markerId})"`)),
    [true, false, true]);
  const labels = [...svg.matchAll(/<text data-edge-source="A" data-edge-target="B" [^>]+>([^<]+)<\/text>/g)];
  assert.deepEqual(labels.map(([, label]) => label), ['yes', 'retry']);
});

test('draws each declared node at its own position when spatial order differs from declaration order', async () => {
  const source = 'flowchart LR\nFinish[Done]\nStart[Begin]\nStart -->|yes| Finish';
  const { scene, svg } = await run('render', source);
  assert.deepEqual(scene.nodes.map(({ id }) => id), ['Finish', 'Start']);
  assert.ok(scene.nodes[0].x > scene.nodes[1].x);

  const rectangles = [...svg.matchAll(/<g data-node-id="([^"]+)"><rect [^>]+ x="([^"]+)" y="([^"]+)"[^>]+\/><text [^>]+>([^<]+)<\/text><\/g>/g)];
  assert.deepEqual(rectangles.map(([, id, x, y, label]) => ({ id, x: Number(x), y: Number(y), label })),
    scene.nodes.map(({ id, x, y }, index) => ({ id, x, y, label: ['Done', 'Begin'][index] })));
});

test('serializes Unicode and XML metacharacters as label text', async () => {
  const { svg } = await run('render', 'flowchart TB\nA["A & <B> 🌿"] -->|"x < y & z > y"| B');
  assert.match(svg, />A &amp; &lt;B&gt; 🌿<\/text>/);
  assert.match(svg, />x &lt; y &amp; z &gt; y<\/text>/);
});

test('preserves markup-like label text and carriage returns when read as XML', async () => {
  const nodeLabel = '<b>Node</b>\r&#60;';
  const edgeLabel = '<b>Edge</b>\r&lt;';
  const source = `flowchart LR\nA["${nodeLabel}"] -->|"${edgeLabel}"| B`;
  const { model } = await run('parse', source);
  assert.equal(model.nodes[0].label, nodeLabel);
  assert.equal(model.edges[0].label, edgeLabel);

  const { svg } = await run('render', source);
  assert.match(svg, /<text [^>]+>&lt;b&gt;Node&lt;\/b&gt;&#13;&amp;#60;<\/text>/);
  assert.match(svg, /<text data-edge-source="A" data-edge-target="B" [^>]+>&lt;b&gt;Edge&lt;\/b&gt;&#13;&amp;lt;<\/text>/);
});

test('draws an explicitly blank node without an empty text element', async () => {
  const { svg } = await run('render', 'flowchart TB\nA["  "]');
  assert.match(svg, /<g data-node-id="A"><rect [^>]+\/><\/g>/);
});

test('returns parser diagnostics for rejected render source and rejects invalid transport input', async () => {
  for (const source of ['flowchart XX\nA', 'flowchart LR\nA -->', 'flowchart LR\nA(((Double circle)))', 'flowchart LR\nA((Stop)']) {
    const expected = await run('validate', source);
    assert.equal(expected.accepted, false);
    assert.deepEqual(await run('render', source), expected);
  }
  await assert.rejects(run('render', null), { name: 'TypeError', message: 'Render source must be a string' });
});

test('mixed links keep stroke and direction independent without moving endpoints', async () => {
  const source = 'flowchart LR\nA-.->B-.-C-->D---E';
  const { model } = await run('parse', source);
  assert.deepEqual(model.edges.map(({ stroke, directed }) => [stroke, directed]), [
    ['dotted', true], ['dotted', false], [undefined, true], [undefined, false],
  ]);
  const { svg, scene } = await run('render', source);
  assert.deepEqual(scene, (await run('layout', 'flowchart LR\nA-->B---C-->D---E')).scene);
  const paths = svg.match(/<path data-edge-source=[^>]+>/g);
  assert.equal(paths.length, 4);
  for (const [index, path] of paths.entries()) {
    assert.match(path, /stroke-width="1\.5"/);
    if (index < 2) assert.match(path, /stroke-dasharray="2 3"/);
    else assert.doesNotMatch(path, /stroke-dasharray/);
    assert.equal(path.includes('marker-end='), index % 2 === 0);
  }
});

test('thick links widen only their own paths and keep arrowheads independent', async () => {
  const source = 'flowchart LR\nA[Prep]==>B[Oven]===C-.->D-->|serve|E';
  const { model } = await run('parse', source);
  assert.deepEqual(model.edges, [
    { source: 'A', target: 'B', label: '', directed: true, stroke: 'thick' },
    { source: 'B', target: 'C', label: '', directed: false, stroke: 'thick' },
    { source: 'C', target: 'D', label: '', directed: true, stroke: 'dotted' },
    { source: 'D', target: 'E', label: 'serve', directed: true },
  ]);
  const { svg, scene } = await run('render', source);
  const control = await run('render', 'flowchart LR\nA[Prep]-->B[Oven]---C-.->D-->|serve|E');
  assert.deepEqual(scene, control.scene);
  const paths = svg.match(/<path data-edge-source=[^>]+>/g);
  assert.equal(paths.length, 4);
  assert.match(paths[0], /marker-end=/);
  assert.doesNotMatch(paths[1], /marker-/);
  assert.equal(svg.match(/stroke-width="3\.5"/g)?.length, 2);
  for (const path of paths.slice(0, 2)) {
    assert.match(path, /stroke-width="3\.5"/);
    assert.doesNotMatch(path, /stroke-dasharray/);
  }
  assert.equal(svg.replaceAll('stroke-width="3.5"', 'stroke-width="1.5"'), control.svg);
});
