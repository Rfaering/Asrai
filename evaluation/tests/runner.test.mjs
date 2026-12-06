import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { evaluate, selectedIds } from '../run.mjs';
import { json } from '../lib/io.mjs';
import { readBacklog, readCases, readFrameCases } from '../lib/contract.mjs';
import { createEngine } from '../engine.mjs';
import { candidateDigest } from '../lib/process.mjs';

test('evaluation uses trusted fixtures, policy, generator and acceptance state', async (t) => {
  const candidate = await mkdtemp(resolve(tmpdir(), 'asrai-candidate-'));
  t.after(() => rm(candidate, { recursive: true, force: true }));
  for (const path of ['src', 'specs', 'fixtures/flowchart', 'evaluation/lib']) await mkdir(resolve(candidate, path), { recursive: true });
  await writeFile(resolve(candidate, 'specs/policy.json'), '{}');
  await writeFile(resolve(candidate, 'specs/accepted.json'), '[]');
  await writeFile(resolve(candidate, 'fixtures/flowchart/cases.json'), '[]');
  await writeFile(resolve(candidate, 'evaluation/lib/properties.mjs'), "throw new Error('unexpected candidate import');");
  await writeFile(resolve(candidate, 'src/adapter.mjs'), 'console.log(JSON.stringify({status:"unimplemented"}));');

  const policy = await json('specs/policy.json');
  const ids = selectedIds(await readBacklog(), 'FC001');
  const fixtures = await readCases(ids, policy.seed);
  const staticChecks = fixtures.flatMap(({ checks }) => checks.filter(({ capability }) => ids.has(capability)));
  const frameChecks = (await readFrameCases()).filter(({ capability }) => ids.has(capability))
    .reduce((count, { samples, diagnostic }) => count + (diagnostic ? 1 : samples.length), 0);
  const total = staticChecks.length + frameChecks;
  const report = await evaluate({ capability: 'FC001', candidate, output: resolve(candidate, 'out') });
  assert.deepEqual(report.summary, { total, passed: 0, failed: total });
  assert.ok(report.results.every(({ failures }) => failures.includes('unimplemented')));
  assert.match(report.candidateTreeSha256, /^[a-f0-9]{64}$/);
  assert.match(report.contractSha256, /^[a-f0-9]{64}$/);

  const fixture = fixtures.find(({ id }) => id === 'invalid-direction');
  const engine = createEngine(candidate);
  const phase = await engine.runPhase(fixture, 'validate', policy);
  assert.deepEqual(phase.checks.map(({ outcome, failures }) => ({ outcome, failures })),
    report.results.filter(({ caseId }) => caseId === fixture.id).map(({ outcome, failures }) => ({ outcome, failures })));
  assert.deepEqual((await engine.runPhase(fixture, 'parse', policy)).checks, []);

  await writeFile(resolve(candidate, 'src/adapter.mjs'), 'console.log("invalid transport");');
  const failed = await engine.runPhase(fixture, 'validate', policy);
  assert.equal(failed.checks[0].outcome, 'unavailable');
  assert.match(failed.error, /invalid JSON/);
  await engine.close();
});

test('candidate source boundary rejects directory aliases into another tree', async (t) => {
  const directory = await mkdtemp(resolve(tmpdir(), 'asrai-source-boundary-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const outside = resolve(directory, 'outside');
  const candidate = resolve(directory, 'candidate');
  await mkdir(outside);
  await mkdir(candidate);
  await writeFile(resolve(outside, 'adapter.mjs'), '');
  const alias = resolve(candidate, 'src');
  await symlink(outside, alias, 'junction');
  await assert.rejects(candidateDigest(candidate), /regular src directory/);
  await rm(alias);
  await mkdir(alias);
  await writeFile(resolve(alias, 'adapter.mjs'), '');
  await symlink(outside, resolve(alias, 'alias'), 'junction');
  await assert.rejects(candidateDigest(candidate), /Non-regular candidate source/);
});
