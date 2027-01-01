import test from 'node:test';
import assert from 'node:assert/strict';
import { readCases, readBacklog } from '../lib/contract.mjs';
import { projection, stableBoxes } from '../lib/fold.mjs';
import { pathPaint } from '../lib/paths.mjs';
import { plannedEvidence } from '../../factory/explorer-evidence.mjs';

// Enumerate the tiny authored examples independently, breadth first in edge
// order. Do not stop at the display limit: prove the count on both sides.
function paths({ edges }, anchor, endpoint) {
  const pending = [{ nodes: [anchor], route: [] }];
  const answers = [];
  for (const { nodes, route } of pending) {
    for (const [id, edge] of edges.entries()) {
      if (edge.source !== nodes.at(-1) || nodes.includes(edge.target)) continue;
      if (edge.target === endpoint) answers.push([...route, id]);
      else pending.push({ nodes: [...nodes, edge.target], route: [...route, id] });
    }
  }
  return answers;
}

test('FC058 checks every edge sequence against the original graph, including both sides of the limit', async () => {
  const { accepted } = await readBacklog();
  const cases = await readCases(new Set([...accepted, 'FC058']), 1729);
  const rows = await plannedEvidence('FC058', accepted);
  assert.equal(rows.length, 11);
  const counts = {};
  for (const suffix of ['cafe', 'services', 'cycle', 'limit']) {
    const fixture = cases.find(f => f.id === 'paths-' + suffix);
    const { model } = fixture.checks.find(c => c.operation === 'render').expected;
    const { queries } = fixture.checks.find(c => c.operation === 'preview').expected;
    assert.deepEqual(rows.filter(r => r.caseId === fixture.id && r.rendered).map(r => r.phase), ['render','preview']);
    if (suffix !== 'limit') assert.equal(fixture.source, cases.find(f => f.id === 'trace-' + suffix).source);
    for (const q of queries) {
      const expected = paths(model, q.anchor, q.endpoint);
      counts[q.anchor + '-' + q.endpoint] = expected.length;
      assert.deepEqual(q.routes, expected.length > 16 ? null : expected);
      const paint = selected => pathPaint(model, { ...q, selected }).roles.flatMap((r, i) => r ? [i] : []);
      assert.deepEqual(paint(null), [...new Set(q.routes?.flat())].sort((a,b) => a-b));
      for (const [i, route] of (q.routes ?? []).entries()) {
        assert.deepEqual(paint(i + 1), [...route].sort((a,b) => a-b));
      }
    }
  }
  assert.deepEqual(counts, {
    'desk-pickup': 2, 'desk-pack': 2, 'phone-backup': 4, 'web-users': 0, 'web-backup': 2,
    'a-t': 2, 's-t': 3, 'a-s': 0, 'a-f': 32, 'a-e': 16,
  });
});

test('folded drawings can lose or invent routes, so only original arrows supply answers', async () => {
  const { accepted } = await readBacklog();
  const cases = await readCases(new Set([...accepted, 'FC059']), 1729);
  const rows = await plannedEvidence('FC059', accepted);
  for (const name of ['cafe', 'services']) {
    const f = cases.find(f => f.id === 'fold-' + name);
    const base = cases.find(f => f.id === 'routes-' + name);
    assert.ok(f.source.startsWith(base.source + '\nsubgraph '));
    assert.deepEqual(f.graph.nodes, base.graph.nodes);
    assert.deepEqual(f.graph.edges, base.graph.edges);
    assert.equal(f.graph.subgraphs.length, 5);
    assert.deepEqual(rows.filter(r => r.caseId === f.id).map(r => r.phase),
      ['validate', 'parse', 'layout', 'render', 'preview']);
    const { queries, group, alsoFold } = f.checks.find(c => c.operation === 'preview').expected;
    for (const q of queries) assert.deepEqual(paths(f.graph, q.anchor, q.endpoint), q.routes);
    const { drawing, edgeIndices, visible } = projection(f.graph, [group]);
    if (name === 'cafe') {
      assert.deepEqual(paths(drawing, 'desk', 'pickup').map(route => route.map(i => edgeIndices[i])),
        [[5, 7], [9, 7]]);
      assert.equal(visible('food'), visible('pack'));
      assert.deepEqual(queries.slice(1).map(q => q.routes), [[[10]], []]);
      assert.ok(!drawing.edges.some(e => e.source === e.target));
    } else {
      assert.deepEqual(paths(drawing, 'web', 'users'), [[2, 11]]);
      assert.deepEqual(queries[0].routes, []);
      const both = projection(f.graph, [group, alsoFold]);
      assert.deepEqual(queries[1].routes[3].filter(i => both.edgeIndices.includes(i)), [6, 7, 12, 15, 9]);
    }
  }
});

test('a fold cannot relocate outside boxes, resize the canvas or escape its original frame', () => {
  const a = { id: 'a', x: 0, y: 0, width: 96, height: 62 };
  const b = { ...a, id: 'b', x: 200 };
  const frame = { ...a, id: 'G', width: 160, height: 130 };
  const rest = { width: 300, height: 130, nodes: [a,b], subgraphs: [frame] };
  const proxy = { ...a, id: 'G' };
  const scene = { ...rest, nodes: [proxy,b], subgraphs: [] };
  assert.ok(stableBoxes(scene, rest, ['G']));
  for (const change of [{ width: 301 }, { nodes: [proxy, { ...b, x: 199 }] },
    { nodes: [{ ...proxy, x: 90 }, b] }, { nodes: [{ ...proxy, height: 130 }, b] }]) {
    assert.equal(stableBoxes({ ...scene, ...change }, rest, ['G']), false);
  }
});
