import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, root, options, writeJson } from './lib/io.mjs';
import { candidateDigest } from './lib/process.mjs';
import { readBacklog, readCases, readFrameCases } from './lib/contract.mjs';
import { contractDigest, verifyAcceptance } from './lib/integrity.mjs';
import { createEngine } from './engine.mjs';

export function selectedIds({ capabilities, accepted }, requested, milestone) {
  const byId = new Map(capabilities.map((capability) => [capability.id, capability]));
  const ids = new Set();
  function visit(id) {
    if (ids.has(id)) return;
    const capability = byId.get(id);
    if (!capability) throw new Error(`Unknown capability ${id}`);
    if (capability.specification !== 'specified') throw new Error(`Deferred capability ${id} has no acceptance contract`);
    ids.add(id);
    capability.dependencies.forEach(visit);
  }
  accepted.forEach(visit);
  if (requested) visit(requested);
  else capabilities.filter((capability) => capability.specification === 'specified' && capability.milestone === milestone)
    .forEach(({ id }) => visit(id));
  return ids;
}

export async function evaluate({ candidate = root, capability, suite, output = 'artifacts/evaluation' } = {}) {
  if (suite !== undefined && (suite !== 'animation' || capability)) {
    throw new Error('Use --suite animation without --capability.');
  }
  const [acceptance, backlog, policy, reference] = await Promise.all([
    verifyAcceptance(), readBacklog(), json('specs/policy.json'), json('reference/observations.json'),
  ]);
  const ids = selectedIds(backlog, capability, suite === 'animation' ? null : policy.milestone);
  const cases = await readCases(ids, policy.seed);
  const initialDigest = await candidateDigest(candidate);
  const engine = createEngine(candidate);
  const results = [];
  try {
    for (const fixture of cases) {
      const checks = fixture.checks.filter((check) => ids.has(check.capability));
      const phases = await engine.runCase({ ...fixture, checks }, policy);
      results.push(...Object.values(phases).flatMap((phase) => phase.checks));
    }
    for (const fixture of await readFrameCases()) {
      if (suite !== 'animation' && !ids.has(fixture.capability)) continue;
      const { caseId, samples } = await engine.runFrameCase(fixture, policy);
      results.push(...samples.map(({ result, ...sample }) => ({
        caseId, capability: fixture.capability, operation: 'renderFrame', ...sample,
      })));
    }
  } finally {
    await engine.close();
  }
  if (initialDigest !== await candidateDigest(candidate)) throw new Error('Candidate source changed during evaluation.');
  const contractSha256 = contractDigest(acceptance, backlog.accepted);
  if (contractSha256 !== contractDigest(await verifyAcceptance(), (await readBacklog()).accepted)) {
    throw new Error('Trusted contract changed during evaluation.');
  }
  if (!results.length) throw new Error('No executable acceptance checks selected.');
  const passed = results.filter(({ outcome }) => outcome === 'pass').length;
  const report = {
    schemaVersion: 1, requestedCapability: capability ?? null, capabilities: [...ids].sort(),
    ...(suite === undefined ? {} : { suite }),
    candidateTreeSha256: initialDigest, contractSha256,
    reference: { mermaid: reference.mermaid, lockSha256: reference.lockSha256, fixturesSha256: reference.fixturesSha256,
      xyFixturesSha256: reference.xyFixturesSha256, configSha256: reference.configSha256 },
    environment: { node: process.version, platform: process.platform, seed: policy.seed },
    summary: { total: results.length, passed, failed: results.length - passed }, results,
  };
  await writeJson(resolve(root, output, 'report.json'), report);
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = options(process.argv.slice(2));
  for (const key of Object.keys(opts)) if (!['candidate', 'capability', 'output', 'suite'].includes(key)) throw new Error(`Unknown option ${key}`);
  const report = await evaluate(opts);
  console.log(JSON.stringify(report.summary));
  console.log(`Report: ${resolve(root, opts.output ?? 'artifacts/evaluation', 'report.json')}`);
  process.exitCode = report.summary.failed ? 1 : 0;
}
