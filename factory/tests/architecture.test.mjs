import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { architectureStatus } from '../architecture.mjs';

test('architecture review tracks only published checkpoints and merged changes', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'asrai-architecture-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  async function commit(file, content, message, ref) {
    await writeFile(join(cwd, file), content);
    git('add', file);
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--no-gpg-sign', '-qm', message);
    if (ref) git('update-ref', 'refs/remotes/origin/' + ref, 'HEAD');
    return git('rev-parse', 'HEAD');
  }
  const status = () => architectureStatus(cwd, cwd);
  const marker = sha => `<!-- asrai-reviewed-main: ${sha} -->`;
  const base = await commit('adapter', 'v1', 'initial', 'main');
  const merged = await commit('adapter', 'v2', 'new interface', 'main');
  const draft = await commit('adapter', 'v3', 'unpublished change');
  const publish = text => commit('Architecture.md', text, 'wiki', 'master');
  await publish(marker(base));
  await writeFile(join(cwd, 'Architecture.md'), marker(merged));
  assert.match(status(), /review needed[\s\S]+new interface[\s\S]+M\s+adapter/);
  assert.doesNotMatch(status(), /unpublished change/);
  await publish(marker(merged));
  assert.match(status(), /reviewed through/);
  await publish(marker(draft));
  assert.throws(status, /merge-base/);
  for (const invalid of ['missing', marker('bad'), marker(base) + '\n' + marker(merged), marker(merged) + '\n' + marker('bad')]) {
    await publish(invalid);
    assert.throws(status, /one reviewed main SHA/);
  }
});
