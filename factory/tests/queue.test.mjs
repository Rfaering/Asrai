import test from 'node:test';
import assert from 'node:assert/strict';
import { renderQueue } from '../queue.mjs';
import { capabilityStage, nextCapability, priorityOrder } from '../backlog.mjs';
import { selectedIds } from '../../evaluation/run.mjs';
import { readBacklog } from '../../evaluation/lib/contract.mjs';
import { json } from '../../evaluation/lib/io.mjs';

const links = { repository: 'owner/repo', issues: { FC001: 2, FC002: 3, FC003: 4, XY001: 5 } };
const capabilities = [
  { id: 'XY001', priority: 10, description: 'Bars', dependencies: [] },
  { id: 'FC003', priority: 3, description: 'Join', dependencies: ['FC001', 'FC002'] },
  { id: 'FC002', priority: 2, description: 'A [label]\n## Header', dependencies: [] },
  { id: 'FC001', priority: 1, description: 'Start', dependencies: [] },
].map(item => ({ ...item, specification: 'specified', acceptanceCriteria: ['example:parse'] }));

test('a specification flag alone cannot schedule an entry without checks', () => {
  for (const acceptanceCriteria of [undefined, null, [], 'invalid']) {
    const item = { ...capabilities[0], acceptanceCriteria };
    assert.equal(capabilityStage(item, new Set()), 'deferred');
  }
  assert.equal(nextCapability({ capabilities: [{ ...capabilities[0], dependencies: undefined }], accepted: new Set() }), undefined);
});

test('each snapshot follows selection, showing only unmet prerequisites with issue links', () => {
  const backlog = { capabilities, accepted: new Set(['FC001']) };
  const snapshot = renderQueue(backlog, links, 'a'.repeat(40));
  assert.ok(snapshot.includes('https://github.com/owner/repo/commit/' + 'a'.repeat(40)));
  assert.match(snapshot, /\*\*Next\*\* · \[FC002 #3\]/);
  assert.match(snapshot, /Ready in priority order \(2\)\n\n- \[FC002 .*\n- \[XY001 /);
  assert.ok(snapshot.includes('A \\[label\\] ## Header'));
  assert.ok(snapshot.includes('[FC003 #4](https://github.com/owner/repo/issues/4) · Join — needs [FC002 #3](https://github.com/owner/repo/issues/3)'));
  assert.doesNotMatch(snapshot, /FC001/);
  backlog.accepted.add('FC002');
  const updated = renderQueue(backlog, links);
  assert.match(updated, /\*\*Next\*\* · \[FC003 #4\]/);
  assert.doesNotMatch(updated, /FC002|needs /);
  assert.equal(capabilities[0].id, 'XY001');
});

test('no selection distinguishes deferred and waiting items from a completed queue', () => {
  const held = capabilities.map(item => item.id === 'FC002' ? { ...item, specification: 'deferred' } : item);
  const backlog = { capabilities: held, accepted: new Set(['FC001', 'XY001']) };
  const snapshot = renderQueue(backlog, links);
  assert.match(snapshot, /No ready capability/);
  assert.match(snapshot, /Waiting on dependencies \(1\)\n\n- \[FC003 .*needs \[FC002 /);
  assert.match(snapshot, /Needs specification \(1\)\n\n- \[FC002 /);
  const complete = renderQueue({ capabilities, accepted: new Set(Object.keys(links.issues)) }, links);
  assert.match(complete, /No ready capability/);
  assert.doesNotMatch(complete, /\/issues\//);
});

test('missing issue links fail publication, including links on dependency rows', () => {
  const incomplete = { repository: links.repository, issues: { FC003: 4 } };
  assert.throws(() => renderQueue({ capabilities, accepted: new Set() }, incomplete), /Missing issue for FC001/);
  assert.throws(() => renderQueue({ capabilities: [capabilities[1]], accepted: new Set() }, incomplete), /Missing issue for FC001/);
});

test('the repository queue uses the selector and map without changing the backlog', async () => {
  const backlog = await readBacklog();
  const map = await json('factory/github-issues.json');
  const before = structuredClone(backlog);
  const next = nextCapability(backlog);
  const text = renderQueue(backlog, map);
  assert.ok(text.includes(next ? `**Next** · [${next.id} #${map.issues[next.id]}]` : 'No ready capability.'));
  assert.equal(renderQueue(backlog, map), text);
  assert.deepEqual(backlog, before);
});

test('the visual reviews precede color and deferred work cannot fill an empty queue', async () => {
  const backlog = await readBacklog();
  const map = await json('factory/github-issues.json');
  const { accepted, capabilities } = backlog;
  const item = id => capabilities.find(c => c.id === id);
  const next = () => nextCapability(backlog)?.id;
  assert.ok(accepted.has('FC051') && accepted.has('FC039'));
  for (const id of ['FC059', 'FC044', 'FC042']) accepted.delete(id);
  accepted.delete('FC058');
  accepted.delete('FC057');
  accepted.delete('FC056');
  accepted.delete('FC055');
  accepted.delete('FC054');
  accepted.delete('FC045');
  accepted.delete('FC053');
  accepted.delete('FC052');
  assert.equal(next(), 'FC052');
  const snapshot = renderQueue(backlog, map);
  assert.match(snapshot, /Ready in priority order \(1\)\n\n- \[FC052 #197\]/);
  assert.match(snapshot, /Waiting on dependencies \(10\)\n\n- \[FC053 #198\].*needs \[FC052 #197\]/);
  assert.match(snapshot, /\[FC045 #134\].*needs \[FC053 #198\]/);
  assert.deepEqual(priorityOrder(capabilities).filter(c => c.queue === 'deferred').map(c => map.issues[c.id]),
    [138, 130, 136, 135, 132, 129, 137, 141]);
  // Scheduling must not make an existing evaluation depend on an unwritten contract.
  assert.deepEqual(selectedIds(backlog, 'FC045'), new Set([...accepted, 'FC045']));
  assert.match(snapshot, /FC054 #199.*needs .*FC053 #198.*FC045 #134/);
  assert.match(snapshot, /FC055 #200.*needs .*FC054 #199/);
  assert.match(snapshot, /FC056 #201.*needs .*FC055 #200/);
  assert.deepEqual(item('FC056').dependencies, ['FC055']);
  assert.match(snapshot, /FC057 #202.*needs .*FC056 #201/);
  assert.deepEqual(item('FC057').dependencies, ['FC056']);
  assert.match(snapshot, /FC058 #203.*needs .*FC057 #202/);
  assert.deepEqual(item('FC058').dependencies, ['FC057']);
  // Each step needs its own checks before it can release downstream work.
  const nodes = item('FC052'), connectors = item('FC053');
  assert.deepEqual([nodes.priority, connectors.priority, item('FC045').priority, item('FC054').priority, item('FC055').priority, item('FC056').priority, item('FC057').priority, item('FC058').priority], [41, 42, 43, 44, 45, 46, 47, 48]);
  for (const id of ['FC052', 'FC053', 'FC045', 'FC054', 'FC055', 'FC056', 'FC057', 'FC058']) {
    const checks = item(id).acceptanceCriteria;
    item(id).acceptanceCriteria = [];
    assert.equal(next(), undefined);
    item(id).acceptanceCriteria = checks;
    assert.equal(next(), id);
    accepted.add(id);
  }
  // Existing group checks remain independently runnable. Delivery follows #195.
  assert.deepEqual(item('FC059').dependencies, ['FC042', 'FC044', 'FC058']);
  assert.deepEqual([...selectedIds(backlog, 'FC044')].filter(id => !accepted.has(id)), ['FC044']);
  assert.match(renderQueue(backlog, map), /FC059 #204.*needs .*FC042 #131.*FC044 #133/);
  for (const id of ['FC042', 'FC044', 'FC059']) {
    assert.equal(next(), id);
    accepted.add(id);
  }
  assert.equal(next(), undefined);
  assert.equal(capabilityStage(item('FC047'), accepted), 'deferred');
});

test('accepting named edges cannot revive the superseded dash proposal', async () => {
  const backlog = await readBacklog();
  const map = await json('factory/github-issues.json');
  const dash = backlog.capabilities.find(c => c.id === 'FC050');
  backlog.accepted.add('FC052');
  backlog.accepted.add('FC053');
  backlog.accepted.add('FC045');
  backlog.accepted.add('FC054');
  backlog.accepted.add('FC055');
  backlog.accepted.add('FC056');
  backlog.accepted.add('FC057');
  backlog.accepted.add('FC058');
  for (const id of ['FC042', 'FC044', 'FC059']) backlog.accepted.add(id);
  const ids = selectedIds(backlog, 'FC050');
  assert.ok(ids.has('FC049') && ids.has('FC016'));
  assert.ok(dash.acceptanceCriteria.includes('edge-motion-samples:renderFrame'));
  assert.equal(backlog.accepted.has(dash.id), false);
  const named = backlog.capabilities.find(c => c.id === 'FC049');
  delete named.queue;
  assert.equal(nextCapability(backlog).id, named.id);
  backlog.accepted.add(named.id);
  assert.ok(dash.dependencies.every(id => backlog.accepted.has(id)));
  assert.equal(capabilityStage(dash, backlog.accepted), 'superseded');
  assert.equal(nextCapability(backlog), undefined);
  assert.match(renderQueue(backlog, map), /Superseded \(1\)\n\n- \[FC050 #139\]/);
});
