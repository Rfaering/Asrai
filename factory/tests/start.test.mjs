import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { root } from '../../evaluation/lib/io.mjs';

test('a saved checkout plans with current main code and instructions or stops without a plan', async t => {
  const dir = await mkdtemp(resolve(tmpdir(), 'asrai-start-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const upstream = resolve(dir, 'upstream');
  const saved = resolve(dir, 'saved');
  const options = { encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_ALLOW_PROTOCOL: 'file' } };
  const git = (cwd, ...args) => execFileSync('git', args, { ...options, cwd }).trim();
  const put = async (path, text) => {
    const file = resolve(upstream, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  };
  const publish = () => {
    git(upstream, 'add', '.');
    git(upstream, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--no-gpg-sign', '-qm', 'main');
    return git(upstream, 'rev-parse', 'HEAD');
  };
  const run = (...args) => spawnSync(process.execPath, ['factory/plan.mjs', ...args], { ...options, cwd: saved });
  const result = (...args) => {
    const runPlan = run(...args);
    assert.equal(runPlan.status, 0, runPlan.stderr);
    return JSON.parse(runPlan.stdout);
  };
  const blocked = (pattern, ...args) => {
    const failure = run(...args);
    assert.notEqual(failure.status, 0);
    assert.equal(failure.stdout, '');
    assert.match(failure.stderr, pattern);
  };
  git(dir, 'init', '-q', '-b', 'main', upstream);
  const source = file => readFile(resolve(root, 'factory', file), 'utf8');
  await put('factory/plan.mjs', 'throw Error("old launcher");');
  await put('factory/selection.mjs', 'throw Error("stale planner");');
  await put('factory/backlog.mjs', 'throw Error("stale selector");');
  await put('AGENTS.md', 'Old rules');
  await put('specs/accepted.json', '[]');
  const old = publish();
  git(dir, 'clone', '-q', upstream, saved);

  const selection = await source('selection.mjs');
  await put('factory/plan.mjs', await source('plan.mjs'));
  await put('factory/selection.mjs', selection);
  await put('factory/backlog.mjs', await source('backlog.mjs'));
  await put('specs/capabilities.json', JSON.stringify({ capabilities: ['FC001', 'FC002'].map((id, priority) =>
    ({ id, priority, specification: 'specified', dependencies: [], acceptanceCriteria: ['example:parse'] })) }));
  await put('specs/accepted.json', '["FC001"]');
  await put('factory/github-issues.json', '{"issues":{"FC001":2,"FC002":3}}');
  const workflow = JSON.stringify({ stages: { implement: { skill: 'asrai-next' }, spec: { skill: 'asrai-spec' } } });
  await put('factory/workflow.json', workflow);
  await put('AGENTS.md', 'Current rules');
  await put('docs/github-workflow.md', 'Current guide');
  await put('.agents/skills/asrai-next/SKILL.md', 'Current implementation');
  await put('.agents/skills/asrai-spec/SKILL.md', 'Current specification');
  const main = publish();
  // First invocation from a checkout predating the launcher. Pipe the trusted
  // blob as in the guide, without invoking the saved planning code.
  git(saved, 'fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main');
  const launcher = git(saved, 'show', 'refs/remotes/origin/main:factory/plan.mjs');
  const first = execFileSync(process.execPath, ['--input-type=module', '-'], { ...options, cwd: saved, input: launcher });
  assert.deepEqual(JSON.parse(first), { main, action: 'engine', capability: 'FC002', issue: 3, instructions: {
    'AGENTS.md': 'Current rules', 'docs/github-workflow.md': 'Current guide',
    '.agents/skills/asrai-next/SKILL.md': 'Current implementation', 'factory/workflow.json': workflow,
  } });
  assert.equal(git(saved, 'status', '--porcelain'), '');
  // Later invocations have the launcher but still have stale local rules and code.
  await writeFile(resolve(saved, 'factory/plan.mjs'), launcher);
  assert.equal(result('2').stage, 'accepted');
  assert.equal(result('153').action, 'inspect-issue');
  assert.equal(result('--spec').instructions['.agents/skills/asrai-spec/SKILL.md'], 'Current specification');
  blocked(/Usage/, 'bad');

  await put('AGENTS.md', 'Updated rules');
  await put('specs/accepted.json', '["FC001","FC002"]');
  const updated = publish();
  const again = result();
  assert.equal(again.main, updated);
  assert.equal(again.action, 'empty');
  assert.equal(again.instructions['AGENTS.md'], 'Updated rules');

  // Concurrent main movement after reading the pinned files must invalidate the result.
  await put('factory/selection.mjs', selection + "\nexecFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD']);");
  publish();
  blocked(/Main changed/);
  await put('factory/selection.mjs', selection);
  await put('AGENTS.md', '');
  publish();
  blocked(/Empty main instructions/);
  git(saved, 'remote', 'set-url', 'origin', resolve(dir, 'missing'));
  blocked(/fetch/);
  assert.equal(git(saved, 'rev-parse', 'HEAD'), old);
  assert.equal(git(saved, 'diff', '--name-only'), 'factory/plan.mjs');
  await assert.rejects(readFile(resolve(saved, '.factory/task.json')), { code: 'ENOENT' });
});
