import { isDeepStrictEqual } from 'node:util';
const compareId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

function normalizeSubgraphs(subgraphs, nodeIds) {
  if (!Array.isArray(subgraphs)) throw new Error('invalid model subgraphs');
  const claimed = new Set();
  const normalized = subgraphs.map(({ id, label, parentId, nodeIds: members }) => {
    if (typeof id !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(id) || nodeIds.has(id) ||
        typeof label !== 'string' || !label.trim() || !Array.isArray(members)) throw new Error('invalid subgraph');
    for (const member of members) {
      if (!nodeIds.has(member) || claimed.has(member)) throw new Error('invalid subgraph membership');
      claimed.add(member);
    }
    return { id, label, parentId, nodeIds: [...members].sort() };
  }).sort(compareId);
  const byId = new Map(normalized.map((group) => [group.id, group]));
  if (byId.size !== normalized.length) throw new Error('duplicate subgraph id');
  const parents = new Set();
  for (const group of normalized) {
    if (group.parentId !== null) {
      if (!byId.has(group.parentId)) throw new Error('unknown parent subgraph');
      parents.add(group.parentId);
    }
  }
  for (const group of normalized) {
    if (!group.nodeIds.length && !parents.has(group.id)) throw new Error('empty subgraph');
    const ancestors = new Set([group.id]);
    for (let parentId = group.parentId; parentId !== null; parentId = byId.get(parentId).parentId) {
      if (ancestors.has(parentId)) throw new Error('subgraph nesting cycle');
      ancestors.add(parentId);
    }
  }
  return normalized;
}

export function normalizeModel(model) {
  if (model?.type === 'xychart') {
    if (model.orientation !== 'vertical' || !isDeepStrictEqual(model.domain, [0, 10]) ||
        !Array.isArray(model.bars) || model.bars.length !== 3 ||
        new Set(model.bars.map(bar => bar?.label)).size !== 3 ||
        model.bars.some(bar => typeof bar?.label !== 'string' || !/^[A-Za-z]+$/.test(bar.label) ||
          !Number.isInteger(bar.value) || bar.value <= 0 || bar.value >= 10)) throw new Error('invalid XY model');
    return model;
  }
  if (!model || model.type !== 'flowchart' || !['TB','BT','LR','RL'].includes(model.direction)) throw new Error('invalid model header');
  if (!Array.isArray(model.nodes) || !Array.isArray(model.edges)) throw new Error('model needs nodes and edges');
  const nodes = model.nodes.map(({ id, label, shape }) => {
    if (typeof id !== 'string' || typeof label !== 'string' || !['rect','rounded','diamond'].includes(shape)) throw new Error('invalid node');
    return { id, label, shape };
  }).sort(compareId);
  const ids = new Set(nodes.map(n => n.id));
  if (ids.size !== nodes.length) throw new Error('duplicate node id');
  const edges = model.edges.map(({ source, target, label, directed }) => {
    if (!ids.has(source) || !ids.has(target) || typeof label !== 'string' || typeof directed !== 'boolean') throw new Error('invalid edge');
    return { source, target, label, directed };
  }).sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b), 'en'));
  const subgraphs = normalizeSubgraphs(model.subgraphs === undefined ? [] : model.subgraphs, ids);
  return { type: 'flowchart', direction: model.direction, nodes, edges, ...(subgraphs.length ? { subgraphs } : {}) };
}
export function compareResponse(actual, check) {
  if (actual?.status === 'unimplemented') return ['unimplemented'];
  if (actual?.status !== 'ok') return ['invalid response status'];
  if (check.operation === 'validate') {
    const failures = [];
    if (actual.accepted !== check.expected.accepted) failures.push('syntax acceptance differs');
    if (!Array.isArray(actual.diagnostics)) failures.push('diagnostics must be an array');
    if (actual.accepted === true && actual.diagnostics?.length) failures.push('accepted validation must have no diagnostics');
    if (actual.accepted === true && actual.diagramType !== (check.expected.diagramType ?? 'flowchart')) failures.push('diagram type differs');
    if (actual.accepted === false && (!Array.isArray(actual.diagnostics) || !actual.diagnostics.length || actual.diagnostics.some(d => typeof d?.code !== 'string' || !d.code || d.severity !== 'error' || !Number.isInteger(d.line) || d.line < 1 || !Number.isInteger(d.column) || d.column < 1 || typeof d.message !== 'string' || !d.message))) failures.push('invalid structured diagnostic');
    if (check.expected.diagnosticCode && actual.diagnostics?.[0]?.code !== check.expected.diagnosticCode) failures.push('diagnostic code differs');
    if (check.expected.diagnosticLine && actual.diagnostics?.[0]?.line !== check.expected.diagnosticLine) failures.push('diagnostic line differs');
    if (check.expected.diagnosticToken && !actual.diagnostics?.[0]?.message?.includes?.(check.expected.diagnosticToken)) {
      failures.push('diagnostic should identify ' + check.expected.diagnosticToken);
    }
    if (check.expected.diagnosticColumn && actual.diagnostics?.[0]?.column !== check.expected.diagnosticColumn) failures.push('diagnostic column differs');
    return failures;
  }
  if (check.operation === 'parse') {
    // Extension cases include optional fields and authored edge order. Do not discard either.
    if (check.expected.ordered) return isDeepStrictEqual(actual.model, check.expected.model) ? [] : ['ordered semantic model differs'];
    try { return isDeepStrictEqual(normalizeModel(actual.model), normalizeModel(check.expected.model)) ? [] : ['semantic model differs']; }
    catch (error) { return [error.message]; }
  }
  return [];
}
