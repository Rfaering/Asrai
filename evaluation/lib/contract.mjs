import { json } from './io.mjs';
import { generatedChecks } from './properties.mjs';
import { normalizeModel } from './compare.mjs';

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

export async function readFrameCases() {
  const cases = await json('fixtures/animation/cases.json');
  if (!Array.isArray(cases) || !cases.length) throw new Error('Animation suite needs authored cases.');
  const ids = new Set();
  for (const { id, source, baselineSource, model, samples } of cases) {
    if (typeof id !== 'string' || !id || ids.has(id) || typeof source !== 'string' || !source ||
        typeof baselineSource !== 'string' || !baselineSource || !Array.isArray(samples) || !samples.length) {
      throw new Error(`Invalid animation fixture ${id}.`);
    }
    ids.add(id);
    const nodeIds = new Set(normalizeModel(model).nodes.map((node) => node.id));
    for (const { timestampMs, activeNodes } of samples) {
      if (!Number.isSafeInteger(timestampMs) || timestampMs < 0 || !Array.isArray(activeNodes) ||
          new Set(activeNodes).size !== activeNodes.length || activeNodes.some((nodeId) => !nodeIds.has(nodeId))) {
        throw new Error(`Invalid frame expectation in ${id} at ${timestampMs} ms.`);
      }
    }
  }
  return cases;
}
