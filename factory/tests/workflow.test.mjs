import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { json, root } from '../../evaluation/lib/io.mjs';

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
