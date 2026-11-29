import { json } from './io.mjs';
import { generatedChecks } from './properties.mjs';

export const acceptedPath = 'specs/accepted.json';

export async function readBacklog() {
  const [{ capabilities }, accepted] = await Promise.all([
    json('specs/capabilities.json'), json(acceptedPath),
  ]);
  return { capabilities, accepted: new Set(accepted) };
}

export async function readCases(ids, seed) {
  return [...await json('fixtures/flowchart/cases.json'), ...generatedChecks(ids, seed)];
}
