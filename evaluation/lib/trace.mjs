import { isDeepStrictEqual as equal } from 'node:util';
import { comparePreview } from './preview-paint.mjs';

// Each direction has its own authored answer, independent of product traversal.
// A shortcut from an ancestor to a descendant belongs to neither walk.
export function traceAnswer(model, anchor, direction, { upstream, downstream }) {
  const before = new Set(direction === 'downstream' ? [] : upstream);
  const after = new Set(direction === 'upstream' ? [] : downstream);
  const nodes = model.nodes.map(n => n.id).filter(id => before.has(id) || after.has(id));
  const edges = [], roles = [];
  for (const [index, { source, target }] of model.edges.entries()) {
    const incoming = direction !== 'downstream' && (target === anchor || before.has(target));
    const outgoing = direction !== 'upstream' && (source === anchor || after.has(source));
    if (incoming || outgoing) edges.push(index);
    // In a cycle keep the return arrow blue. Other shared arrows are orange.
    roles.push(incoming && (!outgoing || target === anchor) ? 'in' : outgoing ? 'out' : null);
  }
  return {
    trace: { anchor, direction, nodes, edges }, roles,
    incoming: [...before].filter(id => !after.has(id)), outgoing: [...after],
  };
}

export async function exerciseTrace({ page, read, inspect, rest, expected, model, reduced, requireMatch }) {
  const { target, scheme, anchors, elapsedMs } = expected;
  const events = [];
  const view = direction => events.push({ type: 'view', direction });
  const activate = (id, type = 'click') => events.push({ type, id });
  async function check(step, active, direction, ms = elapsedMs, quiet = false) {
    const actual = await read([...events], ms);
    const answer = direction ? traceAnswer(model, active, direction, anchors[active]) : null;
    requireMatch(equal(actual.trace, answer?.trace ?? null), step + ': wrong trace, order or multiplicity');
    if (!active) {
      requireMatch(actual.svg === rest.svg, step + ': expected exact resting SVG');
      return;
    }
    const problems = await inspect(actual);
    requireMatch(!problems.length, step + ': ' + problems.join(', '));
    const paint = answer ?? {
      incoming: model.edges.filter(e => e.target === active).map(e => e.source),
      outgoing: model.edges.filter(e => e.source === active).map(e => e.target),
    };
    const phase = ms % 2000;
    const progress = !quiet && !reduced && phase <= 1600 ? phase / 1600 : undefined;
    const failure = await page.evaluate(comparePreview, {
      ...paint, target: active, scheme, rest: rest.svg, svg: actual.svg, progress,
    });
    requireMatch(!failure, step + ': ' + failure);
    return actual;
  }

  activate(target, 'pointerenter');
  await check('hover', target, null, elapsedMs, true);
  activate(target);
  const focus = await check('pinned focus', target);
  view('both');
  const example = await check('both', target, 'both');
  requireMatch(equal(example, await read([...events], elapsedMs)), 'trace replay changed');
  const other = Object.keys(anchors).find(id => id !== target);
  activate(other, 'pointerenter');
  activate(other, 'focus');
  await check('pin survives hover and focus', target, 'both', 400);
  view('upstream');
  await check('upstream', target, 'upstream');
  view('downstream');
  const downstream = await check('downstream', target, 'downstream', 1200);
  await check('hold', target, 'downstream', 1800);
  view('focus');
  requireMatch(equal(focus, await check('back to Focus', target)), 'Focus changed after Trace');
  view('both');
  view('downstream');
  events.push({ type: 'escape' });
  await check('Escape');
  activate(target, 'focus');
  await check('quiet focus in Trace', target, null, elapsedMs, true);
  activate(target, 'enter');
  requireMatch(equal(downstream, await check('keyboard pin', target, 'downstream', 1200)), 'keyboard trace differs');
  for (const id of Object.keys(anchors)) {
    if (id === target) continue;
    activate(id, 'tap');
    await check('transfer to ' + id, id, 'downstream');
    view('upstream');
    await check('upstream of ' + id, id, 'upstream');
    view('both');
    await check('both directions at ' + id, id, 'both');
    view('downstream');
  }
  events.push({ type: 'canvas' });
  await check('canvas');
  activate(target);
  activate(target);
  await check('toggle');
  return example;
}
