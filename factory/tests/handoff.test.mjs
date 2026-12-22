import test from 'node:test';
import assert from 'node:assert/strict';
import { github, handoff, inspect } from '../handoff.mjs';
import { riskRating } from '../risk.mjs';
import { json } from '../../evaluation/lib/io.mjs';

const policy = await json('specs/policy.json');
const base = 'a'.repeat(40);
const head = 'b'.repeat(40);
const repo = { nameWithOwner: 'Rfaering/Asrai' };
const files = ['docs/guide.md'];
const connection = (...nodes) => ({ totalCount: nodes.length, nodes });
const body = `Issue: #94
Closes #94
## Risk
Rating: Minor
Reason: Correct a spelling mistake
Behavior: Guide prose only
Failure: Misleading an author
Verification: Checked example against the released syntax`;

function jobs(draft, website = false) {
  const title = 'PR #96 · ' + base;
  const job = (name, site = false) => ({
    name, status: 'COMPLETED', conclusion: 'SUCCESS',
    checkSuite: {
      status: 'COMPLETED', conclusion: 'SUCCESS', app: { slug: 'github-actions' },
      workflowRun: {
        databaseId: site ? 20 : draft ? 10 : 11, runNumber: site ? 5 : draft ? 8 : 9, event: 'pull_request',
        file: { path: '.github/workflows/' + (site ? 'website' : 'factory') + '.yml' },
        displayTitle: site ? title : title + (draft ? ' · draft' : ' · ready'),
        createdAt: draft || site ? '2026-01-01T10:00:00Z' : '2026-01-01T11:00:01Z',
      },
    },
  });
  const result = ['Foundation (ubuntu-24.04)', 'Foundation (windows-latest)', 'Mermaid oracle',
    'PR review contract', 'Independent acceptance'].map(name => job(name));
  if (website) result.push(job('Build and verify homepage', true),
    { ...job('Publish homepage', true), conclusion: 'SKIPPED' });
  return connection(...result);
}

function pull(draft = false) {
  return {
    id: 'PR_id', number: 96, body, title: 'Fix spelling', state: 'OPEN', isDraft: draft,
    author: { login: 'Rfaering' }, headRepository: repo, baseRefName: 'main', headRefOid: head,
    baseRefOid: base, autoMergeRequest: null, mergeable: 'MERGEABLE', mergeStateStatus: draft ? 'DRAFT' : 'CLEAN',
    reviewDecision: null, labels: connection(), reviews: connection(), latestReviews: connection(),
    comments: connection(), reviewThreads: connection(), converted: connection(),
    closingIssuesReferences: connection({ repository: repo, number: 94, state: 'OPEN', comments: connection(), labels: connection() }),
    timelineItems: draft ? connection() : connection({ createdAt: '2026-01-01T11:00:00Z' }),
    commits: connection({ commit: { oid: head, statusCheckRollup: { state: 'SUCCESS', contexts: jobs(draft) } } }),
  };
}
const rollup = pr => pr.commits.nodes[0].commit.statusCheckRollup;
const read = pr => inspect(pr, base, files, policy);

test('a stale engine body blocks handoff even with passing checks', () => {
  const pr = pull(true);
  const path = 'docs/reviews/FC025/dotted-render.png';
  pr.body += '\n![Explorer](https://raw.githubusercontent.com/Rfaering/Asrai/' + base + '/' + path + ')';
  const local = (cmd, ref) => {
    if (cmd === 'rev-parse') return ref === 'FETCH_HEAD' ? head : base;
    return cmd === 'diff' ? 'src/render.mjs\0' : '';
  };
  const api = github(96, policy, () => ({ data: { repository: { pullRequest: pr } } }), local, [{ path }]);
  assert.throws(() => handoff(api), /dotted-render.png .*stale/);
});

test('one visible rating, complete rationale and minimum scope', () => {
  for (const invalid of ['', body + '\n' + body, '<!--' + body + '-->', '~~~\n' + body + '\n~~~',
    ...body.split('\n').slice(3).map(line => body.replace(line, '')),
    body + '\nRating: High', body.replace('Minor', 'minor'), body.replace('Guide prose only', 'TBD')]) {
    assert.throws(() => riskRating(invalid, files, policy), /Risk/);
  }
  for (const file of ['factory/check.mjs', '.github/workflows/factory.yml', 'docs/github-workflow.md', 'website/engine.json']) {
    assert.throws(() => riskRating(body.replace('Minor', 'Medium'), [file], policy), /High/);
  }
  for (const file of ['website/site/editor.mjs', 'src/parser.mjs', 'specs/accepted.json']) {
    assert.throws(() => riskRating(body, [...files, file], policy), /Medium/);
  }
});

test('controlled GitHub calls ready once, wait for the rerun, then squash once with the exact SHA', () => {
  const pr = pull(true);
  const writes = [];
  const local = (cmd, ref) => {
    if (cmd === 'rev-parse') return ref === 'FETCH_HEAD' ? head : base;
    if (cmd === 'diff') return 'docs/guide.md\0';
    return '';
  };
  const api = github(96, policy, (...args) => {
    if (args.at(-1).startsWith('query=' + 'query(')) return { data: { repository: { pullRequest: pr } } };
    writes.push(args);
    if (args[0] === 'graphql') {
      assert.match(args.at(-1), /markPullRequestReadyForReview/);
      pr.isDraft = false;
      pr.mergeStateStatus = 'CLEAN';
      pr.timelineItems = pull().timelineItems;
      return { data: { markPullRequestReadyForReview: { pullRequest: { isDraft: false } } } };
    }
    assert.deepEqual(args, ['--method', 'PUT', 'repos/Rfaering/Asrai/pulls/96/merge', '-f', 'sha=' + head, '-f', 'merge_method=squash']);
    pr.state = 'MERGED';
    return { merged: true, sha: 'c'.repeat(40) };
  }, local);
  const snapshot = handoff(api);
  assert.equal(writes.length, 0);
  const approval = { digest: snapshot.digest, rating: 'Minor' };
  assert.equal(handoff(api, approval).action, 'wait for ready checks');
  assert.throws(() => handoff(api, approval), /fresh/);
  rollup(pr).contexts = jobs(false);
  assert.equal(handoff(api, approval).action, 'reconcile');
  assert.equal(handoff(api, approval).state, 'MERGED');
  assert.equal(writes.length, 2);
});

test('the live website PR still needs its demo after checks pass', () => {
  const pr = pull(true);
  pr.body = body.replace('Minor', 'Medium');
  rollup(pr).contexts = jobs(true, true);
  const website = () => inspect(pr, base, ['website/site/editor.mjs'], policy);
  const demo = '\n## Demo\n\nReplay the edit to see the new label.\n\nhttps://github.com/user-attachments/assets/8b62001f-76b0-46d6-b83b-1694ce9ae64f';
  pr.body += demo;
  assert.equal(website().action, 'ready');
  pr.body = pr.body.replace(demo, '');
  assert.throws(website, /Demo/);
});

test('a clean draft still requires readiness and a separate passing run', () => {
  const pr = pull(true);
  pr.mergeStateStatus = 'CLEAN';
  assert.equal(read(pr).action, 'ready');
  pr.isDraft = false;
  assert.throws(() => read(pr), /fresh/);
  pr.mergeStateStatus = 'DRAFT';
  assert.throws(() => read(pr), /protection/);
});

test('Medium and High get ready once and stay open', () => {
  for (const rating of ['Medium', 'High']) {
    const pr = pull(true);
    pr.body = body.replace('Minor', rating);
    let transitions = 0;
    const api = { read: () => read(pr), ready: () => { transitions++; Object.assign(pr, pull(), { body: pr.body }); } };
    const approval = { rating, digest: read(pr).digest };
    handoff(api, approval);
    assert.equal(handoff(api, approval).action, 'owner');
    assert.equal(transitions, 1);
  }
});

test('missing, failed, skipped, stale, mixed or impersonated jobs block even with green rollup', () => {
  for (const change of [
    (job, jobs) => jobs.nodes.pop(), job => { job.conclusion = 'FAILURE'; },
    job => { job.conclusion = 'SKIPPED'; }, job => { job.status = 'IN_PROGRESS'; },
    job => { job.checkSuite.workflowRun.databaseId++; },
    job => { job.checkSuite.workflowRun.file.path = 'fake.yml'; },
    job => { job.checkSuite.app.slug = 'fake'; },
    job => { job.checkSuite.workflowRun.createdAt = '2025-01-01T00:00:00Z'; },
    job => { job.checkSuite.workflowRun.displayTitle += ' (old)'; },
  ]) {
    const pr = pull();
    const contexts = rollup(pr).contexts;
    change(contexts.nodes[0], contexts);
    contexts.totalCount = contexts.nodes.length;
    assert.throws(() => read(pr), /fresh|Missing/);
  }
  const pr = pull();
  const website = () => inspect(pr, base, ['website/guide.md'], policy);
  assert.throws(website, /Missing checks/);
  rollup(pr).contexts = jobs(false, true);
  assert.deepEqual(website().runs, { factory: 11, website: 20 });
});

test('a rollup retaining both draft and ready jobs requires a complete newest run', () => {
  const pr = pull();
  const old = jobs(true, true).nodes;
  const latest = jobs(false).nodes;
  const website = () => inspect(pr, base, ['website/guide.md'], policy);
  rollup(pr).contexts = connection(...latest, ...old);
  assert.deepEqual(website().runs, { factory: 11, website: 20 });
  rollup(pr).contexts = connection(...old, latest[0]);
  assert.throws(website, /Missing checks/);
  latest[0].conclusion = 'FAILURE';
  rollup(pr).contexts = connection(...old, ...latest);
  assert.throws(website, /fresh/);
});

test('edited inline review comments invalidate sign-off even on resolved threads', () => {
  const pr = pull();
  const comments = connection({ id: 'one', body: 'Resolved' });
  pr.reviewThreads = connection({ isResolved: true, comments });
  const approval = read(pr);
  comments.nodes[0].body = 'Please hold';
  assert.throws(() => handoff({ read: () => read(pr) }, approval), /disputed/);
  comments.totalCount++;
  assert.throws(() => read(pr), /Incomplete/);
});

test('owner holds, untrusted or incomplete information, conflicts and unresolved findings block', () => {
  for (const change of [
    { author: { login: 'other' } }, { headRepository: { nameWithOwner: 'other/Asrai' } },
    { labels: connection({ name: 'hold' }) }, { mergeable: 'CONFLICTING' }, { mergeStateStatus: 'BEHIND' },
    { reviewDecision: 'CHANGES_REQUESTED' }, { reviewThreads: connection({ isResolved: false }) },
    { latestReviews: connection({ state: 'CHANGES_REQUESTED' }) }, { comments: { totalCount: 101, nodes: [] } },
    { autoMergeRequest: {} }, { baseRefOid: head }, { closingIssuesReferences: connection() },
  ]) assert.throws(() => read({ ...pull(), ...change }));
});

test('a disputed rating or changed review invalidates approval, including the final read', () => {
  const approval = read(pull());
  const api = { read: () => read(pull()) };
  assert.throws(() => handoff(api, { ...approval, rating: 'High' }), /disputed/);
  for (const change of [
    { comments: connection({ body: 'Please hold' }) }, { body: body + ' edited' },
    { reviews: connection({ state: 'COMMENTED' }) }, { converted: connection({ id: 'new draft' }) },
    { body: body.replace('Minor', 'High') },
  ]) assert.throws(() => handoff({ read: () => read({ ...pull(), ...change }) }, approval), /disputed/);
  const newer = pull();
  newer.headRefOid = newer.commits.nodes[0].commit.oid = 'd'.repeat(40);
  const reads = [pull(), newer];
  assert.throws(() => handoff({ read: () => read(reads.shift()) }, approval), /changed/);
  assert.throws(() => handoff({ ...api, merge: () => ({ merged: false }) }, approval), /unconfirmed/);
});
