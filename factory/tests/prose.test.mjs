import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changes, checkProse, proseOnly } from '../prose.mjs';

test('only a nonempty allowlist of ordinary prose can shorten CI', () => {
  const readme = { path: 'README.md', regular: true };
  assert.equal(proseOnly([readme, { path: 'docs/failures/README.md', regular: true }]), true);
  assert.equal(proseOnly([]), false);
  for (const path of [
    'docs/discoveries/sub/README.md', 'docs/discoveries/demo.mjs', 'docs/failures/example.html',
    'docs/reviews/interactive/README.md', 'docs/reviews/interactive/verify.mjs', 'docs/github-workflow.md',
    'docs/decisions/0001-foundation.md', 'AGENTS.md', 'specs/protocol.md', 'specs/accepted.json',
    'fixtures/flowchart/cases.json', 'evaluation/run.mjs', 'reference/cli.mjs', 'factory/review.mjs',
    '.github/workflows/factory.yml', 'src/index.mjs', 'tests/README.md', 'website/README.md',
    'unknown.md', 'README.md\nother', 'docs/discoveries/README.MD',
  ]) assert.equal(proseOnly([readme, { path, regular: true }]), false, path);
});

test('Git modes, both sides of renames, ancestry and committed Markdown control selection', t => {
  const dir = mkdtempSync(join(tmpdir(), 'asrai-prose-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    '-c', 'commit.gpgSign=false', ...args], { cwd: dir, windowsHide: true, stdio: 'pipe' }).toString().trim();
  const write = (path, text) => writeFileSync(join(dir, path), text);
  const commit = parent => git('commit-tree', git('write-tree'), '-m', 'test', ...(parent ? ['-p', parent] : []));
  git('init', '-q');
  mkdirSync(join(dir, 'docs/discoveries'), { recursive: true });
  write('README.md', 'Original');
  git('add', '.');
  const base = commit();
  const select = head => checkProse(dir, base, head, changes(dir, base, head));
  const study = 'docs/discoveries/mermaid-coverage.md';
  write('README.md', '[Study](' + study + '#links)');
  write(study, '[Home](../../README.md)\n~~~md\n[Sample](missing)\n~~~');
  git('add', '.');
  const docs = commit(base);
  write(study, 'unstaged [missing](target)');
  assert.deepEqual(select(docs), []);
  assert.equal(select(commit()), undefined, 'unrelated histories');
  assert.equal(select(base), undefined);
  assert.throws(() => changes(dir, base, '0'.repeat(40)));

  write(study, '[Bad](missing.md)\n~~~');
  git('add', '.');
  const problems = select(commit(base));
  assert.match(problems[0], /missing local link/);
  assert.match(problems[1], /unclosed code fence/);
  write(study, 'binary\0data');
  git('add', '.');
  assert.equal(select(commit(base)), undefined);

  git('read-tree', docs);
  git('update-index', '--chmod=+x', 'README.md');
  assert.equal(select(commit(base)), undefined, 'executable');
  const blob = git('rev-parse', docs + ':README.md');
  git('update-index', '--cacheinfo', '120000,' + blob + ',README.md');
  assert.equal(select(commit(base)), undefined, 'symlink');
  git('read-tree', base);
  git('update-index', '--force-remove', 'README.md');
  assert.equal(select(commit(base)), undefined, 'deletion');
  git('update-index', '--add', '--cacheinfo', '100644,' + git('rev-parse', base + ':README.md') + ',docs/failures/note.md');
  const renamed = commit(base);
  assert.deepEqual(changes(dir, base, renamed).map(file => file.path), ['README.md', 'docs/failures/note.md']);
  assert.equal(select(renamed), undefined);
  git('update-index', '--add', '--cacheinfo', '100644,' + blob + ',README.md');
  git('update-index', '--add', '--cacheinfo', '100644,' + blob + ',src/demo.mjs');
  assert.equal(select(commit(base)), undefined, 'mixed change');
});
