import test from 'node:test';
import assert from 'node:assert/strict';
import { planPublications } from '../website-closeout.mjs';

const engine = '1'.repeat(40);
const sourceTree = '2'.repeat(40);
const revision = '3'.repeat(40);
const report = 'https://example.org/review';
const runs = 'https://github.com/Rfaering/Asrai/actions/runs/';
const preview = { evidence: runs + '49900807198', revision: '4'.repeat(40), engine, passed: true };
const build = { revision, engine, passed: true, evidence: runs + '555/job/11' };
const deployment = { revision, engine, status: 'success', authorized: true, evidence: runs + '555/job/12' };
const live = { revision, engine, url: 'https://rfaering.github.io/Asrai/#guides/animation', passed: true,
  origin: 87, result: 'The parcel passed between the bends at 3.763 s.' };
const release = { pin: { commit: engine, report }, sourceTree, review: { report, sourceTree, passed: true },
  supportsExample: true, guideReady: true, preview, build, deployment, live };
const impact = '## Website impact\n\n';
const intro = 'Keep the engine issues closed.\r\n\r\n- [ ] Unrelated owner task\r\n';
const row = '- [ ] **Bent routes** · #87 → #98 → #106 · [build](' + preview.evidence + '). Keep this exercise.';
const checklist = { number: 151, state: 'OPEN', body: intro + row + '\r\n\r\nAfter deployment, try the story.' };

function snapshot(site) {
  const issues = [{ ...checklist }];
  const pulls = [];
  for (const [origin, delivery, number] of [[87, 98, 106], [88, 100, 107], [89, 102, 110]]) {
    const marker = '<!-- asrai-website-for:#' + origin + ' -->';
    const owner = impact + 'Origin: #' + origin;
    const follow = origin === 88 ? '' : '\nFollow-up: #' + delivery;
    issues.push({ number: origin, state: 'CLOSED', body: impact +
      'Decision: Extend a guide\nGuide: Animation\nTry: Follow the parcel.' + follow + '\n\n## Website delivery\nKeep the preview.' });
    issues.push({ number: delivery, state: 'CLOSED', body: origin === 88 ? marker : origin === 89 ? owner : marker + '\n' + owner });
    pulls.push({ number, state: 'MERGED', mergeCommit: { oid: '5'.repeat(40) }, body: owner,
      closingIssuesReferences: [{ number: delivery, url: 'https://github.com/Rfaering/Asrai/issues/' + delivery }],
      site: origin === 87 ? site : undefined });
  }
  return { issues, pulls };
}

function apply(input, updates) {
  for (const change of updates) {
    const issue = input.issues.find(item => item.number === change.number);
    issue.body = change.body;
    if (change.reopen) issue.state = 'OPEN';
  }
}

test('reuse #151 and merge missing rows for closed origins, including marker-only recovery', () => {
  const input = snapshot({ ...release, build: preview, deployment: undefined });
  const result = planPublications(input);
  assert.deepEqual(result.pending, [87, 88, 89]);
  assert.deepEqual(result.updates.map(item => item.number), [151]);
  const body = result.updates[0].body;
  assert.ok(body.startsWith(checklist.body));
  assert.equal(body.split('#87 → #98 → #106').length, 2);
  assert.match(body, /- \[ \] #88 → #100 → #107/);
  assert.match(body, /- \[ \] #89 → #102 → #110/);
  apply(input, result.updates);
  assert.deepEqual(planPublications(input).updates, []);
  assert.ok(input.issues.slice(1).every(issue => issue.state === 'CLOSED'));
});

test('preserve alternate task markers and indentation when checking and reopening rows', () => {
  for (const prefix of ['* ', '  + ', '   -  ', '1. ']) {
    const input = snapshot(release);
    input.issues[0].body = checklist.body.replace('- [ ] **Bent', prefix + '[ ] **Bent');
    for (let i = 0; i < 2; i++) apply(input, planPublications(input).updates);
    assert.ok(input.issues[0].body.includes(prefix + '[x] **Bent'));
    assert.equal(input.issues[0].body.split('#87 → #98 → #106').length, 2);
    assert.deepEqual(planPublications(input).updates, []);
    input.pulls[0].site = undefined;
    apply(input, planPublications(input).updates);
    assert.ok(input.issues[0].body.includes(prefix + '[ ] **Bent'));
  }
});

test('record proof on the origin before checking its row, then retry after each possible interruption', () => {
  for (const firstWrite of [87, 151]) {
    const input = snapshot(release);
    const original = input.issues[1].body;
    const initial = planPublications(input);
    assert.deepEqual(initial.pending, [87, 88, 89]);
    assert.deepEqual(initial.updates.map(change => change.number), [87, 151]);
    assert.doesNotMatch(initial.updates[1].body, /\[x\]/);
    apply(input, initial.updates.filter(change => change.number === firstWrite));
    for (let retry = 0; retry < 2; retry++) apply(input, planPublications(input).updates);
    const final = planPublications(input);
    assert.deepEqual(final.pending, [88, 89]);
    assert.deepEqual(final.updates, []);
    assert.ok(input.issues[1].body.startsWith(original));
    assert.equal(input.issues[1].state, 'CLOSED');
    assert.ok(input.issues[0].body.includes(row.replace('[ ]', '[x]')));
    for (const { body } of input.issues.slice(0, 2)) {
      for (const text of [live.result, live.url, build.evidence, deployment.evidence, revision, engine]) {
        assert.equal(body.split(text).length, 2, text);
      }
    }
  }
});

test('missing or conflicting release observations leave even a previously checked row pending', () => {
  const complete = snapshot(release);
  for (let i = 0; i < 2; i++) apply(complete, planPublications(complete).updates);
  for (const changes of [
    { deployment: undefined }, { deployment: { ...deployment, authorized: false } },
    { deployment: { ...deployment, status: 'failure' } }, { deployment: { ...deployment, engine: revision } },
    { deployment: { ...deployment, revision: sourceTree } }, { deployment: { ...deployment, evidence: runs + '556' } },
    { deployment: { ...deployment, evidence: build.evidence } }, { deployment: { ...deployment, evidence: runs + '555' } },
    { deployment: { ...deployment, evidence: runs + '556/job/12' } }, { build: { ...build, evidence: runs + '555' } },
    { live: { ...live, url: 'https://example.org/Asrai/' } }, { live: { ...live, url: 'https://rfaering.github.io/Asrai/../other/' } },
    { live: undefined }, { live: { ...live, result: '' } }, { live: { ...live, origin: 88 } },
    { live: { ...live, passed: false } }, { live: { ...live, engine: sourceTree } }, { live: { ...live, revision: engine } },
    { build: preview }, { preview: build }, { build: { ...build, passed: false } }, { guideReady: false },
    { review: { ...release.review, passed: false } }, { sourceTree: engine },
  ]) {
    const input = structuredClone(complete);
    input.pulls[0].site = { ...release, ...changes };
    const plan = planPublications(input);
    assert.deepEqual(plan.pending, [87, 88, 89]);
    assert.equal(plan.updates.length, 1);
    assert.ok(plan.updates[0].body.includes(row));
  }
});

test('no merge inference, duplicate checklist or edits across conflicting links', () => {
  const input = snapshot();
  input.pulls[1].state = 'OPEN';
  input.pulls[2].state = 'CLOSED';
  input.issues[0].state = 'CLOSED';
  const plan = planPublications(input);
  assert.deepEqual(plan.pending, [87]);
  assert.deepEqual(plan.updates, [{ number: 151, body: checklist.body, reopen: true }]);
  assert.deepEqual(planPublications({ ...input, pulls: [] }).pending, [87]);
  assert.throws(() => planPublications({ ...input, issues: input.issues.slice(1) }), /#151/);
  for (const change of [
    data => data.pulls.push(data.pulls[0]),
    data => data.issues.push(data.issues[0]),
    data => data.issues[0].body += '\n' + row,
    data => data.issues[0].body = row.replace('#106', '#110'),
    data => data.issues[2].body = data.issues[2].body.replace('Origin: #87', 'Origin: #88'),
    data => data.pulls[0].closingIssuesReferences[0].number = 100,
    data => data.pulls[0].closingIssuesReferences[0].url = 'https://github.com/Other/Asrai/issues/98',
    data => data.pulls[0].closingIssuesReferences[0].repository = { nameWithOwner: 'Other/Asrai' },
    data => data.pulls[0].closingIssuesReferences[0].repository = { name: 'Asrai', owner: { login: 'Other' } },
    data => data.pulls[0].mergeCommit = null,
  ]) {
    const conflict = snapshot(release);
    change(conflict);
    assert.throws(() => planPublications(conflict));
  }
});
