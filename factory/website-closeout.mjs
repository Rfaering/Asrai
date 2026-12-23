// Offline reconciliation. The orchestrator supplies observations and owns GitHub writes.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { httpsLink, websiteImpact } from './website-impact.mjs';
import { reconcileChecklist } from './publication-checklist.mjs';

const revision = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const issueNumber = value => Number.isSafeInteger(value) && value > 0;

function releaseStatus({ pin, review, sourceTree, supportsExample, guideReady, build,
  merged, deployment, live } = {}) {
  const blockers = [];
  if (!revision(pin?.commit) || !httpsLink(pin.report) || review?.report !== pin.report ||
      review.passed !== true || !revision(sourceTree) || sourceTree !== review.sourceTree ||
      supportsExample !== true) {
    blockers.push('Verify the reviewed engine source and example support. Plan a website pin update if missing or incompatible.');
  }
  if (guideReady !== true) blockers.push('Identify and satisfy the missing guide or story prerequisites.');
  if (blockers.length) return { status: 'blocked', blockers };
  if (!revision(build?.revision) || build.engine !== pin.commit || !httpsLink(build.evidence) || build.passed !== true) {
    return { status: 'ready', next: 'Verify the built site and record passing preview evidence for this pin.' };
  }
  if (merged !== true) return { status: 'preview verified', evidence: build.evidence };
  const matches = observation => observation?.revision === build.revision && observation.engine === pin.commit;
  if (matches(deployment) && deployment.authorized === true && deployment.status === 'success' && matches(live) &&
      live.passed === true && httpsLink(live.url)) {
    return { status: 'live', url: live.url, revision: build.revision, engine: pin.commit, evidence: build.evidence };
  }
  return { status: 'pending deployment', evidence: build.evidence,
    next: 'Confirm an authorized successful deployment and check the live guide and engine against this verified build.' };
}

// A retry may see only the marker or only the visible Origin. Never take
// ownership of a different feature's delivery based on a stale link.
function deliveryOrigin(body, record) {
  const markers = [...body.matchAll(/<!--\s*asrai-website-for:(#[1-9]\d*)\s*-->/g)];
  const origins = new Set(markers.map(match => match[1]));
  if (record?.Origin) origins.add(record.Origin);
  if (origins.size > 1 || (markers.length && record && !record.Origin)) {
    throw new Error('Resolve conflicting website marker and Origin before proceeding.');
  }
  return record?.Origin ?? markers[0]?.[1];
}

export function planWebsite({ issue, body, kind = 'implementation', issues, site }) {
  if (!issueNumber(issue)) throw new Error('Provide the originating issue number.');
  const record = websiteImpact(body, { issue, kind, planning: true });
  if (!record) throw new Error('Provide the Website impact record.');
  const origin = deliveryOrigin(body, record);
  if (origin) return { action: 'update origin', issue: Number(origin.slice(1)) };
  if (record.Reason) return { action: 'none', decision: record.Decision };

  if (!Array.isArray(issues)) throw new Error('Search for existing website issues before planning a follow-up.');
  const marker = '<!-- asrai-website-for:#' + issue + ' -->';
  const linked = record['Follow-up'];
  const matches = issues.filter(candidate => {
    if (!issueNumber(candidate.number) || candidate.number === issue || typeof candidate.body !== 'string') {
      throw new Error('Invalid website issue.');
    }
    const delivery = websiteImpact(candidate.body, { issue: candidate.number, kind: 'website', planning: true });
    const owner = deliveryOrigin(candidate.body, delivery);
    if ('#' + candidate.number !== linked) return owner === '#' + issue;
    if ((owner && owner !== '#' + issue) || (delivery && !delivery.Origin)) {
      throw new Error('Resolve the conflicting Follow-up and website Origin.');
    }
    return true;
  });
  if (matches.length > 1) throw new Error('Resolve conflicting website issues before proceeding.');
  const existing = matches[0];
  if (linked && (!existing || '#' + existing.number !== linked)) throw new Error('Check the missing or conflicting Follow-up link.');
  const delivery = existing ? { action: 'reuse', issue: existing.number } : { action: 'create' };
  return { ...delivery, marker, origin: '#' + issue, record, ...releaseStatus(site) };
}

// A closed issue or passing preview alone cannot establish a merged delivery.
// The same planning rules apply to open and closed origins.
export function planPublications({ issues, pulls }) {
  if (!Array.isArray(issues) || !Array.isArray(pulls)) throw new Error('Supply issue and website PR observations.');
  const byNumber = new Map(issues.map(issue => [issue.number, issue]));
  if (byNumber.size !== issues.length) throw new Error('Resolve duplicate issue observations.');
  const entries = [];
  for (const pull of pulls) {
    if (pull.state !== 'MERGED') continue;
    const closing = pull.closingIssuesReferences?.[0];
    const delivery = closing?.number;
    const repository = closing?.repository;
    if (!issueNumber(pull.number) || !revision(pull.mergeCommit?.oid) ||
        pull.closingIssuesReferences?.length !== 1 || !issueNumber(delivery) ||
        closing.url !== 'https://github.com/Rfaering/Asrai/issues/' + delivery ||
        (repository?.nameWithOwner && repository.nameWithOwner !== 'Rfaering/Asrai') ||
        (repository?.name && repository.name !== 'Asrai') ||
        (repository?.owner && repository.owner.login !== 'Rfaering')) {
      throw new Error('Verify the merge and closing issue for each website PR.');
    }
    const record = websiteImpact(pull.body, { issue: pull.number, kind: 'website' });
    const origin = Number(deliveryOrigin(pull.body, record)?.slice(1));
    const feature = byNumber.get(origin);
    if (!feature || origin === 151 || delivery === 151) throw new Error('Check the website PR Origin and issue search.');
    const plan = planWebsite({ issue: origin, body: feature.body, issues: issues.filter(item => item.number !== origin),
      site: { ...pull.site, merged: true } });
    if (plan.action !== 'reuse' || plan.issue !== delivery) {
      throw new Error('Resolve the website PR, Origin and Follow-up before updating #151.');
    }
    entries.push({ feature, delivery, pull, plan });
  }
  return reconcileChecklist(byNumber.get(151), entries);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , path, mode] = process.argv;
  if (!path || (mode && mode !== '--publications') || process.argv.length > 4) {
    throw new Error('Usage: node factory/website-closeout.mjs observations.json [--publications]');
  }
  const input = JSON.parse(await readFile(path, 'utf8'));
  const result = mode ? planPublications(input) : planWebsite(input);
  console.log(JSON.stringify(result, null, 2));
}
