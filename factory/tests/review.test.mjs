import test from 'node:test';
import assert from 'node:assert/strict';
import { sections, featureSections, validateReview, classifyChanges } from '../review.mjs';
import { capabilityIssue } from '../github.mjs';
import { acceptedPath, readBacklog } from '../../evaluation/lib/contract.mjs';
import { explorerEvidence } from '../explorer-evidence.mjs';
import { json } from '../../evaluation/lib/io.mjs';

const policy = await json('specs/policy.json');
const { issues } = await json('factory/github-issues.json');
const { capabilities: caps } = await readBacklog();
const backlog = { capabilities: caps, accepted: new Set() };
const example = '```json\n{"accepted": true}\n```';
const image = '![Example](https://raw.githubusercontent.com/Rfaering/Asrai/' + 'a'.repeat(40) + '/docs/reviews/FC001/header-tb-validate.png)';
const video = 'https://github.com/user-attachments/assets/8b62001f-76b0-46d6-b83b-1694ce9ae64f';
const caption = 'Play the delivery to see the parcel and arrow turn green together.';
const demo = '\n## Demo\n\n' + caption + '\n\n' + video + '\n';
function body(kind = 'implementation', cap = 'FC001') {
  const prose = [...sections, ...(kind === 'implementation' ? featureSections : [])].map((section) =>
    '## ' + section + '\n\nConcrete behavior and evidence for the owner.\n' + (section === 'Worked example' ? example + '\n' : ''),
  ).join('\n');
  const impact = kind === 'implementation'
    ? '## Website impact\n\nDecision: Internal only\nReason: This validation case has no visible diagram change.\n' : '';
  const risk = '## Risk\nRating: High\nReason: Shared contract\nBehavior: Review process\nFailure: Blocks trusted checks\nVerification: Independent review\n';
  return ['Change type: ' + kind, 'Capability: ' + cap, 'Issue: #2', 'Closes #2', '', risk, impact, prose, image].join('\n');
}

test('feature review requires the selected capability, acceptance entry, and review sections', () => {
  const files = ['src/index.mjs', acceptedPath];
  assert.deepEqual(validateReview(body(), files, policy, backlog, issues).failures, []);
  for (const content of [
    body().replace('## Architecture impact', '## Files'),
    body().replace('## Risk', '## Notes'),
    body().replace('Rating: High', 'Rating: Minor'),
    body().replace('## Website impact', '## Notes'),
    body().replace('Decision: Internal only', 'Decision: Extend a guide'),
    body().replace('## How to verify', '## Notes'),
    body().replace('Closes #2', 'Refs #2'),
    body().replace('## Review', '## Notes'),
    body().replace('## Related tests', '## Cases'),
    body().replace(example, 'plain prose'),
    body().replace('#2', '#0'),
    body().replaceAll('#2', '#63'),
    body('implementation', 'FC002'),
  ]) assert.ok(validateReview(content, files, policy, backlog, issues).failures.length);
  assert.ok(validateReview(body(), ['src/index.mjs'], policy, backlog, issues).failures.length);
  assert.throws(() => classifyChanges(['src/index.mjs', 'specs/policy.json'], policy.protectedPaths), /separate PRs/);
  assert.throws(() => classifyChanges(['src/index.mjs', 'website/engine.json'], policy.protectedPaths), /separate PRs/);
  const skill = '.agents/skills/asrai-spec/SKILL.md';
  assert.equal(classifyChanges([skill], policy.protectedPaths), 'factory');
  assert.throws(() => classifyChanges(['src/index.mjs', skill], policy.protectedPaths), /separate PRs/);
  assert.throws(() => classifyChanges([acceptedPath], policy.protectedPaths), /must ship/);
  assert.equal(classifyChanges(['docs/reviews/FC001/header-tb-validate.png'], policy.protectedPaths), 'documentation');
  assert.deepEqual(validateReview(body('factory', 'none'), ['.github/ISSUE_TEMPLATE/feature.yml'], policy, backlog, issues).failures, []);
});

test('short reviews cover support work without granting engine acceptance', () => {
  for (const [kind, path] of [['website', 'website/README.md'], ['factory', 'docs/reviews/interactive/review.mjs'], ['documentation', 'README.md']]) {
    const review = body(kind, 'none');
    assert.equal(review.match(/^## /gm).length, 4);
    assert.match(validateReview(review.replace('Rating: High', 'Rating: TBD'), [path], policy, backlog, issues).failures.join(), /Risk/);
    assert.deepEqual(validateReview(review, [path], policy, backlog, issues).failures, []);
    assert.ok(validateReview(review, ['src/index.mjs', acceptedPath], policy, backlog, issues).failures.length);
    assert.ok(validateReview(body(kind, 'FC001'), [path], policy, backlog, issues).failures.length);
  }
  assert.equal(classifyChanges(['website/build.mjs', '.github/workflows/website.yml'], policy.protectedPaths), 'factory');
});

test('site changes require the PR #105 demo format even alongside protected changes', () => {
  const check = (files, evidence, kind = 'website') =>
    validateReview(body(kind, 'none') + evidence, files, policy, backlog, issues).failures;
  for (const path of ['website/site/playback.mjs', 'website/site/style.css', 'website/engine.json',
    'website/build.mjs', 'website/package.json', 'website/package-lock.json']) {
    assert.match(check([path], '').join(), /Demo/);
    assert.deepEqual(check([path], demo.replaceAll('\n', '\r\n')), []);
  }
  const mixed = ['website/site/guides.mjs', 'factory/check.mjs'];
  assert.match(check(mixed, '', 'factory').join(), /Demo/);
  assert.deepEqual(check(mixed, demo, 'factory'), []);
  assert.deepEqual(check(['website/test/homepage.test.mjs', 'website/evidence/guide.png', 'website/README.md'], ''), []);
});

test('only visible demo text and a standalone GitHub attachment in that section count', () => {
  for (const invalid of [
    demo + demo, '\n<!--' + demo + '-->', '\n~~~' + demo + '~~~', demo.replace(caption, ''),
    demo.replace(video, '<!-- ' + video + ' -->'), demo.replace(video, '```\n' + video + '\n```'),
    demo.replace(video, '## More\n' + video), demo.replace(video, image), demo.replace(video, 'file:///demo.webm'),
    demo.replace('github.com', 'github.com.example.org'), demo.replace(video, video + '?token=123'),
    demo.replace(video, '[Watch](' + video + ')'), demo.replace(video, 'https://github.com/user-attachments/assets/placeholder'),
  ]) {
    const review = validateReview(body('website', 'none') + invalid, ['website/site/index.html'], policy, backlog, issues);
    assert.match(review.failures.join(), /Demo/, invalid);
  }
});

test('every PR explains architecture impact, including when no page needs changing', () => {
  for (const [kind, cap, files] of [
    ['implementation', 'FC001', ['src/index.mjs', acceptedPath]],
    ['factory', 'none', ['factory/workflow.json']],
    ['website', 'none', ['website/site/playback.mjs']],
    ['documentation', 'none', ['README.md']],
  ]) {
    const review = body(kind, cap) + (kind === 'website' ? demo : '');
    const check = replacement => validateReview(review.replace(/## Architecture impact[^#]*/, replacement), files, policy, backlog, issues).failures;
    for (const incomplete of ['', '## Architecture impact\n<!-- Fill in the affected pages here. -->\n', '## Architecture impact\nTBD\n']) {
      assert.match(check(incomplete).join('\n'), /Architecture impact/);
    }
    assert.deepEqual(check('## Architecture impact\nExisting boundaries and data flow are unchanged.\n'), []);
  }
});

test('all 26 extension drafts link to the registered specification, including cases without frames', async () => {
  const frames = await json('fixtures/animation/cases.json');
  const scope = capability => {
    const { body } = capabilityIssue(capability, [], {}, new Set(), frames);
    return /\[scope\]\(([^)]+)\)/.exec(body)?.[1];
  };
  const prefix = 'https://github.com/Rfaering/Asrai/blob/main/specs/';
  for (let n = 25; n <= 50; n++) {
    const id = 'FC0' + n;
    assert.equal(scope(caps.find(c => c.id === id)), prefix + 'flowchart-extensions.md', id);
  }
  for (const c of caps.filter(c => /^FC0(0[1-9]|1[0-5])$/.test(c.id))) {
    assert.equal(scope(c), prefix + 'flowchart-core.md', c.id);
  }
  const extension = caps.find(c => c.id === 'FC025');
  const withSource = source => ({ ...extension, referenceBehaviour: { ...extension.referenceBehaviour, source } });
  assert.equal(scope(withSource('specs/xy-bar.md')), prefix + 'xy-bar.md');
  for (const source of [undefined, '', 'docs/reference-discovery.md', 'specs/missing.md', 'specs/../README.md']) {
    assert.throws(() => scope(withSource(source)), /FC025.*registered scope/);
  }
  assert.throws(() => scope({ ...extension, referenceBehaviour: undefined }), /FC025.*registered scope/);
});

test('issue exports preserve criteria, dependencies, provenance and deferred scope', async () => {
  const fixtures = await json('fixtures/flowchart/cases.json');
  const [first, dependent] = caps;
  const draft = capabilityIssue(first, fixtures);
  const links = { FC001: 2 };
  const dependentDraft = capabilityIssue(dependent, fixtures, links);
  const deferred = capabilityIssue({
    ...first,
    id: 'FC999',
    specification: 'deferred',
    referenceBehaviour: { ...first.referenceBehaviour, fixtures: [] },
    acceptanceCriteria: [],
  }, fixtures);
  assert.deepEqual(draft.labels, ['kind:capability', 'priority:high']);
  assert.match(draft.body, /header-tb:validate/);
  assert.match(draft.body, /test explorer/);
  assert.match(draft.body, /## Website impact[\s\S]*Extend a guide[\s\S]*Internal only/);
  assert.match(draft.body, /Closes #N/);
  assert.match(dependentDraft.body, /FC001: #2/);
  assert.deepEqual(dependentDraft.labels, ['kind:capability', 'priority:normal']);
  assert.deepEqual(capabilityIssue(dependent, fixtures, links, new Set([first.id])).labels, dependentDraft.labels);
  assert.ok(capabilityIssue(first, fixtures, links, new Set([first.id])).labels.includes('stage:accepted'));
  assert.ok(deferred.labels.includes('stage:deferred'));
  assert.match(deferred.body, /before implementation/);
});

test('issue drafts distinguish a specification, a queue hold and superseded evidence', async () => {
  const fixtures = await json('fixtures/flowchart/cases.json');
  const draft = id => capabilityIssue(caps.find(c => c.id === id), fixtures, issues).body;
  assert.match(draft('FC055'), /specs\/quiet-focus\.md/);
  assert.match(draft('FC055'), /focus-cafe:preview/);
  assert.match(draft('FC056'), /specs\/pinned-flow\.md/);
  assert.match(draft('FC056'), /pin-services:preview/);
  assert.doesNotMatch(draft('FC056'), /Mermaid-compatible/);
  assert.match(draft('FC057'), /specs\/trace\.md/);
  assert.match(draft('FC057'), /trace-cycle:preview/);
  assert.doesNotMatch(draft('FC057'), /Mermaid-compatible/);
  assert.match(draft('FC058'), /specs\/paths\.md/);
  assert.match(draft('FC058'), /paths-limit:preview/);
  assert.doesNotMatch(draft('FC058'), /Mermaid-compatible/);
  assert.match(draft('FC059'), /specs\/fold\.md/);
  assert.match(draft('FC059'), /fold-services:preview/);
  assert.doesNotMatch(draft('FC059'), /Mermaid-compatible/);
  assert.doesNotMatch(draft('FC055'), /Mermaid-compatible/);
  assert.match(draft('FC054'), /specs\/node-icons\.md/);
  assert.match(draft('FC054'), /icons-cafe:render/);
  assert.doesNotMatch(draft('FC054'), /Mermaid-compatible/);
  assert.match(draft('FC053'), /routes-cafe:render/);
  assert.doesNotMatch(draft('FC053'), /Mermaid Asrai/);
  assert.match(draft('FC052'), /nodes-cafe:render/);
  assert.match(draft('FC045'), /Wait for acceptance of FC053 \(#198\)/);
  assert.match(draft('FC040'), /Deferred\. A reviewed queue change/);
  assert.match(draft('FC050'), /Superseded\./);
  assert.doesNotMatch(draft('FC050'), /Closes #N/);
});

test('explorer evidence groups checks by displayed case and phase and requires a passing report', () => {
  const line = (operation, capability = 'FC012') => ({ caseId: 'edge-label', operation, capability, outcome: 'pass' });
  const report = { requestedCapability: 'FC012', summary: { failed: 0 }, results: [line('parse', 'FC005'), line('render'), line('determinism')] };
  assert.deepEqual(explorerEvidence(report), [{
    caseId: 'edge-label', phase: 'render', path: 'docs/reviews/FC012/edge-label-render.png', operations: ['render', 'determinism'],
  }]);
  assert.throws(() => explorerEvidence({ ...report, summary: { failed: 1 } }), /passing report/);
});

test('animation evidence captures each fixed time once and requires passing regressions', () => {
  const frame = (timestampMs) => ({ caseId: 'review-activation', operation: 'renderFrame', timestampMs, outcome: 'pass' });
  const regression = { caseId: 'edge-label', capability: 'FC010', operation: 'render', outcome: 'pass' };
  const report = {
    requestedCapability: null, suite: 'animation', summary: { failed: 0 },
    results: [regression, frame(2000), frame(1999), frame(2000)],
  };
  assert.deepEqual(explorerEvidence(report), [2000, 1999].map((time) => ({
    caseId: `frame-review-activation-${time}ms`, phase: 'renderFrame',
    path: `docs/reviews/animation/frame-review-activation-${time}ms-renderFrame.png`, operations: ['renderFrame'],
  })));
  assert.throws(() => explorerEvidence({ ...report, results: [{ ...regression, outcome: 'fail' }, frame(2000)] }), /passing report/);
  for (const time of [undefined, -1, 2000.5, '2000']) {
    assert.throws(() => explorerEvidence({ ...report, results: [frame(time)] }), /Invalid explorer case or phase/);
  }
  const feature = { requestedCapability: 'FC016', summary: { failed: 0 } };
  const activation = { ...frame(2000), capability: 'FC016' };
  assert.deepEqual(explorerEvidence({
    ...feature, results: [regression, { ...frame(0), capability: 'FC017' }, activation, activation],
  }), [{
    caseId: 'frame-review-activation-2000ms', phase: 'renderFrame',
    path: 'docs/reviews/FC016/frame-review-activation-2000ms-renderFrame.png', operations: ['renderFrame'],
  }]);
});
