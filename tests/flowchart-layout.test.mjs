import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const layout = source => execute({ protocolVersion: 1, operation: 'layout', source });

test('stadium ports follow the semicircular ends and straight sides for parallel links and loops', async () => {
  for (const direction of ['LR', 'RL', 'TB', 'BT']) {
    const { scene } = await layout(`flowchart ${direction}\nA([Start]) --> B([The timer rings])\nA --- B\nA --> A\nA --> A\nA --> A`);
    const [a, b] = scene.nodes;
    assert.ok(a.width > a.height && b.width > a.width);
    assert.notDeepEqual(scene.edges[0].points, scene.edges[1].points);
    for (const { target, points } of scene.edges) {
      for (const [box, point] of [[a, points[0]], [target === 'A' ? a : b, points.at(-1)]]) {
        const radius = box.height / 2;
        // The entire outline is one radius from the segment between cap centers.
        const nearestX = Math.max(box.x + radius, Math.min(point.x, box.x + box.width - radius));
        const distance = Math.hypot(point.x - nearestX, point.y - (box.y + radius));
        assert.ok(Math.abs(distance - radius) < 1e-8);
      }
    }
  }
});

test('parallel links and loops meet the cylinder sides or the outer half of each elliptical rim', async () => {
  for (const direction of ['LR', 'RL', 'TB', 'BT']) {
    const source = `flowchart ${direction}\nA[(Orders)] --> B[(Older orders)]\nA --- B\nA --> A\nB --> C((Stop))`;
    const { scene } = await layout(source);
    const [a, b] = scene.nodes;
    assert.notDeepEqual(scene.edges[0].points, scene.edges[1].points);
    for (const { target, points } of scene.edges.slice(0, 3)) {
      for (const [box, point] of [[a, points[0]], [target === 'A' ? a : b, points.at(-1)]]) {
        const rx = box.width / 2;
        const ry = box.height / 8;
        const dx = Math.abs(point.x - box.x - rx);
        const dy = Math.abs(point.y - box.y - box.height / 2);
        const beyondSide = Math.max(0, dy - (box.height / 2 - ry));
        assert.ok(Math.abs(Math.hypot(dx / rx, beyondSide / ry) - 1) < 1e-8);
      }
    }
  }
});

test('parallel routes and loops meet the circle itself across directions and inside a group', async () => {
  for (const direction of ['LR', 'RL', 'TB', 'BT']) {
    const source = `flowchart ${direction}\nsubgraph S\nA((Stop)) --> B((Longer label))\nA --- B\nA --> A\nend`;
    const { scene } = await layout(source);
    const [a, b] = scene.nodes;
    const [group] = scene.subgraphs;
    assert.ok(a.x + a.width < b.x || b.x + b.width < a.x || a.y + a.height < b.y || b.y + b.height < a.y);
    for (const node of [a, b]) {
      assert.equal(node.width, node.height);
      assert.ok(group.x < node.x && node.x + node.width < group.x + group.width);
      assert.ok(group.y < node.y && node.y + node.height < group.y + group.height);
    }
    for (const { target, points } of scene.edges) {
      for (const [node, point] of [[a, points[0]], [target === 'A' ? a : b, points.at(-1)]]) {
        const radius = node.width / 2;
        const distance = Math.hypot(point.x - node.x - radius, point.y - node.y - radius);
        assert.ok(Math.abs(distance - radius) < 1e-8);
      }
    }
    assert.notDeepEqual(scene.edges[0].points, scene.edges[1].points);
  }
});

test('uses edge direction for placement and retains node declaration order', async () => {
  const cases = [
    ['LR', 'x', 'y', 'width', 'height', true],
    ['RL', 'x', 'y', 'width', 'height', false],
    ['TB', 'y', 'x', 'height', 'width', true],
    ['BT', 'y', 'x', 'height', 'width', false],
  ];
  for (const [direction, along, across, length, breadth, forward] of cases) {
    const source = `flowchart ${direction}\nB{Finish}\nA(Start) --- B`;
    const response = await layout(source);
    assert.equal(response.status, 'ok');
    const { scene } = response;
    const [last, first] = scene.nodes;
    assert.deepEqual(scene.nodes.map(node => node.id), ['B', 'A']);

    const [leftOrTop, rightOrBottom] = forward ? [first, last] : [last, first];
    assert.ok(leftOrTop[along] + leftOrTop[length] < rightOrBottom[along]);
    const center = first[across] + first[breadth] / 2;
    assert.equal(last[across] + last[breadth] / 2, center);

    assert.deepEqual(scene.edges, [{
      source: 'A',
      target: 'B',
      points: [
        { [along]: first[along] + (forward ? first[length] : 0), [across]: center },
        { [along]: last[along] + (forward ? 0 : last[length]), [across]: center },
      ],
    }]);
    for (const node of scene.nodes) {
      assert.ok(node.x >= 0 && node.width > 0 && node.x + node.width <= scene.width);
      assert.ok(node.y >= 0 && node.height > 0 && node.y + node.height <= scene.height);
    }
  }
});

test('normalizes TD to TB before layout', async () => {
  const statement = '\nA[Start] -->|yes| B[Finish]';
  assert.deepEqual(await layout(`graph TD${statement}`), await layout(`flowchart TB${statement}`));
});

test('passes parser diagnostics through layout and rejects non-string transport input', async () => {
  for (const source of ['graph LR\nA -->', 'graph LR\nA(((Double circle)))', 'graph LR\nA((Stop)']) {
    const validation = await execute({ protocolVersion: 1, operation: 'validate', source });
    assert.equal(validation.accepted, false);
    assert.deepEqual(await layout(source), validation);
  }
  await assert.rejects(layout(null), TypeError);
});

function assertAttached(point, node) {
  assert.ok(point.x >= node.x && point.x <= node.x + node.width);
  assert.ok(point.y >= node.y && point.y <= node.y + node.height);
  assert.ok(point.x === node.x || point.x === node.x + node.width
    || point.y === node.y || point.y === node.y + node.height);
}

function assertSceneBounds(scene) {
  const nodes = new Map(scene.nodes.map(node => [node.id, node]));
  for (const { source, target, points } of scene.edges) {
    assertAttached(points[0], nodes.get(source));
    assertAttached(points.at(-1), nodes.get(target));
    for (const { x, y } of points) {
      assert.ok(x >= 0 && x <= scene.width && y >= 0 && y <= scene.height);
    }
  }
  for (const [index, node] of scene.nodes.entries()) {
    assert.ok(node.x >= 0 && node.width > 0 && node.x + node.width <= scene.width);
    assert.ok(node.y >= 0 && node.height > 0 && node.y + node.height <= scene.height);
    for (const other of scene.nodes.slice(index + 1)) {
      assert.ok(node.x + node.width <= other.x || other.x + other.width <= node.x
        || node.y + node.height <= other.y || other.y + other.height <= node.y);
    }
  }
}

test('lays out a cycle and separate components in every direction', async () => {
  for (const [direction, along, across, forward] of [
    ['LR', 'x', 'y', true], ['RL', 'x', 'y', false],
    ['TB', 'y', 'x', true], ['BT', 'y', 'x', false],
  ]) {
    const source = `flowchart ${direction}\nA; C; B; D\nA --> B --> A\nE --> D`;
    const response = await layout(source);
    assert.equal(response.status, 'ok');
    const { scene } = response;
    const [a, c, b, d, e] = scene.nodes;
    assert.deepEqual(scene.nodes.map(({ id }) => id), ['A', 'C', 'B', 'D', 'E']);
    assert.equal(a[along] < b[along], forward);
    assert.equal(e[along] < d[along], forward);
    assert.equal(a[across], b[across]);
    assert.equal(e[across], d[across]);
    assert.ok(a[across] < c[across] && c[across] < d[across]);
    assert.deepEqual(scene.edges.map(({ source, target }) => [source, target]), [
      ['A', 'B'], ['B', 'A'], ['E', 'D'],
    ]);
    assert.notDeepEqual(scene.edges[0].points, [...scene.edges[1].points].reverse());
    assertSceneBounds(scene);
    assert.deepEqual(await layout(source), response);
  }
});

test('routes each self-link and parallel edge separately', async () => {
  const response = await layout('flowchart TB\nA --> A\nA --> B\nA --- A\nA --- B\nA -->|yes| B');
  assert.equal(response.status, 'ok');
  const { scene } = response;
  const [a] = scene.nodes;
  assert.deepEqual(scene.edges.map(({ source, target }) => [source, target]), [
    ['A', 'A'], ['A', 'B'], ['A', 'A'], ['A', 'B'], ['A', 'B'],
  ]);
  const [firstLoop, secondLoop] = scene.edges.filter(({ target }) => target === 'A');
  for (const { points } of [firstLoop, secondLoop]) {
    assert.notDeepEqual(points[0], points.at(-1));
    assert.ok(points.slice(1, -1).some(({ x }) => x > a.x + a.width));
  }
  const distinctPaths = new Set(scene.edges.map(({ points }) => JSON.stringify(points)));
  assert.equal(distinctPaths.size, scene.edges.length);
  assertSceneBounds(scene);
});

test('keeps a downstream branch after a cycle even if declared first', async () => {
  const response = await layout('flowchart LR\nB\nA --> C --> A\nA --> B');
  assert.equal(response.status, 'ok');
  const { scene } = response;
  const [b, a] = scene.nodes;
  assert.ok(a.x + a.width < b.x);
  assertSceneBounds(scene);
});

test('one extra dash lengthens only the selected step in a chain', async () => {
  for (const [direction, axis] of [['LR', 'x'], ['RL', 'x'], ['TB', 'y'], ['BT', 'y']]) {
    const source = `flowchart ${direction}\nstart--->wait --> done; other --> endNode`;
    const { scene } = await layout(source);
    const baseline = await layout(source.replace('--->', '-->'));
    const lengths = graph => graph.edges.map(({ points }) => Math.abs(points[0][axis] - points.at(-1)[axis]));
    assert.ok(lengths(scene)[0] >= lengths(baseline.scene)[0] + 24);
    assert.deepEqual(lengths(scene).slice(1), lengths(baseline.scene).slice(1));
    assert.equal(scene.edges[0].points.length, 2);
    assertSceneBounds(scene);
  }
});

test('parallel links keep the larger span through group projection', async () => {
  const source = 'flowchart LR\nsubgraph S\nA\nend\nA ---> B\nA --> B';
  const { scene } = await layout(source);
  const baseline = await layout(source.replace('--->', '-->'));
  assert.ok(scene.nodes[1].x >= baseline.scene.nodes[1].x + 24);
  assert.notDeepEqual(scene.edges[0].points, scene.edges[1].points);
  assertSceneBounds(scene);
});

function assertAvoids({ points }, box) {
  for (const [index, end] of points.slice(1).entries()) {
    const start = points[index];
    assert.ok(Math.max(start.x, end.x) <= box.x || Math.min(start.x, end.x) >= box.x + box.width
      || Math.max(start.y, end.y) <= box.y || Math.min(start.y, end.y) >= box.y + box.height);
  }
}

test('a long branch clears the nearer destination without adding a spacer', async () => {
  const source = 'flowchart LR\nA --> near\nA ---> far';
  const { scene } = await layout(source);
  assert.deepEqual(scene.nodes.map(node => node.id), ['A', 'near', 'far']);
  const [a, near, far] = scene.nodes;
  assert.ok(a.x < near.x && near.x < far.x);
  assertAvoids(scene.edges[1], near);
  assertSceneBounds(scene);
});

test('routes a shortcut around the node between its endpoints', async () => {
  const response = await layout('flowchart LR\nA --> C\nA --> B --> C');
  assert.equal(response.status, 'ok');
  const { scene } = response;
  const [a, c, b] = scene.nodes;
  assert.ok(a.x < b.x && b.x < c.x);
  assertAvoids(scene.edges[0], b);
  assertSceneBounds(scene);
});

test('lays out an isolated node without inventing edges', async () => {
  const response = await layout('flowchart LR\nA');
  assert.equal(response.status, 'ok');
  assert.deepEqual(response.scene.nodes.map(({ id }) => id), ['A']);
  assert.deepEqual(response.scene.edges, []);
  assertSceneBounds(response.scene);
});
