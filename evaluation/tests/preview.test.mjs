import test from 'node:test';
import assert from 'node:assert/strict';
import { readCases, readBacklog } from '../lib/contract.mjs';
import { traceAnswer } from '../lib/trace.mjs';
import { runPreview } from '../lib/preview.mjs';
import { plannedEvidence } from '../../factory/explorer-evidence.mjs';

test('preview reports an unimplemented static prerequisite before comparing drawings', async () => {
  const cases = await readCases(new Set(['FC055']), 1729);
  const fixture = cases.find(f => f.id === 'focus-cafe');
  const model = fixture.checks.find(c => c.operation === 'render').expected.model;
  const responses = {
    parse: { status: 'ok', model },
    layout: { status: 'ok', scene: {} },
    render: { status: 'ok', scene: {}, svg: '' },
  };
  async function check(request, outcome, reason) {
    const { checks: [row] } = await runPreview(fixture, { request });
    assert.equal(row.outcome, outcome);
    assert.deepEqual(row.failures, [reason]);
  }
  const missing = { status: 'unimplemented' };
  await check(async () => missing, 'fail', 'unimplemented');
  for (const phase of Object.keys(responses)) {
    await check(async op => op === phase ? missing : responses[op], 'fail', 'unimplemented');
  }
  await check(async op => op === 'parse' ? { status: 'ok', model: {} } : responses[op],
    'fail', 'source graph differs');
  await check(async () => { throw new Error('transport failed'); }, 'unavailable', 'transport failed');
});

test('FC056 pairs both full FC055 examples with one measured pin sample', async () => {
  const { accepted } = await readBacklog();
  const cases = await readCases(new Set([...accepted, 'FC056']), 1729);
  const rows = await plannedEvidence('FC056', accepted);
  assert.equal(rows.length, 4);
  for (const suffix of ['cafe', 'services']) {
    const pin = cases.find(f => f.id === 'pin-' + suffix);
    const focus = cases.find(f => f.id === 'focus-' + suffix);
    assert.equal(pin.source, focus.source);
    assert.deepEqual(pin.checks[0].expected, focus.checks[0].expected);
    assert.deepEqual(pin.checks[1].expected, {...focus.checks[1].expected, sample:'pin', elapsedMs:800});
    assert.deepEqual(rows.filter(r => r.caseId === pin.id && r.rendered).map(r => r.phase), ['render','preview']);
  }
});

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

test('FC057 uses the two original graphs and checks independent directed walks for every anchor', async () => {
  const { accepted } = await readBacklog();
  const cases = await readCases(new Set([...accepted, 'FC057']), 1729);
  const rows = await plannedEvidence('FC057', accepted);
  assert.equal(rows.length, 9);
  for (const suffix of ['cafe', 'services', 'cycle']) {
    const fixture = cases.find(f => f.id === 'trace-' + suffix);
    const { model } = fixture.checks.find(c => c.operation === 'render').expected;
    const key = fixture.checks.find(c => c.operation === 'preview').expected;
    assert.deepEqual(rows.filter(r => r.caseId === fixture.id && r.rendered).map(r => r.phase), ['render','preview']);
    if (suffix !== 'cycle') assert.equal(fixture.source, cases.find(f => f.id === 'pin-' + suffix).source);
    // Check authored node sets by transitive closure, and the edge index rule
    // by recording every original arrow encountered in each directed walk.
    for (const [anchor, sets] of Object.entries(key.anchors)) {
      const both = new Set();
      for (const direction of ['upstream', 'downstream']) {
        const [from, to] = direction === 'upstream' ? ['target','source'] : ['source','target'];
        const reached = new Set([anchor]), edges = new Set();
        for (const id of reached) {
          model.edges.forEach((edge, index) => {
            if (edge[from] !== id) return;
            reached.add(edge[to]);
            edges.add(index);
            both.add(index);
          });
        }
        reached.delete(anchor);
        assert.deepEqual(sets[direction], model.nodes.map(n => n.id).filter(id => reached.has(id)));
        assert.deepEqual(traceAnswer(model, anchor, direction, sets).trace.edges, [...edges].sort((a,b) => a-b));
      }
      const result = traceAnswer(model, anchor, 'both', sets);
      assert.deepEqual(result.trace.edges, [...both].sort((a,b) => a-b));
      if (anchor === 'desk') {
        assert.deepEqual([sets.upstream.length, sets.downstream.length, result.trace.nodes.length], [3,12,15]);
        assert.equal(result.trace.nodes.includes('account'), false);
      }
      if (anchor === 'a') {
        assert.deepEqual(result.trace.nodes, ['s','b','t']);
        assert.deepEqual(result.roles, ['in','out','in','out','out',null]);
      }
    }
  }
});
