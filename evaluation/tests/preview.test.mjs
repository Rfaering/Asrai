import test from 'node:test';
import assert from 'node:assert/strict';
import { readCases, readBacklog } from '../lib/contract.mjs';
import { plannedEvidence } from '../../factory/explorer-evidence.mjs';

test('FC055 uses the full accepted sources, first-hop answer keys and paired explorer evidence', async () => {
  const { accepted } = await readBacklog();
  const cases = await readCases(new Set([...accepted, 'FC055']), 1729);
  const rows = await plannedEvidence('FC055', accepted);
  assert.equal(rows.length, 8);
  for (const id of ['focus-cafe','focus-services','focus-authored','focus-repeat']) {
    const fixture = cases.find(f => f.id === id);
    const [{expected:{model}}, {expected: key}] = fixture.checks;
    const base = cases.find(f => f.id === key.control);
    assert.equal(fixture.source, base.source);
    assert.deepEqual(model, base.graph);
    assert.deepEqual(key.incoming, model.edges.filter(e => e.target === key.target).map(e => e.source));
    assert.deepEqual(key.outgoing, model.edges.filter(e => e.source === key.target).map(e => e.target));
    assert.ok(model.nodes.some(n => n.id === key.transfer && n.id !== key.target));
    assert.deepEqual(rows.filter(r => r.caseId === id && r.rendered).map(r => r.phase), ['render','preview']);
  }
});
