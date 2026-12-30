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

export async function authoredCases() {
  return [...await json('fixtures/flowchart/cases.json'), ...await json('fixtures/xy/cases.json')];
}

export async function readCases(ids, seed) {
  const cases = await authoredCases();
  // A selected successor replaces exactly one historical rejection on the same input.
  // Keep the rejection live for every earlier capability and accepted-only run.
  const replaced = new Set();
  for (const fixture of cases) {
    if (!fixture.graph) continue;
    const { supersedes, graph, projection = graph, checks } = fixture;
    if (supersedes && ids.has(checks[0].capability)) replaced.add(supersedes);
    for (const { operation, expected } of checks) {
      if (operation === 'parse') expected.model = graph;
      if (operation === 'layout' || operation === 'render') {
        expected.model = projection;
        expected.inspectFlow = true;
      }
    }
  }
  // A browser exercise starts from the same sealed graph and static checks.
  for (const fixture of cases) {
    const preview = fixture.checks.find(c=>c.operation === 'preview')?.expected;
    if (!preview) continue;
    const base = cases.find(f=>f.id === preview.control);
    if (!base?.graph || fixture.source !== base.source) throw new Error('Invalid preview control: ' + fixture.id);
    fixture.nodeStudy = {...base.nodeStudy,scheme:preview.scheme};
    fixture.routes = base.routes;
    fixture.checks.find(c=>c.operation === 'render').expected = {model:base.graph,inspectFlow:true};
  }
  return [...cases.filter(({ id }) => !replaced.has(id)), ...generatedChecks(ids, seed)];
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
          !['ASRAI_SYNTAX', 'ASRAI_UNSUPPORTED'].includes(code) ||
          ![line, column].every((n) => Number.isSafeInteger(n) && n > 0)) {
        throw new Error(`Invalid animation diagnostic expectation in ${id}.`);
      }
      continue;
    }
    if (typeof baselineSource !== 'string' || !baselineSource || !Array.isArray(samples) || !samples.length) {
      throw new Error(`Missing render baseline or timestamps in ${id}.`);
    }
    const graph = normalizeModel(model);
    const nodeIds = new Set(graph.nodes.map((node) => node.id));
    const seenTimes = new Set();
    const uniqueEdge = ({ source, target }) => graph.edges.filter(edge =>
      edge.directed && edge.source === source && edge.target === target).length === 1;
    for (const { timestampMs, activeNodes, completedNodes = [], dash, marker, highlight, nodePaint, drawnChecks, sameAsTimestampMs } of samples) {
      if (!Number.isSafeInteger(timestampMs) || timestampMs < 0 || !Array.isArray(activeNodes) ||
          !Array.isArray(completedNodes)) {
        throw new Error(`Invalid frame expectation in ${id} at ${timestampMs} ms.`);
      }
      const states = [...activeNodes, ...completedNodes];
      if (new Set(states).size !== states.length || states.some((nodeId) => !nodeIds.has(nodeId))) {
        throw new Error(`Invalid node states in ${id} at ${timestampMs} ms.`);
      }
      if (dash && (!uniqueEdge(dash) || !Number.isFinite(dash.offset))) {
        throw new Error(`Invalid edge dash in ${id} at ${timestampMs} ms.`);
      }
      if (marker) {
        const { progress, handoff, routed } = marker;
        const validPosition = routed ? validRoute(routed) : handoff
          ? ['emerge', 'travel'].includes(handoff.phase) &&
            Number.isFinite(handoff.eased) && handoff.eased >= 0 && handoff.eased < 1 &&
            (handoff.phase !== 'emerge' || handoff.eased > 0)
          : Number.isFinite(progress) && progress >= 0 && progress < 1;
        if ([progress, handoff, routed].filter(value => value !== undefined).length !== 1 ||
            !validPosition || !uniqueEdge(marker)) throw new Error(`Invalid marker expectation in ${id} at ${timestampMs} ms.`);
      }
      if (highlight != null && (!uniqueEdge(highlight) || !['green', 'amber'].includes(highlight.accent) ||
          marker && (marker.source !== highlight.source || marker.target !== highlight.target || marker.progress !== undefined))) {
        throw new Error(`Invalid route highlight in ${id} at ${timestampMs} ms.`);
      }
      if (nodePaint !== undefined && (!isRecord(nodePaint) || Object.entries(nodePaint).some(([nodeId, paint]) =>
        !nodeIds.has(nodeId) || activeNodes.includes(nodeId) || !isRecord(paint) ||
        ![paint.fill, paint.stroke].every(color => typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color))))) {
        throw new Error(`Invalid sampled paint in ${id} at ${timestampMs} ms.`);
      }
      if (drawnChecks !== undefined && (!isRecord(drawnChecks) || Object.entries(drawnChecks).some(([nodeId, progress]) =>
        !nodeIds.has(nodeId) || states.includes(nodeId) || !Number.isFinite(progress) || progress <= 0 || progress > 1))) {
        throw new Error(`Invalid drawn check in ${id} at ${timestampMs} ms.`);
      }
      if (sameAsTimestampMs !== undefined && (!seenTimes.has(sameAsTimestampMs) || sameAsTimestampMs >= timestampMs)) {
        throw new Error(`Invalid hold expectation in ${id} at ${timestampMs} ms.`);
      }
      seenTimes.add(timestampMs);
    }
  }
  return cases;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validRoute({ points, center, radius }) {
  const pair = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
  return pair(center) && Number.isFinite(radius) && radius >= 0.05 && radius <= 3.75 &&
    Array.isArray(points) && points.length >= 2 && points.every(pair) &&
    points.slice(1).every(([x, y], i) => (x === points[i][0]) !== (y === points[i][1]));
}
