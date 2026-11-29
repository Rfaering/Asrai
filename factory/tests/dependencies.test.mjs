import test from 'node:test';
import assert from 'node:assert/strict';
import { dependencyErrors } from '../dependencies.mjs';

test('core modules cannot import presentation or candidate code', () => {
  for (const [path, source] of [
    ['factory/review.mjs', "import '../docs/reviews/interactive/phases.mjs';"],
    ['factory/review.mjs', "export { check } from '../docs/reviews/interactive/review.mjs';"],
    ['evaluation/engine.mjs', "await import('../docs/reviews/interactive/expectations.mjs');"],
    ['evaluation/run.mjs', "import { readBacklog } from '../factory/backlog.mjs';"],
    ['evaluation/run.mjs', "import '../src/adapter.mjs';"],
    ['src/adapter.mjs', "import '../evaluation/engine.mjs';"],
  ]) assert.equal(dependencyErrors(path, source).length, 1, path + ': ' + source);
  assert.deepEqual(dependencyErrors('factory/review.mjs', "import { operationFor } from '../evaluation/lib/operations.mjs';"), []);
  assert.deepEqual(dependencyErrors('evaluation/engine.mjs', "await import('../reference/browser.mjs');"), []);
});
