import { frameCaseId, operationFor } from '../evaluation/lib/operations.mjs';
import { readCases, readFrameCases } from '../evaluation/lib/contract.mjs';
import { json } from '../evaluation/lib/io.mjs';

// Plan the same case/phase paths without launching the candidate or claiming a verdict.
export async function plannedEvidence(capability, accepted) {
  const ids = new Set([...accepted, capability]);
  const rows = [];
  for (const { id, checks } of await readCases(ids, (await json('specs/policy.json')).seed)) {
    for (const { operation, capability: owner, expected } of checks) {
      if (owner === capability) rows.push({ caseId: id, operation, capability,
        rendered: operation === 'preview' || (operation === 'render' && !!expected.model) });
    }
  }
  for (const fixture of await readFrameCases()) {
    if (fixture.capability !== capability) continue;
    for (const { timestampMs } of fixture.samples ?? [fixture.diagnostic]) {
      rows.push({ caseId: fixture.id, operation: 'renderFrame', timestampMs, capability, rendered: !!fixture.samples });
    }
  }
  return groupEvidence(rows, capability, false);
}

export function explorerEvidence(report) {
  const capability = report.requestedCapability;
  const animation = report.suite === 'animation' && capability === null;
  const singleCapability = report.suite === undefined && /^(?:FC|XY)\d{3}$/.test(capability);
  if ((!animation && !singleCapability) || report.summary?.failed !== 0 || !Array.isArray(report.results)
    || report.results.some(({ outcome }) => outcome !== 'pass')) {
    throw new Error('Explorer evidence requires a passing report for one capability or the animation suite.');
  }
  return groupEvidence(report.results, capability, animation);
}

function groupEvidence(rows, capability, animation) {
  const cases = new Map();
  for (const row of rows) {
    const { caseId, operation, timestampMs } = row;
    if (animation ? operation !== 'renderFrame' : row.capability !== capability) continue;
    const frame = operation === 'renderFrame';
    const phase = frame ? operation : operationFor(operation);
    if (typeof caseId !== 'string' || !/^[a-z0-9-]+$/.test(caseId) || !phase ||
        (frame && (!Number.isSafeInteger(timestampMs) || timestampMs < 0))) {
      throw new Error('Invalid explorer case or phase.');
    }
    const id = frame ? frameCaseId(caseId, timestampMs) : caseId;
    const path = `docs/reviews/${animation ? 'animation' : capability}/${id}-${phase}.png`;
    if (!cases.has(path)) cases.set(path, { caseId: id, phase, path, operations: [] });
    if (row.rendered) cases.get(path).rendered = true;
    const { operations } = cases.get(path);
    if (!frame || !operations.includes(operation)) operations.push(operation);
  }
  if (!cases.size) throw new Error('No related checks in the report.');
  return [...cases.values()];
}
