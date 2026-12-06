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
  for (const { id, capability, source, baselineSource, model, samples, diagnostic } of cases) {
    if (!/^[a-z0-9-]+$/.test(id ?? '') || ids.has(id) || !/^FC\d{3}$/.test(capability ?? '') ||
        typeof source !== 'string' || !source) {
      throw new Error(`Invalid animation fixture ${id}.`);
    }
    ids.add(id);
    if (diagnostic) {
      const { timestampMs, code, line, column } = diagnostic;
      if (samples !== undefined || !Number.isSafeInteger(timestampMs) || timestampMs < 0 ||
          code !== 'ASRAI_SYNTAX' || ![line, column].every((n) => Number.isSafeInteger(n) && n > 0)) {
        throw new Error(`Invalid animation diagnostic expectation in ${id}.`);
      }
      continue;
    }
    if (typeof baselineSource !== 'string' || !baselineSource || !Array.isArray(samples) || !samples.length) {
      throw new Error(`Missing render baseline or timestamps in ${id}.`);
    }
    const graph = normalizeModel(model);
    const nodeIds = new Set(graph.nodes.map((node) => node.id));
    for (const { timestampMs, activeNodes, completedNodes = [], marker } of samples) {
      if (!Number.isSafeInteger(timestampMs) || timestampMs < 0 || !Array.isArray(activeNodes) ||
          !Array.isArray(completedNodes)) {
        throw new Error(`Invalid frame expectation in ${id} at ${timestampMs} ms.`);
      }
      const states = [...activeNodes, ...completedNodes];
      if (new Set(states).size !== states.length || states.some((nodeId) => !nodeIds.has(nodeId))) {
        throw new Error(`Invalid node states in ${id} at ${timestampMs} ms.`);
      }
      if (marker && (!Number.isFinite(marker.progress) || marker.progress < 0 || marker.progress >= 1 ||
          graph.edges.filter((edge) => edge.directed && edge.source === marker.source && edge.target === marker.target).length !== 1)) {
        throw new Error(`Invalid marker expectation in ${id} at ${timestampMs} ms.`);
      }
    }
  }
  return cases;
}
