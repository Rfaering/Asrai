const checkOperations = new Map([
  ['validate', 'validate'],
  ['parse', 'parse'],
  ['layout', 'layout'],
  ['render', 'render'],
  ['security', 'render'],
  ['determinism', 'render'],
  ['benchmark', 'render'],
]);

export const productOperations = new Set(checkOperations.values());
export const operationFor = (checkOperation) => checkOperation === 'renderFrame' ? checkOperation : checkOperations.get(checkOperation);
export const checksFor = (checks, operation) => checks.filter((check) =>
  operation === undefined || operationFor(check.operation) === operation);

export const frameCaseId = (caseId, timestampMs) => `frame-${caseId}-${timestampMs}ms`;
