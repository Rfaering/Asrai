import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';

const prose = /^(?:README|docs\/(?:discoveries|failures)\/[a-zA-Z0-9][a-zA-Z0-9_-]*)\.md$/;

export function proseOnly(files) {
  return files.length > 0 && files.every(file => file.regular && prose.test(file.path));
}

function git(candidate, ...args) {
  return execFileSync('git', args, { cwd: candidate, windowsHide: true, stdio: 'pipe' });
}

// Keep both sides of renames visible to the review contract. Only the website
// selector also allows deletion of a regular, non-executable file.
export function changes(candidate, base, head) {
  const raw = git(candidate, 'diff', '--raw', '-z', '--no-renames', '--ignore-submodules=none', base, head);
  const fields = raw.toString().split('\0');
  if (fields.pop() !== '' || fields.length % 2) throw new Error('Incomplete Git diff');
  const files = [];
  for (let i = 0; i < fields.length; i += 2) {
    const [before, after, , , status] = fields[i].split(' ');
    const regular = after === '100644' &&
      ((before === ':000000' && status === 'A') || (before === ':100644' && status === 'M'));
    const removed = before === ':100644' && after === '000000' && status === 'D';
    files.push({ path: fields[i + 1], regular, removed });
  }
  return files;
}

function checkMarkdown(path, text, tree) {
  if (!text.trim()) return [path + ' is empty.'];
  const failures = [];
  let fence;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (fence) {
      if (fence.test(line)) fence = undefined;
      continue;
    }
    const opening = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (opening) {
      fence = new RegExp('^ {0,3}' + opening + '+\\s*$');
      continue;
    }
    for (const [, target] of line.matchAll(/\]\(([^\s()]+)\)/g)) {
      if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(target)) continue;
      let local;
      try {
        local = decodeURIComponent(target.split(/[?#]/)[0]);
      } catch {
        failures.push(path + ' line ' + (index + 1) + ' has an invalid local link.');
        continue;
      }
      const resolved = local.startsWith('/') ? local.slice(1) : posix.join(posix.dirname(path), local);
      if (!tree.has(resolved.replace(/\/$/, ''))) failures.push(path + ' line ' + (index + 1) + ' has a missing local link target.');
    }
  }
  if (fence) failures.push(path + ' has an unclosed code fence.');
  return failures;
}

// Inspect committed blobs and tree entries only. Never resolve a candidate
// link on the runner or send a request to a URL from a document.
export function checkProse(candidate, base, head, files) {
  if (!proseOnly(files)) return;
  const failures = [];
  try {
    git(candidate, 'merge-base', '--is-ancestor', base, head);
    const tree = new Set(git(candidate, 'ls-tree', '-rtz', '--name-only', head).toString().split('\0'));
    for (const { path } of files) {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(git(candidate, 'cat-file', 'blob', head + ':' + path));
      if (text.includes('\0')) return;
      failures.push(...checkMarkdown(path, text, tree));
    }
  } catch {
    // Diverged history, unavailable objects or ambiguous text require full CI.
    return;
  }
  return failures;
}
