import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const render = (source, colorScheme) => execute({ protocolVersion: 1, operation: 'render', source, colorScheme });

test('a simple fork keeps its straight first branch available for marker travel', async () => {
  const graph = 'flowchart LR\nA --> B\nA --> C\nA --> D';
  const source = `animated-${graph}\nanimation {\n  move A -> B from 0ms to 1000ms\n}`;
  const baseline = await render(graph);
  const frame = await execute({ protocolVersion: 1, operation: 'renderFrame', source, timestampMs: 500 });
  assert.deepEqual(frame.scene, baseline.scene);
  const [start, end] = frame.scene.edges[0].points;
  assert.equal(start.y, end.y);
  assert.ok(frame.svg.includes(`cx="${(start.x + end.x) / 2}" cy="${start.y}"`));
});

test('a busy junction separates all tips and keeps the middle lane straight', async () => {
  for (const direction of ['LR', 'RL', 'TB', 'BT']) {
    const source = `flowchart ${direction}
      A --> J --> B
      C --> J --> D
      E --> J --> F
      J --> G`;
    const { scene, svg } = await render(source, 'light');
    const across = ['LR', 'RL'].includes(direction) ? 'y' : 'x';
    const arrivals = scene.edges.filter(e => e.target === 'J').map(e => e.points.at(-1)[across]);
    const departures = scene.edges.filter(e => e.source === 'J').map(e => e.points[0][across]);
    assert.equal(arrivals[1], departures[1]);
    for (const ports of [arrivals, departures]) {
      for (let i = 1; i < ports.length; i++) assert.ok(ports[i] - ports[i - 1] >= 10);
    }
    for (const { source, target, points } of scene.edges) {
      if (source === 'C' || target === 'D') {
        assert.equal(points.length, 2);
        assert.equal(points[0][across], points[1][across]);
      } else {
        assert.ok(points.length > 2);
        assert.equal(points[0][across], points[1][across]);
        assert.equal(points.at(-1)[across], points.at(-2)[across]);
        // A curved departure must include both diagonal and axial travel.
        assert.ok(points.some((p, i) => i && p.x !== points[i - 1].x && p.y !== points[i - 1].y));
      }
      const path = points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
      assert.ok(svg.includes(`data-edge-source="${source}" data-edge-target="${target}" d="${path}"`));
    }
  }
});

test('parallel links reserve the same lanes at both ends between opposing branches', async () => {
  for (const pair of ['B --> D --> B', 'B --> D\nB --> D']) {
    const { scene } = await render(`flowchart LR\nA --> E\n${pair}\nB --> E\nC --> D`);
    const [, first, second, above, below] = scene.edges;
    for (const { points } of [first, second]) {
      assert.equal(points.length, 2);
      assert.equal(points[0].y, points[1].y);
    }
    // At B a branch leaves above the pair. At D another arrives below it.
    const lanes = [above.points[0].y, first.points[0].y, second.points[0].y, below.points.at(-1).y];
    for (let i = 1; i < lanes.length; i++) assert.ok(lanes[i] - lanes[i - 1] >= 10);
  }
});

test('an opposed pair and a third arrow stay on three straight lanes between curved ends', async () => {
  const { scene } = await render('flowchart BT\nA([Start]) --> B((End)) --> A\nA --> B');
  const [a, b] = scene.nodes;
  const middle = a.x + a.width / 2;
  const lanes = scene.edges.map(({ points }) => {
    assert.equal(points.length, 2);
    assert.equal(points[0].x, points[1].x);
    const circle = points.find(p => p.y < a.y);
    const radius = b.width / 2;
    assert.ok(Math.abs(Math.hypot(circle.x - b.x - radius, circle.y - b.y - radius) - radius) < 1e-8);
    return points[0].x;
  });
  assert.ok(lanes[0] <= middle - 10 && lanes[1] === middle && lanes[2] >= middle + 10);
});

test('the themed start dot leaves open ends bare and explicit reverse arrows intact', async () => {
  const source = 'flowchart RL\nA --> B --- C <--> D';
  const plain = await render(source);
  assert.doesNotMatch(plain.svg, /asrai-port/);
  for (const scheme of ['light', 'dark']) {
    const { svg, scene } = await render(source, scheme);
    assert.deepEqual(scene, plain.scene);
    const [one, open, both] = svg.match(/<path data-edge-source=[^>]+>/g);
    assert.match(one, /marker-start="url\(#asrai-port\)"/);
    assert.match(svg, /<marker id="asrai-port"[^>]+orient="auto-start-reverse"><circle /);
    assert.doesNotMatch(open, /marker-/);
    assert.match(both, /marker-start="url\(#asrai-both-arrow\)" marker-end="url\(#asrai-both-arrow\)"/);
  }
});
