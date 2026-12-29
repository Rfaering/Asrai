import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkPages, readPages } from '../wiki.mjs';

const sha = 'a'.repeat(40);
const marker = '<!-- asrai-reviewed-main: ' + sha + ' -->';
const book = new Map([
  ['Home', '[Overview](Architecture)'],
  ['Architecture', marker + '\n```text\n## Update for [example](Missing)\n```'],
  ['_Sidebar', '[Start](Home) [Overview](https://github.com/Rfaering/Asrai/wiki/Architecture)'],
]);

test('check navigation, update headings and the unique checkpoint outside examples', () => {
  assert.equal(checkPages(book), sha);
  const edit = (page, body) => () => checkPages(new Map(book).set(page, body));
  assert.throws(edit('Home', '[Next](Missing#topic)'), /missing page Missing/);
  assert.throws(edit('Home', '[Next](https://github.com/Rfaering/Asrai/wiki/Gone)'), /missing page Gone/);
  assert.throws(edit('_Sidebar', '[Overview](Architecture)'), /sidebar link to Home/);
  assert.throws(edit('Home', '## Update for [abcd123](Architecture) · 2026-12-29'), /update heading/);
  assert.throws(edit('Home', '### 2026-12-29 Layout'), /update heading/);
  const commit = '[1cd4184](https://github.com/Rfaering/Asrai/commit/1cd418481fce9b2083aba38ac025340a97f07546)';
  assert.throws(edit('Home', '**Decisions guide · ' + commit + '**'), /update heading/);
  assert.doesNotThrow(edit('Home', 'See the example at ' + commit + '.'));
  assert.throws(edit('Home', '```text'), /unclosed/);
  assert.throws(edit('Home', marker), /checkpoint/);
  assert.throws(edit('Architecture', marker + '\n' + marker), /one reviewed main/);
});

test('a local correction cannot hide a missing published chapter', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'asrai-book-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const git = (...args) => execFileSync('git', args, { cwd, windowsHide: true });
  git('init', '-q');
  for (const [name, body] of book) writeFileSync(join(cwd, name + '.md'), body);
  git('add', 'Home.md', 'Architecture.md');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--no-gpg-sign', '-qm', 'publish');
  git('update-ref', 'refs/remotes/origin/master', 'HEAD');
  assert.equal(checkPages(readPages(cwd, false)), sha);
  assert.throws(() => checkPages(readPages(cwd, true)), /Missing _Sidebar/);
});
