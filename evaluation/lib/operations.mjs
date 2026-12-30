const checkOperations = new Map([
  ['validate', 'validate'],
  ['parse', 'parse'],
  ['layout', 'layout'],
  ['render', 'render'],
  ['preview', 'preview'],
  ['security', 'render'],
  ['determinism', 'render'],
  ['benchmark', 'render'],
]);

export const productOperations = new Set(checkOperations.values());
export const operationFor = (checkOperation) => checkOperations.get(checkOperation);
export const checksFor = (checks, operation) => checks.filter((check) =>
  operation === undefined || (operation === 'renderFrame' ? check.operation === operation : operationFor(check.operation) === operation));

export const frameCaseId = (caseId, timestampMs) => `frame-${caseId}-${timestampMs}ms`;
