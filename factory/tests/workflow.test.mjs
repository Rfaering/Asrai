import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { json, root } from '../../evaluation/lib/io.mjs';
import { plan as select } from '../selection.mjs';

test('planning reads fetched main, respects priority and never issues a build packet', async t => {
  const cwd = await mkdtemp(resolve(tmpdir(), 'asrai-plan-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
  const plan = (repository, issue) => select(repository, issue, git('rev-parse', 'origin/main'));
  const save = (path, data) => writeFile(resolve(cwd, path), JSON.stringify(data));
  git('init', '-q');
  await mkdir(resolve(cwd, 'specs'));
  await mkdir(resolve(cwd, 'factory'));
  const capabilities = [1, 2, 3, 4].map(n => ({
    id: 'FC00' + n, priority: n, dependencies: n === 2 ? ['FC001'] : [],
    specification: n === 4 ? 'deferred' : 'specified',
    acceptanceCriteria: n === 4 ? [] : ['example:parse'],
  }));
  await save('specs/capabilities.json', { capabilities });
  await save('factory/github-issues.json', { issues: { FC001: 2, FC002: 3, FC003: 4, FC004: 5 } });
  async function publish(accepted) {
    await save('specs/accepted.json', accepted);
    git('add', 'specs', 'factory');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--no-gpg-sign', '-qm', 'main');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    return git('rev-parse', 'HEAD');
  }
  const main = await publish([]);
  await save('specs/accepted.json', ['FC001']);
  assert.deepEqual(plan(cwd), { main, action: 'engine', capability: 'FC001', issue: 2 });
  assert.deepEqual(plan(cwd, '2'), plan(cwd));
  assert.deepEqual(plan(cwd, '3').missing, ['FC001']);
  assert.equal(plan(cwd, '4').action, 'stop');
  assert.equal(plan(cwd, '5').stage, 'deferred');
  assert.throws(() => plan(cwd, '0'), /positive issue/);
  assert.throws(() => plan(cwd, '9007199254740993'), /safe integer/);
  const updated = await publish(['FC001', 'FC002', 'FC003']);
  assert.equal(plan(cwd, '2').stage, 'accepted');
  assert.deepEqual(plan(cwd), { main: updated, action: 'empty', remaining: [{ id: 'FC004', stage: 'deferred', missing: [] }] });
  assert.deepEqual(plan(cwd, '63'), { main: updated, action: 'inspect-issue', issue: 63 });
  // Give FC004 a queue prerequisite unrelated to the checks in its contract.
  capabilities[3].specification = 'specified';
  capabilities[3].acceptanceCriteria = ['example:parse'];
  capabilities[3].queueAfter = 'FC003';
  capabilities[1].queue = 'deferred';
  capabilities[0].queue = 'superseded';
  await save('specs/capabilities.json', { capabilities });
  await publish([]);
  assert.equal(plan(cwd).capability, 'FC003');
  assert.equal(plan(cwd, '2').stage, 'superseded');
  assert.equal(plan(cwd, '3').stage, 'deferred');
  assert.deepEqual(plan(cwd, '5').missing, ['FC003']);
  await publish(['FC003']);
  assert.equal(plan(cwd, '5').capability, 'FC004');
  await publish(['FC003','FC004']);
  assert.equal(plan(cwd).action, 'empty');
  await assert.rejects(readFile(resolve(cwd, '.factory/task.json')), { code: 'ENOENT' });
});

test('selection hands off one implementation and clears the packet when the queue empties', async t => {
  const checkout = await mkdtemp(resolve(tmpdir(), 'asrai-selection-'));
  t.after(() => rm(checkout, { recursive: true, force: true }));
  for (const path of ['factory', 'evaluation/lib', 'specs']) {
    await cp(resolve(root, path), resolve(checkout, path), { recursive: true });
  }
  const { capabilities } = await json('specs/capabilities.json');
  const first = capabilities.find(capability => capability.id === 'FC001');
  await writeFile(resolve(checkout, 'specs/capabilities.json'), JSON.stringify({ schemaVersion: 1, capabilities: [first] }));
  const accepted = resolve(checkout, 'specs/accepted.json');
  const taskPath = resolve(checkout, '.factory/task.json');
  const select = () => spawnSync(process.execPath, ['factory/cli.mjs', 'next'], {
    cwd: checkout, encoding: 'utf8', windowsHide: true,
  });

  await writeFile(accepted, '[]');
  const ready = select();
  assert.equal(ready.status, 0, ready.stderr);
  const task = JSON.parse(await readFile(taskPath, 'utf8'));
  assert.deepEqual(task, JSON.parse(ready.stdout));
  assert.equal(task.capability.id, first.id);
  assert.equal(task.skill, 'asrai-next');
  assert.equal(task.issue, 'https://github.com/Rfaering/Asrai/issues/2');

  await writeFile(accepted, JSON.stringify([first.id]));
  const empty = select();
  assert.equal(empty.status, 1, empty.stderr);
  assert.match(empty.stdout, /\/asrai-explore/);
  assert.match(empty.stdout, /\/asrai-spec/);
  await assert.rejects(readFile(taskPath), { code: 'ENOENT' });
});
