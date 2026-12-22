import test from 'node:test';
import assert from 'node:assert/strict';
import { renderQueue } from '../queue.mjs';
import { nextCapability } from '../backlog.mjs';
import { readBacklog } from '../../evaluation/lib/contract.mjs';
import { json } from '../../evaluation/lib/io.mjs';

const links = { repository: 'owner/repo', issues: { FC001: 2, FC002: 3, FC003: 4, XY001: 5 } };
const capabilities = [
  { id: 'XY001', priority: 10, description: 'Bars', dependencies: [] },
  { id: 'FC003', priority: 3, description: 'Join', dependencies: ['FC001', 'FC002'] },
  { id: 'FC002', priority: 2, description: 'A [label]\n## Header', dependencies: [] },
  { id: 'FC001', priority: 1, description: 'Start', dependencies: [] },
].map(item => ({ ...item, specification: 'specified' }));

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
  assert.match(snapshot, /Deferred \(1\)\n\n- \[FC002 /);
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
