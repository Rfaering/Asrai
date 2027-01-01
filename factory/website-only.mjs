import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changes } from './prose.mjs';

function websiteOnly(files) {
  return files.length > 0 && files.every(({ path, regular, removed }) =>
    (regular || removed) && path.startsWith('website/'));
}

// A website review kind alone can include files outside the site.
export function websitePullRequest(candidate, base, pr, files) {
  if (pr.base?.sha !== base || !websiteOnly(files)) return false;
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', base, pr.head.sha], { cwd: candidate, stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

// The workflow checks out the previous main revision and retains the pushed commit.
// Only optimize a single ordinary update. Never inspect just the last part of a range.
export function websitePush(root, event, sha) {
  if (event.ref !== 'refs/heads/main' || event.forced !== false ||
      event.after !== sha || !/^[a-f0-9]{40}$/.test(sha)) return false;
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
  try {
    const base = git('rev-parse', 'HEAD');
    if (event.before !== base || git('rev-list', '--parents', '-1', sha) !== sha + ' ' + base) return false;
    return websiteOnly(changes(root, base, sha));
  } catch {
    return false;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const website = websitePush(process.cwd(), event, process.env.GITHUB_SHA);
  appendFileSync(process.env.GITHUB_OUTPUT, 'website=' + website + '\n');
  console.log(website ? 'Website-only main update.' : 'Full checks selected.');
}
