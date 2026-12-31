import { isDeepStrictEqual as equal } from 'node:util';
import { comparePreview } from './preview-paint.mjs';

// The answer key supplies complete edge sequences, never a set of lit nodes.
// Two parallel lanes can have the same endpoints and different verdicts.
export function pathPaint(model, { anchor, endpoint, routes, selected }) {
  const edges = new Set(selected === null ? routes?.flat() : routes[selected - 1]);
  const outgoing = [];
  const roles = model.edges.map(({ target }, index) => {
    if (!edges.has(index)) return null;
    if (target !== endpoint) outgoing.push(target);
    return 'out';
  });
  return { target: anchor, endpoint, outgoing, incoming: [], roles };
}

export async function exercisePaths({ page, read, inspect, rest, expected, model, reduced, requireMatch }) {
  const { queries, scheme, elapsedMs } = expected;
  let example;
  for (const [index, query] of queries.entries()) {
    const { anchor, endpoint, routes } = query;
    const direction = ['both', 'downstream', 'upstream'][index % 3];
    const events = [{ type: 'click', id: anchor }, { type: 'view', direction: 'both' }];
    if (direction !== 'both') events.push({ type: 'view', direction });
    const send = (type, id) => events.push(id === undefined ? { type } : { type, id });
    const waiting = { anchor, endpoint: null, routes: [], locked: false, selected: null };
    const locked = { ...query, locked: true, selected: null };
    const trace = { ...await read([...events], elapsedMs, 'previewTrace'), paths: null };
    requireMatch(trace.trace?.anchor === anchor && trace.trace.direction === direction &&
      equal(trace, await read([...events], elapsedMs)), 'missing initial Trace');
    const check = async (step, state, ms = elapsedMs) => {
      const actual = await read([...events], ms);
      requireMatch(actual.trace === null && equal(actual.paths, state), step + ': wrong endpoint, routes or choice');
      const problems = await inspect(actual);
      requireMatch(!problems.length, step + ': ' + problems.join(', '));
      const phase = ms % 2000;
      const progress = state.locked && !reduced && phase <= 1600 ? phase / 1600 : undefined;
      const failure = await page.evaluate(comparePreview, {
        ...pathPaint(model, state), scheme, rest: rest.svg, svg: actual.svg, progress,
      });
      requireMatch(!failure, step + ': ' + failure);
      return actual;
    };

    send('paths');
    if (!index) {
      await check('choose endpoint', waiting);
      send('pointerenter', endpoint);
      await check('hover', { ...locked, locked: false });
      send('pointerleave', endpoint);
      await check('leave', waiting);
      send('focus', endpoint);
      await check('keyboard preview', { ...locked, locked: false });
      send('blur', endpoint);
      await check('blur', waiting);
      send('escape');
      requireMatch(equal(trace, await read([...events], elapsedMs)), 'Escape while choosing lost the pin');
      send('paths');
    }
    send(index ? 'tap' : 'click', endpoint);
    const all = await check('lock', locked);
    if (!index) {
      example = all;
      requireMatch(equal(example, await read([...events], elapsedMs)), 'path replay changed');
      send('pointerenter', anchor);
      send('focus', anchor);
      await check('locked during preview', locked, 400);
      await check('hold', locked, 1800);
    }
    if (routes?.length) {
      // Visit every ordinary choice and both ends of the exact-limit case.
      const choices = routes.length <= 4 ? routes.map((_, i) => i + 1) : [1, routes.length];
      for (const selected of choices) {
        events.push({ type: 'route', selected });
        await check('route ' + selected, { ...locked, selected }, 1200);
      }
      events.push({ type: 'route', selected: null });
      requireMatch(equal(all, await check('All', locked)), 'All changed');
      // Escape directly from a numbered route must not stop at All.
      events.push({ type: 'route', selected: routes.length });
      await check('before Escape', { ...locked, selected: routes.length });
    } else {
      const retry = queries.find(q => q.anchor === anchor && q.routes?.length);
      send('enter', retry.endpoint);
      await check('replace endpoint', { ...retry, selected: null, locked: true });
    }
    send('escape');
    requireMatch(equal(trace, await read([...events], elapsedMs)), 'Escape did not restore the anchor and direction');
    if (!index) {
      send('paths');
      send('enter', endpoint);
      requireMatch(equal(all, await check('keyboard lock', locked)), 'keyboard lock differs');
      const other = queries.find(q => q.anchor === anchor && q.endpoint !== endpoint && q.routes?.length);
      if (routes?.length && other) {
        events.push({ type: 'route', selected: routes.length });
        await check('before transfer', { ...locked, selected: routes.length });
        send('tap', other.endpoint);
        await check('new endpoint starts in All', { ...other, selected: null, locked: true });
      }
    }
    send(index ? 'escape' : 'canvas');
    const cleared = await read([...events], elapsedMs);
    requireMatch(cleared.paths === null && cleared.trace === null && cleared.svg === rest.svg,
      index ? 'second Escape did not clear' : 'canvas did not clear');
  }
  return example;
}
