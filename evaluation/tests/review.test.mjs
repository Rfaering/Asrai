import test from 'node:test';
import assert from 'node:assert/strict';
import { sections, validateReview, classifyChanges } from '../../factory/review.mjs';
import { capabilityIssue } from '../../factory/github.mjs';
import { acceptedPath, readBacklog } from '../../factory/backlog.mjs';
import { explorerEvidence } from '../../factory/explorer-evidence.mjs';
import { json } from '../lib/io.mjs';

const policy = await json('specs/policy.json');
const caps = await readBacklog();
const backlog = caps.map((cap) => ({ ...cap, status: cap.id === 'FC001' ? 'pending' : 'deferred' }));
const example = '```json\n{"accepted": true}\n```';
const image = '![Example](https://raw.githubusercontent.com/Rfaering/Asrai/' + 'a'.repeat(40) + '/docs/reviews/FC001/header-tb-validate.png)';
function body(kind = 'implementation', cap = 'FC001') {
  const prose = [...sections, 'Related tests', 'Review'].map((section) =>
    '## ' + section + '\n\nConcrete behavior and evidence for the owner.\n' + (section === 'Worked example' ? example + '\n' : ''),
  ).join('\n');
  return ['Change type: ' + kind, 'Capability: ' + cap, 'Issue: #2', 'Closes #2', '', prose, image].join('\n');
}

test('feature review requires the selected capability, acceptance entry, and inline explorer evidence', () => {
  const files = ['src/index.mjs', acceptedPath];
  assert.deepEqual(validateReview(body(), files, policy, backlog).failures, []);
  for (const content of [
    body().replace('## Interfaces and responsibilities', '## Files'),
    body().replace('Closes #2', 'Refs #2'),
    body().replace('![Example]', '[Example]'),
    body().replace('## Review', '## Notes'),
    body().replace('## Related tests', '## Cases'),
    body().replace(example, 'plain prose'),
    body().replace('#2', '#0'),
    body('implementation', 'FC002'),
  ]) assert.ok(validateReview(content, files, policy, backlog).failures.length);
  assert.ok(validateReview(body(), ['src/index.mjs'], policy, backlog).failures.length);
  assert.throws(() => classifyChanges(['src/index.mjs', 'specs/policy.json'], policy.protectedPaths), /separate PRs/);
  assert.throws(() => classifyChanges([acceptedPath], policy.protectedPaths), /must ship/);
  assert.equal(classifyChanges(['docs/reviews/FC001/header-tb-validate.png'], policy.protectedPaths), 'documentation');
  assert.deepEqual(validateReview(body('factory', 'none'), ['.github/ISSUE_TEMPLATE/feature.yml'], policy, backlog).failures, []);
});

test('issue exports preserve criteria, dependencies, provenance and deferred scope', async () => {
  const fixtures = await json('fixtures/flowchart/cases.json');
  const [first, dependent] = caps;
  const draft = capabilityIssue({ ...first, status: 'pending' }, fixtures);
  const links = { FC001: 2 };
  const dependentDraft = capabilityIssue({ ...dependent, status: 'pending' }, fixtures, links);
  const deferred = capabilityIssue(caps.find(({ id }) => id === 'FC014'), fixtures);
  assert.ok(draft.labels.includes('stage:ready'));
  assert.match(draft.body, /header-tb:validate/);
  assert.match(draft.body, /test explorer/);
  assert.match(draft.body, /Closes #N/);
  assert.match(dependentDraft.body, /FC001: #2/);
  assert.ok(dependentDraft.labels.includes('stage:blocked'));
  assert.ok(capabilityIssue(first, fixtures).labels.includes('stage:accepted'));
  assert.ok(deferred.labels.includes('stage:deferred'));
  assert.match(deferred.body, /before implementation/);
});

test('explorer evidence groups checks by displayed case and phase and requires a passing report', () => {
  const line = (operation, capability = 'FC012') => ({ caseId: 'edge-label', operation, capability, outcome: 'pass' });
  const report = { requestedCapability: 'FC012', summary: { failed: 0 }, results: [line('parse', 'FC005'), line('render'), line('determinism')] };
  assert.deepEqual(explorerEvidence(report), [{
    caseId: 'edge-label', phase: 'render', label: 'SVG', path: 'docs/reviews/FC012/edge-label-render.png', operations: ['render', 'determinism'],
  }]);
  assert.throws(() => explorerEvidence({ ...report, summary: { failed: 1 } }), /passing report/);
});
