// Local only. The reviewer supplies the previously approved commit directly.
// Neither a stale URL nor a passing run can establish visual approval.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, root } from '../evaluation/lib/io.mjs';
import { readBacklog } from '../evaluation/lib/contract.mjs';
import { nextCapability } from './backlog.mjs';
import { plannedEvidence } from './explorer-evidence.mjs';
import { replaceLinks } from './evidence-links.mjs';
import { reviewMetadata } from './review.mjs';

const run = (cwd, program, ...args) =>
  execFileSync(program, args, { cwd, windowsHide: true, encoding: 'utf8' }).trim();

export async function preview({ candidate, base, head, reviewed, pr }) {
  if (![base, head, reviewed].every(sha => /^[a-f0-9]{40}$/.test(sha)) || reviewed === head) {
    throw new Error('Supply full base, current head and previously reviewed evidence commits.');
  }
  const backlog = await readBacklog();
  const capability = nextCapability(backlog)?.id;
  const { repository, issues } = await json('factory/github-issues.json');
  const meta = reviewMetadata(pr.body);
  if (!capability || meta.kind !== 'implementation' || meta.capability !== capability ||
      meta.issue !== issues[capability] || pr.state !== 'open' || pr.base.ref !== 'main' ||
      pr.head.repo?.full_name !== repository || pr.base.sha !== base || pr.head.sha !== head ||
      run(root, 'git', 'rev-parse', 'origin/main') !== base ||
      run(candidate, 'git', 'rev-parse', 'HEAD') !== head) {
    throw new Error('Check the live PR, selection and reviewed base and head. Repeat review on movement.');
  }
  run(candidate, 'git', 'merge-base', '--is-ancestor', reviewed, head);
  const changed = run(candidate, 'git', 'diff', '--name-only', '--ignore-submodules=none',
    reviewed, head, '--', 'src', 'docs/reviews/' + capability);
  if (changed) throw new Error('Source or screenshots changed. Repeat review and capture.\n' + changed);
  const evidence = await plannedEvidence(capability, backlog.accepted);
  const body = replaceLinks(pr.body, reviewed, head, evidence);

  // Exercise the real gate on the proposed text. Only return it after the full
  // report and committed PNG checks pass. Never edit the PR or the checkout.
  const scratch = await mkdtemp(resolve(tmpdir(), 'asrai-preview-'));
  try {
    const event = resolve(scratch, 'proposal.json');
    await writeFile(event, JSON.stringify({ pull_request: { base: { sha: base }, head: { sha: head }, body } }));
    run(root, process.execPath, 'factory/ci-accept.mjs', '--candidate', resolve(candidate),
      '--base', base, '--capability', capability, '--event', event);
    return body;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [number, candidate, base, head, reviewed] = process.argv.slice(2);
  if (!/^[1-9]\d*$/.test(number) || process.argv.length !== 7) {
    throw new Error('Usage: node factory/refresh-evidence.mjs PR CANDIDATE BASE HEAD REVIEWED_EVIDENCE_SHA');
  }
  const read = () => JSON.parse(run(root, 'gh', 'api', '--hostname', 'github.com', 'repos/Rfaering/Asrai/pulls/' + number));
  const pr = read();
  const body = await preview({ candidate, base, head, reviewed, pr });
  const current = read();
  if (current.state !== 'open' || current.body !== pr.body || current.head.sha !== head || current.base.sha !== base) {
    throw new Error('PR changed during verification. Recheck before proposing an edit.');
  }
  process.stdout.write(body);
}
