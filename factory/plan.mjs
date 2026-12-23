// Bootstrap only. From the repository root, even a saved checkout loads the
// planning code and rules from the same freshly fetched, trusted main commit.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [argument, ...extra] = process.argv.slice(2);
if (extra.length || (argument !== undefined && argument !== '--spec' &&
    (!/^[1-9]\d*$/.test(argument) || !Number.isSafeInteger(Number(argument))))) {
  throw new Error('Usage: node factory/plan.mjs [positive-issue-number | --spec]');
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', windowsHide: true }).trim();
git('fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main');
const main = git('rev-parse', '--verify', 'FETCH_HEAD^{commit}');
const current = () => git('rev-parse', '--verify', 'refs/remotes/origin/main^{commit}');
if (main !== current()) throw new Error('Fetched main differs from origin/main. Restart planning.');

// No checkout, dependencies, task packet or imports from the working tree.
const scratch = await mkdtemp(join(tmpdir(), 'asrai-selection-'));
try {
  for (const name of ['selection.mjs', 'backlog.mjs']) {
    await writeFile(join(scratch, name), git('show', main + ':factory/' + name));
  }
  const { start } = await import(pathToFileURL(join(scratch, 'selection.mjs')));
  const result = start(process.cwd(), main, argument);
  const remote = git('ls-remote', '--exit-code', 'origin', 'refs/heads/main');
  if (result.main !== main || remote !== main + '\trefs/heads/main' || current() !== main) {
    throw new Error('Main changed during planning. Discard the result and restart.');
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
