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
export const operationFor = (checkOperation) => checkOperations.get(checkOperation);
export const checksFor = (checks, operation) => checks.filter((check) =>
  operation === undefined || operationFor(check.operation) === operation);
