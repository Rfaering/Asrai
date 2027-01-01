import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changes } from '../prose.mjs';
import { websitePullRequest, websitePush } from '../website-only.mjs';

test('only committed website files can shorten factory checks on PRs and ordinary main updates', t => {
  const dir = mkdtempSync(join(tmpdir(), 'asrai-website-ci-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    '-c', 'commit.gpgSign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  const blob = git('hash-object', '-w', '--stdin');
  const add = (path, mode = '100644') => git('update-index', '--add', '--cacheinfo', mode, blob, path);
  const remove = path => git('update-index', '--force-remove', path);
  const commit = (...parents) => git('commit-tree', git('write-tree'), '-m', 'test', ...parents.flatMap(p => ['-p', p]));
  add('README.md');
  add('website/site/old.svg');
  const base = commit();
  git('update-ref', 'HEAD', base);
  const push = after => ({ ref: 'refs/heads/main', before: base, after, forced: false });
  const pr = sha => ({ base: { sha: base }, head: { sha } });
  function verify(head, expected) {
    assert.equal(websitePullRequest(dir, base, pr(head), changes(dir, base, head)), expected);
    assert.equal(websitePush(dir, push(head), head), expected);
  }

  verify(commit(base), false);
  remove('website/site/old.svg');
  verify(commit(base), true);
  add('website/site/new.svg');
  for (const path of ['website/engine.json', 'website/site/preview-tools.mjs', 'website/test/guides.test.mjs',
    'website/README.md', 'website/package-lock.json']) add(path);
  const site = commit(base);
  verify(site, true);
  const diff = changes(dir, base, site);
  assert.equal(websitePullRequest(dir, base, { ...pr(site), base: { sha: site } }, diff), false);
  assert.equal(websitePullRequest(dir, base, pr(commit()), diff), false);
  assert.equal(websitePush(dir, push(site), base), false);
  for (const override of [{ forced: true }, { before: site }, { ref: 'refs/heads/other' }, { before: undefined }]) {
    assert.equal(websitePush(dir, { ...push(site), ...override }, site), false);
  }
  const range = commit(site);
  assert.equal(websitePush(dir, push(range), range), false);
  const merge = commit(base, site);
  assert.equal(websitePush(dir, push(merge), merge), false);

  for (const path of ['src/index.mjs', 'tests/new.test.mjs', '.github/workflows/website.yml',
    'factory/review.mjs', 'docs/reviews/interactive/verify.mjs', 'website-other/file', 'unknown']) {
    add(path);
    verify(commit(base), false);
    remove(path);
  }
  for (const mode of ['100755', '120000', '160000']) {
    git('update-index', '--add', '--cacheinfo', mode, mode === '160000' ? base : blob, 'website/special');
    verify(commit(base), false);
    remove('website/special');
  }
  remove('README.md');
  verify(commit(base), false); // Moving a root file into the site still changes both paths.
});

test('both lightweight jobs require explicit selection and successful review, with full website and acceptance gates', () => {
  const workflow = name => readFileSync(new URL('../../.github/workflows/' + name + '.yml', import.meta.url), 'utf8');
  const factory = workflow('factory');
  const [, foundation, oracle, review, acceptance] = factory.split(/^  (?:foundation|oracle|review-context|independent-acceptance):$/m);
  for (const job of [foundation, oracle]) {
    assert.ok(job.includes("needs.review-context.result == 'success' && (needs.review-context.outputs.website == 'true' || (github.event_name == 'pull_request' && needs.review-context.outputs.prose == 'true'))"));
  }
  assert.match(foundation, /- run: npm run check\n      - name: Preview/);
  assert.match(foundation, /Preview the proposed engine queue\s+if: .*steps.lightweight.outcome != 'success'/);
  assert.match(foundation, /- run: npm test\n        if: steps.lightweight.outcome != 'success'/);
  for (const step of oracle.split('      - ').slice(2)) assert.match(step, /steps.lightweight.outcome != 'success'/);
  assert.match(review, /website: .*steps.context.outputs.website/);
  assert.match(review, /git checkout --detach HEAD\^1\s+if .*factory\/website-only.mjs/);
  assert.doesNotMatch(acceptance, /lightweight|outputs.website/);
  assert.match(acceptance, /npm run acceptance:verify/);
  assert.match(acceptance, /node factory\/ci-accept.mjs/);
  assert.match(workflow('website'), /'website\/\*\*'[\s\S]+Build and verify homepage[\s\S]+npm test --prefix website/);
});
