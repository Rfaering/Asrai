import { operationFor } from '../evaluation/lib/operations.mjs';

export function explorerEvidence(report) {
  const capability = report.requestedCapability;
  if (!/^FC\d{3}$/.test(capability) || report.summary?.failed !== 0 || !Array.isArray(report.results)
    || report.results.some(({ outcome }) => outcome !== 'pass')) {
    throw new Error('Explorer evidence requires a passing report for one capability.');
  }
  const cases = new Map();
  for (const row of report.results.filter((row) => row.capability === capability)) {
    const { caseId, operation } = row;
    const phase = operationFor(operation);
    if (!/^[a-z0-9-]+$/.test(caseId) || !phase) throw new Error('Invalid explorer case or phase.');
    const path = `docs/reviews/${capability}/${caseId}-${phase}.png`;
    if (!cases.has(path)) cases.set(path, { caseId, phase, path, operations: [] });
    cases.get(path).operations.push(operation);
  }
  if (!cases.size) throw new Error('No related checks in the report.');
  return [...cases.values()];
}
