import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root } from '../evaluation/lib/io.mjs';
import { capabilityStage, nextCapability } from './backlog.mjs';

// Read one fetched revision, even when the working tree contains an unmerged spec.
// Only factory:next in the trusted checkout can issue a build packet.
export function plan(repository, issue) {
  if (issue !== undefined && (!/^[1-9]\d*$/.test(issue) || !Number.isSafeInteger(Number(issue)))) {
    throw new Error('Expected a positive issue number within the safe integer range.');
  }
  const git = (...args) => execFileSync('git', args, { cwd: repository, encoding: 'utf8', windowsHide: true }).trim();
  const main = git('rev-parse', '--verify', 'refs/remotes/origin/main^{commit}');
  const read = path => JSON.parse(git('show', main + ':' + path));
  const { capabilities } = read('specs/capabilities.json');
  const accepted = new Set(read('specs/accepted.json'));
  const { issues } = read('factory/github-issues.json');
  const next = nextCapability({ capabilities, accepted });
  if (issue !== undefined) {
    const requested = capabilities.find(c => String(issues[c.id]) === issue);
    if (!requested) return { main, action: 'inspect-issue', issue: Number(issue) };
    if (requested !== next) return {
      main, action: 'stop', capability: requested.id,
      stage: capabilityStage(requested, accepted), next: next?.id,
      missing: requested.dependencies.filter(id => !accepted.has(id)),
    };
  }
  if (!next) return { main, action: 'empty', remaining: capabilities.filter(c => !accepted.has(c.id)).map(c => ({
    id: c.id, stage: capabilityStage(c, accepted), missing: c.dependencies.filter(id => !accepted.has(id)),
  })) };
  return { main, action: 'engine', capability: next.id, issue: issues[next.id] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 4) throw new Error('Usage: node factory/plan.mjs [issue-number]');
  console.log(JSON.stringify(plan(root, process.argv[2])));
}
