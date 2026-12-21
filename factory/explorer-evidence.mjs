import { frameCaseId, operationFor } from '../evaluation/lib/operations.mjs';

export function explorerEvidence(report) {
  const capability = report.requestedCapability;
  const animation = report.suite === 'animation' && capability === null;
  const singleCapability = report.suite === undefined && /^(?:FC|XY)\d{3}$/.test(capability);
  if ((!animation && !singleCapability) || report.summary?.failed !== 0 || !Array.isArray(report.results)
    || report.results.some(({ outcome }) => outcome !== 'pass')) {
    throw new Error('Explorer evidence requires a passing report for one capability or the animation suite.');
  }
  const cases = new Map();
  for (const row of report.results) {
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
    const { operations } = cases.get(path);
    if (!frame || !operations.includes(operation)) operations.push(operation);
  }
  if (!cases.size) throw new Error('No related checks in the report.');
  return [...cases.values()];
}
