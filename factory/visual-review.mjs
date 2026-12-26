import { posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { acceptedPath } from '../evaluation/lib/contract.mjs';
import { nextCapability } from './backlog.mjs';
import { validateReview } from './review.mjs';
import { visibleLines } from './website-impact.mjs';

// Published observations document the review. Only the trusted session supplies approvals.
function observations(body) {
  const lines = visibleLines(body);
  const headings = lines.filter(line => /^## Visual review$/i.test(line));
  if (headings.length !== 1) return;
  const findings = {};
  for (const line of lines.slice(lines.indexOf(headings[0]) + 1)) {
    if (/^#{1,2}\s/.test(line)) break;
    if (!line) continue;
    const match = /^(Reviewer|Orchestrator): (\S.*)$/.exec(line);
    if (!match || match[2].length < 20 || /\b(TBD|TODO|FIXME)\b/i.test(line)) return;
    const role = match[1].toLowerCase();
    if (findings[role]) return;
    findings[role] = match[2];
  }
  if (findings.reviewer && findings.orchestrator &&
      findings.reviewer.toLowerCase() !== findings.orchestrator.toLowerCase()) return findings;
}

export function engineReview(pr, diff, policy, { backlog, issues, evidence }, readAccepted) {
  const next = nextCapability(backlog);
  if (next?.specification !== 'specified' || !evidence.some(row => row.rendered)) return;
  const files = diff.map(file => file.path);
  const review = validateReview(pr.body, files, policy, backlog, issues);
  if (review.failures.length || review.kind !== 'implementation' || review.capability !== next.id) return;
  const paths = new Set(evidence.map(row => row.path));
  if (!files.some(path => posix.matchesGlob(path, 'tests/**/*.test.mjs')) ||
      !diff.every(({ path, regular }) => regular && (path === acceptedPath ||
        posix.matchesGlob(path, 'src/**/*.mjs') || posix.matchesGlob(path, 'tests/**/*.mjs') || paths.has(path))) ||
      !evidence.every(row => files.includes(row.path))) return;
  if (!isDeepStrictEqual(readAccepted(), [...backlog.accepted, next.id])) return;
  return observations(pr.body);
}

// Agent identifiers prevent accidental reuse. The orchestrator must obtain both
// decisions directly and check identity, scope, pixels and owner instructions.
export function confirmVisualReview(snapshot, approvals) {
  if (snapshot.rating !== 'Medium' || !snapshot.findings ||
      !isDeepStrictEqual(Object.keys(approvals ?? {}).sort(), ['orchestrator', 'reviewer'])) {
    throw new Error('Require an eligible Medium engine feature and both visual reviews.');
  }
  const agents = new Set();
  for (const role of ['reviewer', 'orchestrator']) {
    const decision = approvals[role];
    if (decision?.verdict !== 'approve' || decision.digest !== snapshot.digest ||
        decision.finding !== snapshot.findings[role] || typeof decision.agent !== 'string' ||
        !/^\S+$/.test(decision.agent) || agents.has(decision.agent.toLowerCase())) {
      throw new Error('Require distinct, current visual approvals matching the published findings.');
    }
    agents.add(decision.agent.toLowerCase());
  }
}
