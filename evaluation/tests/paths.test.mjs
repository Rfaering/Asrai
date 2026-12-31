import test from 'node:test';
import assert from 'node:assert/strict';
import { readCases, readBacklog } from '../lib/contract.mjs';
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
