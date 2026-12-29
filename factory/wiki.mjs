import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewedMain } from './architecture.mjs';

const wiki = 'https://github.com/Rfaering/Asrai/wiki/';
const published = 'refs/remotes/origin/master';

// The book uses top-level Markdown pages and inline links. Read the fetched
// tree directly for verification, even if a local fix is still uncommitted.
export function readPages(cwd, remote) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  const files = remote ? git('ls-tree', '--name-only', '-z', published).split('\0') : readdirSync(cwd);
  return new Map(files.filter(file => file.endsWith('.md')).map(file => [
    file.slice(0, -3),
    remote ? git('show', published + ':' + file) : readFileSync(join(cwd, file), 'utf8'),
  ]));
}

export function checkPages(pages) {
  for (const name of ['Home', 'Architecture', '_Sidebar']) {
    if (!pages.has(name)) throw new Error('Missing ' + name + '.md');
  }
  const revision = reviewedMain(pages.get('Architecture'));
  const sidebar = new Set();
  for (const [name, body] of pages) {
    if (name !== 'Architecture' && body.includes('asrai-reviewed-main:')) {
      throw new Error('Unexpected checkpoint in ' + name);
    }
    let fence;
    for (const line of body.split(/\r?\n/)) {
      if (fence) {
        if (line.trim() === fence) fence = undefined;
        continue;
      }
      fence = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
      if (fence) continue;
      const heading = /^ {0,3}#{1,6}\s+(?:update for\b|\d{4}-\d\d-\d\d\b|\[?[0-9a-f]{7,40}\b)/i;
      const commitTitle = /^ {0,3}\*\*.+·\s*\[[a-f0-9]{7,40}\]\([^)]+\)\*\*\s*$/i;
      if (heading.test(line) || commitTitle.test(line)) {
        throw new Error(name + ' has an update heading. Revise the explanation in place.');
      }
      for (const [, href] of line.matchAll(/(?<!!)\[[^\]]+\]\(([^)\s]+)\)/g)) {
        const path = href.split('#')[0];
        if (!path || (!path.startsWith(wiki) && /^[a-z]+:/i.test(path))) continue;
        const target = decodeURIComponent(path.replace(wiki, '').replace(/^\.\//, '')).replaceAll(' ', '-') || 'Home';
        if (!pages.has(target)) throw new Error(name + ' links to missing page ' + target);
        if (name === '_Sidebar') sidebar.add(target);
      }
    }
    if (fence) throw new Error(name + ' has an unclosed code block');
  }
  for (const name of pages.keys()) {
    if (!name.startsWith('_') && !sidebar.has(name)) throw new Error('Missing sidebar link to ' + name);
  }
  return revision;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , path, mode] = process.argv;
  if (!path || process.argv.length > 5 || (mode !== undefined && mode !== '--published')) {
    throw new Error('Usage: node factory/wiki.mjs <wiki-checkout> [--published]');
  }
  const pages = readPages(resolve(path), mode === '--published');
  console.log('Checked ' + pages.size + ' wiki files. Checkpoint ' + checkPages(pages));
}
