import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root } from '../evaluation/lib/io.mjs';

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
}

export function reviewedMain(index) {
  const markers = index.split(/\r?\n/).filter(line => line.includes('asrai-reviewed-main:'));
  const reviewed = /^<!-- asrai-reviewed-main: ([a-f0-9]{40}) -->$/.exec(markers[0])?.[1];
  if (markers.length !== 1 || !reviewed) throw new Error('Expected one reviewed main SHA in Architecture.md.');
  return reviewed;
}

// Use fetched refs in both repositories. Local drafts must never count as published.
export function architectureStatus(repository, wiki) {
  const reviewed = reviewedMain(git(wiki, 'show', 'refs/remotes/origin/master:Architecture.md'));
  const main = git(repository, 'rev-parse', '--verify', 'refs/remotes/origin/main^{commit}');
  if (reviewed === main) return `Architecture reviewed through ${main}.`;
  git(repository, 'merge-base', '--is-ancestor', reviewed, main);
  const range = `${reviewed}..${main}`;
  return [
    `Architecture review needed for ${range}`,
    git(repository, 'log', '--first-parent', '--oneline', range),
    git(repository, 'diff', '--name-status', range),
  ].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('Pass the path to the separate Asrai.wiki checkout.');
  console.log(architectureStatus(root, resolve(process.argv[2])));
}
