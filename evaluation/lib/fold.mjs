import { isDeepStrictEqual as equal } from 'node:util';
import { pathPaint } from './paths.mjs';
import { traceAnswer } from './trace.mjs';
import { comparePreview } from './preview-paint.mjs';

// Only the drawing changes. Retain the original indices even for identical
// visible endpoints. Never search this graph for answers about reachability.
export function projection(model, folded) {
  const hidden = new Map();
  const subgraphs = [];
  for (const group of model.subgraphs) {
    if (folded.includes(group.id)) {
      for (const id of group.nodeIds) hidden.set(id, group);
    } else subgraphs.push(group);
  }
  const visible = id => hidden.get(id)?.id ?? id;
  const nodes = new Map();
  for (const node of model.nodes) {
    const group = hidden.get(node.id);
    nodes.set(visible(node.id), group ? { id: group.id, label: group.label, shape: 'rect' } : node);
  }
  const edges = [], edgeIndices = [];
  model.edges.forEach((edge, index) => {
    const source = visible(edge.source), target = visible(edge.target);
    if (source === target && hidden.has(edge.source)) return;
    edges.push({ ...edge, source, target });
    edgeIndices.push(index);
  });
  return { visible, edgeIndices, drawing: { ...model, nodes: [...nodes.values()], edges, subgraphs } };
}

// The ordinary themed export permits optional ports. In these two viewer
// examples every directed arrow must keep its actual port and attached tip.
export function foldMarkerFailures(drawing) {
  return drawing.edges.flatMap(({ trace }, i) => {
    const failures = [];
    if (trace?.start !== 'port') failures.push('fold source port missing or displaced: ' + i);
    if (trace?.end !== 'arrow') failures.push('fold arrowhead missing or displaced: ' + i);
    return failures;
  });
}

export function stableBoxes(scene, rest, folded) {
  if (scene.width !== rest.width || scene.height !== rest.height) return false;
  const fixed = (a, b) => a.every(box => equal(box, b.find(other => other.id === box.id)));
  if (!fixed(scene.subgraphs ?? [], rest.subgraphs)) return false;
  return scene.nodes.every(node => {
    if (!folded.includes(node.id)) return fixed([node], rest.nodes);
    const frame = rest.subgraphs.find(group => group.id === node.id);
    return node.width >= 96 && node.height >= 56 && node.height <= 68 &&
      node.x >= frame.x && node.y >= frame.y &&
      node.x + node.width <= frame.x + frame.width && node.y + node.height <= frame.y + frame.height;
  });
}

// A group pin shows only its boundary. No traversal from a synthetic vertex.
function boundary(model, id) {
  const members = model.subgraphs.find(g => g.id === id).nodeIds;
  const incoming = [], outgoing = [];
  const roles = model.edges.map(({ source, target }) => {
    if (members.includes(source) === members.includes(target)) return null;
    if (members.includes(source)) { outgoing.push(target); return 'out'; }
    incoming.push(source);
    return 'in';
  });
  return { target: id, roles, incoming, outgoing };
}

export async function exerciseFold({ page, read, inspect, model, rest, expected, reduced, requireMatch }) {
  const { group, queries, scheme, elapsedMs, member, alsoFold } = expected;
  const fold = id => ({ type: 'fold', id });
  const expand = id => ({ type: 'expand', id });
  const one = [group];
  const controls = new Map();
  const proxies = new Map();
  async function check(events, folded, { paths = null, trace = null, groupPin = null, paint } = {}, ms = elapsedMs) {
    const { visible, edgeIndices, drawing } = projection(model, folded);
    const actual = await read(events, ms);
    requireMatch(equal(actual.folded, folded) && equal(actual.edgeIndices, edgeIndices) &&
      equal(actual.targets, drawing.nodes.map(n => n.id)), 'wrong folds, visible targets or original edge positions');
    requireMatch(equal(actual.paths, paths) && equal(actual.trace, trace) && actual.groupPin === groupPin,
      'fold changed original answer or pin');
    const problems = await inspect(actual, drawing, !paint && scheme);
    requireMatch(!problems.length, 'fold drawing: ' + problems.join(', '));
    requireMatch(actual.scene.edges.every((edge, i) => edge.source === drawing.edges[i].source &&
      edge.target === drawing.edges[i].target), 'visible edge order differs');
    requireMatch(stableBoxes(actual.scene, rest.scene, folded), 'fold moved a box or resized the canvas');
    for (const id of folded) {
      const box = actual.scene.nodes.find(node => node.id === id);
      if (!proxies.has(id)) proxies.set(id, box);
      requireMatch(equal(proxies.get(id), box), 'another fold moved ' + id);
    }
    const key = folded.join(',');
    const control = controls.get(key);
    if (!control) {
      if (paint) throw new Error('Missing fold control');
      if (!folded.length) requireMatch(equal(rest.scene, actual.scene) && rest.svg === actual.svg, 'rest changed');
      controls.set(key, actual);
    } else if (!paint) {
      requireMatch(equal(actual, control), 'clearing changed fold state or drawing');
    } else {
      requireMatch(equal(actual.scene, control.scene), 'selection changed projected layout');
      const phase = ms % 2000;
      const failure = await page.evaluate(comparePreview, {
        rest: control.svg, svg: actual.svg, scheme, target: visible(paint.target), endpoint: visible(paint.endpoint),
        incoming: paint.incoming.map(visible), outgoing: paint.outgoing.map(visible),
        roles: edgeIndices.map(i => paint.roles[i]),
        progress: !reduced && phase <= 1600 ? phase / 1600 : undefined,
      });
      requireMatch(!failure, 'fold paint: ' + failure);
    }
    return actual;
  }

  await check([], []);
  await check([fold(group)], one);
  if (alsoFold) {
    await check([fold(alsoFold)], [alsoFold]);
    await check([fold(group), fold(alsoFold)], [group, alsoFold]);
    await check([fold(alsoFold), fold(group)], [group, alsoFold]);
  }
  const pin = id => [{ type: 'click', id }, { type: 'view', direction: 'both' }];
  const select = selected => ({ type: 'route', selected });
  const members = model.subgraphs.find(g => g.id === group).nodeIds;
  const visibleEnds = q => !members.includes(q.anchor) && !members.includes(q.endpoint);
  let example;
  for (const query of queries) {
    const events = [...pin(query.anchor), { type: 'paths' }, { type: 'enter', id: query.endpoint }];
    const state = selected => {
      const paths = { ...query, locked: true, selected };
      return { paths, paint: pathPaint(model, paths) };
    };
    const before = await check(events, [], state(null));
    const together = [...events, fold(group)];
    const all = await check(together, one, state(null));
    if (visibleEnds(query)) {
      requireMatch(equal(all, await check([fold(group), ...events], one, state(null))), 'search changed after folding');
    }
    if (!example) {
      example = all;
      requireMatch(equal(all, await check(together, one, state(null))), 'unstable folded replay');
      await check([...together, { type: 'canvas' }], one);
    }
    requireMatch(equal(before, await check([...together, expand(group)], [], state(null))), 'All not restored');
    if (query.routes.length < 2) continue;
    const choice = query.routes.length;
    const chosen = [...events, select(choice)];
    const original = await check(chosen, [], state(choice));
    const folded = [...chosen, fold(group)];
    const saved = await check(folded, one, state(choice));
    await check(folded, one, state(choice), 1800);
    requireMatch(equal(original, await check([...folded, expand(group)], [], state(choice))), 'lost choice on expansion');
    const changed = [...together, select(1)];
    await check(changed, one, state(1), 400);
    requireMatch(equal(saved, await check([...changed, select(choice)], one, state(choice))), 'choice depends on fold order');
    if (alsoFold) {
      const both = [...folded, fold(alsoFold)];
      await check(both, [group, alsoFold], state(choice));
      requireMatch(equal(saved, await check([...both, expand(alsoFold)], one, state(choice))), 'expanded the wrong group');
      const other = [...both, expand(group)];
      await check(other, [alsoFold], state(choice));
      requireMatch(equal(original, await check([...other, expand(alsoFold)], [], state(choice))), 'two folds lost choice');
    }
  }
  if (member) {
    const events = pin(member.anchor);
    const paint = traceAnswer(model, member.anchor, 'both', member);
    const state = { paint: { ...paint, target: member.anchor }, trace: paint.trace };
    const before = await check(events, [], state);
    await check([...events, fold(group)], one, state);
    requireMatch(equal(before, await check([...events, fold(group), expand(group)], [], state)), 'member pin lost');
    const groupState = { groupPin: group, paint: boundary(model, group) };
    const pinned = [{ type: 'pinGroup', id: group }];
    const open = await check(pinned, [], groupState);
    const closed = await check([...pinned, fold(group)], one, groupState);
    requireMatch(equal(closed, await check([fold(group), ...pinned], one, groupState)), 'group pin changed');
    requireMatch(equal(open, await check([...pinned, fold(group), expand(group)], [], groupState)), 'group pin lost');
    await check([...pinned, fold(group), { type: 'escape' }], one);
  }
  return example;
}
