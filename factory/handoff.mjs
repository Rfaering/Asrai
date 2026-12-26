// Run only from a clean, trusted main checkout. Never execute PR code here.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, root } from '../evaluation/lib/io.mjs';
import { verifyAcceptance } from '../evaluation/lib/integrity.mjs';
import { riskRating } from './risk.mjs';
import { requireWebsiteDemo, reviewMetadata } from './review.mjs';
import { acceptedPath, readBacklog } from '../evaluation/lib/contract.mjs';
import { nextCapability } from './backlog.mjs';
import { plannedEvidence } from './explorer-evidence.mjs';
import { checkLinks } from './evidence-links.mjs';
import { changes } from './prose.mjs';
import { confirmVisualReview, engineReview } from './visual-review.mjs';

const repository = 'Rfaering/Asrai';
const factoryJobs = ['Foundation (ubuntu-24.04)', 'Foundation (windows-latest)',
  'Mermaid oracle', 'PR review contract', 'Independent acceptance'];

function complete(connection) {
  if (connection.nodes.length !== connection.totalCount) throw new Error('Incomplete GitHub data. Review manually.');
  return connection.nodes;
}

function checkRuns(pr, files) {
  const commit = pr.commits.nodes[0].commit;
  const rollup = commit.statusCheckRollup;
  if (commit.oid !== pr.headRefOid || rollup?.state !== 'SUCCESS') throw new Error('Wait for passing head checks.');
  const jobs = new Map(factoryJobs.map(name => [name, 'factory']));
  if (files.some(path => path.startsWith('website/') || path === '.github/workflows/website.yml')) {
    jobs.set('Build and verify homepage', 'website');
  }
  const title = 'PR #' + pr.number + ' · ' + pr.baseRefOid;
  const ready = pr.timelineItems.nodes[0];
  const runs = new Map();
  // GitHub can retain both draft and ready suites on the same commit.
  // Choose the newest run before checking its jobs, even if it is incomplete.
  const contexts = complete(rollup.contexts);
  const latest = new Map();
  for (const job of contexts) {
    const run = job.checkSuite?.workflowRun;
    if (!Number.isSafeInteger(run?.runNumber)) throw new Error('Missing workflow provenance.');
    const path = run.file.path;
    latest.set(path, Math.max(latest.get(path) ?? 0, run.runNumber));
  }
  for (const job of contexts) {
    const suite = job.checkSuite;
    const run = suite.workflowRun;
    if (run.runNumber !== latest.get(run.file.path)) continue;
    if (job.name === 'Publish homepage' && job.conclusion === 'SKIPPED' &&
        run?.file.path === '.github/workflows/website.yml') continue;
    const workflow = jobs.get(job.name);
    const factory = workflow === 'factory';
    const expected = factory ? title + (pr.isDraft ? ' · draft' : ' · ready') : title;
    if (!workflow || job.status !== 'COMPLETED' || job.conclusion !== 'SUCCESS' ||
        suite?.app?.slug !== 'github-actions' || suite.status !== 'COMPLETED' || suite.conclusion !== 'SUCCESS' ||
        run?.event !== 'pull_request' || run.file.path !== '.github/workflows/' + workflow + '.yml' ||
        run.displayTitle !== expected || !run.databaseId ||
        (runs.has(workflow) && runs.get(workflow) !== run.databaseId) ||
        (factory && !pr.isDraft && ready && !(Date.parse(run.createdAt) >= Date.parse(ready.createdAt)))) {
      throw new Error('Require a fresh passing run for this PR, base and draft state. Check ' + job.name);
    }
    runs.set(workflow, run.databaseId);
    jobs.delete(job.name);
  }
  if (jobs.size) throw new Error('Missing checks: ' + [...jobs.keys()].join(', '));
  return Object.fromEntries(runs);
}

// The digest pins a trusted session's decision. It is not a credential. Exclude
// only the expected readiness transition and checks that are revalidated live.
export function inspect(pr, base, files, policy) {
  if (pr.state !== 'OPEN') return { action: 'stop', state: pr.state };
  const { commits, isDraft, mergeable, mergeStateStatus, timelineItems, ...review } = pr;
  if (pr.author?.login !== 'Rfaering' || pr.headRepository?.nameWithOwner !== repository ||
      pr.baseRefName !== 'main' || pr.baseRefOid !== base || pr.autoMergeRequest !== null ||
      !files.length || typeof isDraft !== 'boolean') throw new Error('Untrusted or stale PR.');
  const issues = complete(pr.closingIssuesReferences);
  const issue = issues[0];
  if (issues.length !== 1 || issue.repository.nameWithOwner !== repository ||
      issue.number !== reviewMetadata(pr.body).issue || issue.state !== 'OPEN') {
    throw new Error('Check the managing issue and closing link.');
  }
  for (const item of [pr, issue]) {
    complete(item.comments);
    if (complete(item.labels).some(label => /\b(hold|keep draft|do not merge|blocked)\b/i.test(label.name))) {
      throw new Error('Resolve the owner hold.');
    }
  }
  // GitHub can report CLEAN for a draft once required checks pass.
  const clean = mergeStateStatus === 'CLEAN' || (isDraft && mergeStateStatus === 'DRAFT');
  if (mergeable !== 'MERGEABLE' || !clean ||
      ![null, 'APPROVED'].includes(pr.reviewDecision) ||
      complete(pr.reviewThreads).some(thread => !thread.isResolved || !complete(thread.comments).length) ||
      complete(pr.reviews).some(review => review.state === 'PENDING') ||
      complete(pr.latestReviews).some(review => review.state === 'CHANGES_REQUESTED')) {
    throw new Error('Resolve conflicts, reviews and branch protection requirements first.');
  }
  const rating = riskRating(pr.body, files, policy);
  requireWebsiteDemo(pr.body, files);
  const digest = createHash('sha256').update(JSON.stringify(review)).digest('hex');
  const runs = checkRuns(pr, files);
  const action = isDraft ? 'ready' : rating === 'Minor' ? 'merge' : 'owner';
  return { action, number: pr.number, base, head: pr.headRefOid, rating, digest, runs };
}

export function handoff(api, approval) {
  const first = api.read();
  if (!approval || first.action === 'stop') return first;
  if (approval.rating !== first.rating || approval.digest !== first.digest) {
    throw new Error('Review changed or disputed. Obtain fresh independent sign-off.');
  }
  const visual = approval.visual !== undefined;
  if (visual) confirmVisualReview(first, approval.visual);
  if (first.action === 'owner' && !visual) return first;
  const current = api.read();
  if (JSON.stringify(first) !== JSON.stringify(current)) throw new Error('PR or checks changed. Reassess.');
  if (current.action === 'ready') {
    api.ready();
    return { ...current, action: 'wait for ready checks' };
  }
  const minor = current.action === 'merge' && current.rating === 'Minor';
  if (!minor && !(current.action === 'owner' && visual && current.rating === 'Medium')) {
    throw new Error('Require owner merge.');
  }
  const result = api.merge(current.head);
  if (result.merged !== true) throw new Error('Merge unconfirmed. Recheck GitHub before proceeding.');
  return { ...current, action: 'reconcile', sha: result.sha };
}

const query = `query($number:Int!) {
  repository(owner:"Rfaering", name:"Asrai") {
    pullRequest(number:$number) {
      id number title body state isDraft author { login }
      headRepository { nameWithOwner } headRefName headRefOid baseRefName baseRefOid
      mergeable mergeStateStatus reviewDecision autoMergeRequest { enabledAt }
      labels(first:100) { totalCount nodes { name } }
      comments(first:100) { totalCount nodes { id updatedAt body } }
      reviews(first:100) { totalCount nodes { id updatedAt state body } }
      latestReviews(first:100) { totalCount nodes { id state } }
      reviewThreads(first:100) { totalCount nodes {
        id isResolved comments(first:100) { totalCount nodes { id updatedAt body } }
      } }
      closingIssuesReferences(first:10) { totalCount nodes {
        number state repository { nameWithOwner } title body
        comments(first:100) { totalCount nodes { id updatedAt body } }
        labels(first:100) { totalCount nodes { name } }
      } }
      converted: timelineItems(last:1, itemTypes:[CONVERT_TO_DRAFT_EVENT]) { nodes { ... on ConvertToDraftEvent { id } } }
      timelineItems(last:1, itemTypes:[READY_FOR_REVIEW_EVENT]) {
        nodes { __typename ... on ReadyForReviewEvent { createdAt } }
      }
      commits(last:1) { nodes { commit { oid statusCheckRollup {
        state contexts(first:100) { totalCount nodes {
          __typename
          ... on CheckRun {
            name status conclusion checkSuite {
              app { slug } status conclusion
              workflowRun { databaseId runNumber displayTitle event createdAt file { path } }
            }
          }
        } }
      } } } }
    }
  }
}`;

const run = (program, ...args) => execFileSync(program, args, {
  cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024,
}).trimEnd();
const git = (...args) => run('git', ...args);
const gh = (...args) => JSON.parse(run('gh', 'api', '--hostname', 'github.com', ...args));

export function github(number, policy, request = gh, local = git, plan, diff = changes) {
  let id;
  return {
    read() {
      const pr = request('graphql', '-F', 'number=' + number, '-f', 'query=' + query).data.repository.pullRequest;
      if (pr.number !== number) throw new Error('Unexpected PR.');
      id = pr.id;
      if (pr.state !== 'OPEN') return { action: 'stop', state: pr.state };
      const base = local('rev-parse', 'HEAD');
      if (local('status', '--porcelain') || local('rev-parse', 'origin/main') !== base ||
          local('rev-parse', 'FETCH_HEAD') !== pr.headRefOid) {
        throw new Error('Use clean current main and fetch the exact PR head last.');
      }
      local('merge-base', '--is-ancestor', base, pr.headRefOid);
      const entries = diff(root, base, pr.headRefOid);
      const files = entries.map(file => file.path);
      const product = files.some(path => path.startsWith('src/'));
      if (product) {
        if (!plan?.evidence?.length) throw new Error('Missing trusted evidence plan.');
        checkLinks(pr.body, pr.headRefOid, plan.evidence);
      }
      const snapshot = inspect(pr, base, files, policy);
      if (product && snapshot.rating === 'Medium' && (pr.isDraft || pr.timelineItems.nodes[0]?.createdAt)) {
        snapshot.findings = engineReview(pr, entries, policy, plan,
          () => JSON.parse(local('show', pr.headRefOid + ':' + acceptedPath)));
      }
      return snapshot;
    },
    ready() {
      const mutation = 'mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{isDraft}}}';
      const result = request('graphql', '-f', 'id=' + id, '-f', 'query=' + mutation);
      if (result.data.markPullRequestReadyForReview.pullRequest.isDraft !== false) throw new Error('Readiness unconfirmed.');
    },
    merge(head) {
      return request('--method', 'PUT', 'repos/' + repository + '/pulls/' + number + '/merge',
        '-f', 'sha=' + head, '-f', 'merge_method=squash');
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [number, flag, rating, digest, option] = process.argv.slice(2);
  if (!/^[1-9]\d*$/.test(number) || !Number.isSafeInteger(Number(number)) ||
      !(process.argv.length === 3 || (flag === '--reviewed' && (process.argv.length === 6 ||
        (process.argv.length === 7 && rating === 'Medium' && option === '--visual'))))) {
    throw new Error('Usage: node factory/handoff.mjs PR [--reviewed RATING DIGEST [--visual]]');
  }
  const visual = option && JSON.parse(readFileSync(0, 'utf8'));
  await verifyAcceptance();
  const backlog = await readBacklog();
  const next = nextCapability(backlog);
  const evidence = next && await plannedEvidence(next.id, backlog.accepted);
  const { issues } = await json('factory/github-issues.json');
  const api = github(Number(number), await json('specs/policy.json'), gh, git, { backlog, issues, evidence });
  console.log(JSON.stringify(handoff(api, flag && { rating, digest, visual }), null, 2));
}
