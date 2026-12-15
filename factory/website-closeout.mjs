// Offline reconciliation. The orchestrator supplies observations and owns GitHub writes.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { httpsLink, websiteImpact } from './website-impact.mjs';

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
  if (matches(deployment) && deployment.status === 'success' && matches(live) &&
      live.passed === true && httpsLink(live.url)) {
    return { status: 'live', url: live.url, revision: build.revision, engine: pin.commit, evidence: build.evidence };
  }
  return { status: 'pending deployment', evidence: build.evidence,
    next: 'Confirm a successful deployment and check the live guide and engine against this verified build.' };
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('Pass the path to a website reconciliation JSON file.');
  console.log(JSON.stringify(planWebsite(JSON.parse(await readFile(process.argv[2], 'utf8'))), null, 2));
}
