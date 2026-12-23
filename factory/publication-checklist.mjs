import { visibleLines } from './website-impact.mjs';

// Match the existing #151 rows by their three links. The lesson text and
// preview links belong to the author and survive every update.
const task = /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+.*?#(\d+)\s*→\s*#(\d+)\s*→\s*#(\d+)\b/;
const run = /^https:\/\/github\.com\/Rfaering\/Asrai\/actions\/runs\/([1-9]\d*)(?:\/job\/([1-9]\d*))?$/;

function publication({ feature, plan, pull }) {
  if (plan.status !== 'live') return;
  const { deployment, live, preview } = pull.site;
  // The Pages job publishes the artifact from the build in that same run.
  const build = run.exec(plan.evidence);
  const deploy = run.exec(deployment.evidence);
  if (!build?.[2] || !deploy?.[2] || deploy[1] !== build[1] || deploy[2] === build[2] ||
      run.exec(preview?.evidence)?.[1] === build[1] ||
      !new URL(plan.url).href.startsWith('https://rfaering.github.io/Asrai/') ||
      live.origin !== feature.number || typeof live.result !== 'string' ||
      !live.result.trim() || /[\r\n<>]/.test(live.result) || /[\s<>]/.test(plan.url)) return;
  return '[Release build](' + plan.evidence + ') · [Deployment](' + deployment.evidence +
    ') · [Live lesson](<' + plan.url + '>) · Revision ' + plan.revision + ' · Engine ' + plan.engine +
    ' · ' + live.result.trim();
}

function indexRows(lines, visible) {
  const rows = new Map();
  for (const [index, line] of lines.entries()) {
    const match = task.exec(line);
    if (!match) continue;
    if (!visible.has(line.trimEnd())) continue;
    const [, origin, delivery, pull] = match;
    if (rows.has(Number(origin))) throw new Error('Resolve duplicate publication rows on #151.');
    rows.set(Number(origin), { index, delivery: Number(delivery), pull: Number(pull) });
  }
  return rows;
}

// Propose body edits only. Origin readback precedes checkbox completion so
// retrying after either write cannot lose evidence or create another issue.
export function reconcileChecklist(checklist, entries) {
  if (typeof checklist?.body !== 'string' || !['OPEN', 'CLOSED'].includes(checklist.state)) {
    throw new Error('Read the existing publication checklist #151 before planning.');
  }
  const newline = checklist.body.includes('\r\n') ? '\r\n' : '\n';
  const lines = checklist.body.split(/\r?\n/);
  const rows = indexRows(lines, new Set(visibleLines(checklist.body)));
  const seen = new Set();
  const updates = [];
  const pending = [];
  const results = [];
  for (const entry of entries) {
    const { feature, delivery, pull, plan } = entry;
    const origin = feature.number;
    const key = '#' + origin + ' → #' + delivery + ' → #' + pull.number;
    const row = rows.get(origin);
    if (seen.has(origin) || (row && (row.delivery !== delivery || row.pull !== pull.number))) {
      throw new Error('Resolve conflicting publication records for #' + origin + '.');
    }
    seen.add(origin);
    const index = row?.index ?? lines.length;
    if (!row) {
      const preview = pull.site?.preview?.evidence;
      lines.push('- [ ] ' + key + (run.test(preview) ? ' · [Preview](' + preview + ')' : ''));
    }
    const proof = publication(entry);
    const record = proof && key + ' · ' + proof;
    const recorded = record && visibleLines(feature.body).includes(record);
    if (proof && !recorded) {
      const eol = feature.body.includes('\r\n') ? '\r\n' : '\n';
      const body = feature.body + eol + eol + '## Verified publication' + eol + eol + record;
      if (!visibleLines(body).includes(record)) throw new Error('Check hidden evidence on #' + origin + '.');
      updates.push({ number: origin, body });
    }
    if (recorded && !lines[index].includes(proof)) lines[index] += ' · ' + proof;
    lines[index] = lines[index].replace(/\[[ xX]\]/, recorded ? '[x]' : '[ ]');
    if (!recorded) pending.push(origin);
    results.push({ origin, delivery, pull: pull.number, status: recorded ? 'verified' :
      proof ? 'record on origin' : plan.status === 'live' ? 'check publication evidence' : plan.status });
  }
  for (const [origin, { index }] of rows) {
    if (seen.has(origin)) continue;
    lines[index] = lines[index].replace(/\[[ xX]\]/, '[ ]');
    pending.push(origin);
    results.push({ origin, status: 'check missing merge evidence' });
  }
  const body = lines.join(newline);
  if (indexRows(lines, new Set(visibleLines(body))).size !== results.length) {
    throw new Error('Check hidden or incomplete publication rows on #151.');
  }
  const reopen = checklist.state === 'CLOSED' && pending.length > 0;
  if (body !== checklist.body || reopen) updates.push({ number: 151, body, reopen });
  return { pending, results, updates };
}
