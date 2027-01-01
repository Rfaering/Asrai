import { isDeepStrictEqual as equal } from 'node:util';
import { exerciseFold } from './fold.mjs';
import { exercisePin } from './pin.mjs';
import { exercisePaths } from './paths.mjs';
import { exerciseTrace } from './trace.mjs';
import { comparePreview } from './preview-paint.mjs';

class Mismatch extends Error {}
function requireMatch(ok, reason) {
  if (!ok) throw new Mismatch(reason);
}

// Trusted host transports raw browser events. No candidate JS, graph traversal,
// selection policy or painting runs in this page.
async function install({ scene, targets, labels }) {
  const scale = Math.min(1, 1200 / scene.width, 900 / scene.height);
  const surface = document.createElement('div');
  surface.style.cssText = 'position:relative;transform-origin:top left;transform:scale(' + scale + ')';
  const image = document.createElement('img');
  surface.append(image);
  document.body.append(surface);
  window.events = [];
  for (const id of targets) {
    const { x, y, width, height } = scene.nodes.find(node => node.id === id);
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;width:' + width + 'px;height:' + height + 'px';
    el.tabIndex = 0;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', labels[id]);
    for (const type of ['pointerenter', 'pointerleave', 'focus', 'blur']) {
      el.addEventListener(type, () => window.events.push({ type, id }));
    }
    surface.append(el);
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') window.events.push({ type: 'escape' });
  });
  return Object.fromEntries(scene.nodes.map(({ id, x, y, width, height }) =>
    [id, [8 + (x + width / 2) * scale, 8 + (y + height / 2) * scale]]));
}

export async function exercisePreview({ browser, model, rest, expected, request, inspect }) {
  const { target, transfer, scheme, sample } = expected;
  const ids = model.nodes.map(n => n.id);
  const labels = Object.fromEntries(model.nodes.map(n => [n.id, n.label]));
  const seen = new Map();
  let example;
  for (const reducedMotion of [false, true]) {
    const page = await browser.page();
    try {
      await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference', colorScheme: scheme });
      const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
      requireMatch(reduced === reducedMotion, 'motion setting differs');
      const operation = sample === 'fold' ? 'previewFold'
        : sample === 'paths' ? 'previewPaths'
        : sample === 'trace' ? 'previewTrace' : sample === 'pin' ? 'previewPin' : 'preview';
      const read = async (events, elapsedMs, method = operation) => {
        const time = operation === 'preview' ? {} : { elapsedMs: elapsedMs ?? 0 };
        const actual = await request(method, { events, reducedMotion: reduced, colorScheme: scheme, ...time });
        requireMatch(actual?.status === 'ok', method + ' returned ' + actual?.status);
        requireMatch(typeof actual.svg === 'string', 'no preview SVG');
        if (sample !== 'fold') {
          requireMatch(equal(actual.targets, ids), 'keyboard targets differ from source order');
          requireMatch(equal(actual.scene, rest.scene), 'preview changed scene');
        }
        return actual;
      };
      if (sample === 'fold') {
        const result = await exerciseFold({ page, read, inspect, rest, expected, model, reduced, requireMatch });
        if (!reduced) example = result;
        continue;
      }
      const initial = await read([]);
      requireMatch(initial.svg === rest.svg, 'preview changed initial appearance');
      if (sample === 'paths') {
        requireMatch(initial.paths === null && initial.trace === null, 'unexpected selection at rest');
        const result = await exercisePaths({ page, read, inspect, rest, expected, model, reduced, requireMatch });
        if (!reduced) example = result;
        continue;
      }
      if (sample === 'trace') {
        requireMatch(initial.trace === null, 'unexpected trace at rest');
        const result = await exerciseTrace({ page, read, inspect, rest, expected, model, reduced, requireMatch });
        if (!reduced) example = result;
        continue;
      }
      await page.mouse.move(1, 1);
      const reset = () => page.evaluate(install, { scene: rest.scene, targets: initial.targets, labels });
      const points = await reset();
      const show = svg => page.evaluate(async text => {
        const image = document.querySelector('img');
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
        await image.decode();
      }, svg);
      await show(initial.svg);
      if (sample === 'pin') {
        const result = await exercisePin({ page, points, read, inspect, rest, expected, model,
          reduced, requireMatch, reset });
        if (!reduced) example = result;
        continue;
      }
      async function check(step, last, active) {
        const events = await page.evaluate(() => window.events);
        requireMatch(equal(events.at(-1), last), step + ': input missed intended target');
        const result = await read(events);
        if (!active) requireMatch(result.svg === rest.svg, step + ': failed to restore exact SVG');
        else if (seen.has(active)) {
          requireMatch(equal(seen.get(active), result), step + ': stale or inconsistent preview');
        } else {
          const problems = await inspect(result);
          requireMatch(!problems.length, step + ': ' + problems.join(', '));
          const neighbors = active === target ? expected : {
            target: active, scheme,
            incoming: model.edges.filter(e => e.target === active).map(e => e.source),
            outgoing: model.edges.filter(e => e.source === active).map(e => e.target),
          };
          const failure = await page.evaluate(comparePreview, { ...neighbors, rest: rest.svg, svg: result.svg });
          requireMatch(!failure, step + ': ' + failure);
          seen.set(active, result);
        }
        await show(result.svg);
        if (sample === step) {
          requireMatch(equal(result, await read(events)), 'preview is not deterministic');
          if (!reduced) example = result;
        }
      }
      const hover = id => page.mouse.move(...points[id]);
      const leave = () => page.mouse.move(1, 1);
      const press = key => page.keyboard.press(key);
      await hover(target);
      await check('hover', { type: 'pointerenter', id: target }, target);
      await leave();
      await check('leave', { type: 'pointerleave', id: target });
      await hover(target);
      await hover(transfer);
      await check('transfer', { type: 'pointerenter', id: transfer }, transfer);
      await hover(target);
      await hover(transfer);
      await hover(target);
      await check('rapid return', { type: 'pointerenter', id: target }, target);
      await press('Escape');
      await check('pointer Escape', { type: 'escape' });
      await leave();
      for (let i = 0; i <= ids.indexOf(target); i++) await press('Tab');
      await check('keyboard', { type: 'focus', id: target }, target);
      await press('Escape');
      await check('keyboard Escape', { type: 'escape' });
      await press('Tab');
      const next = ids[ids.indexOf(target) + 1];
      await check('next', { type: 'focus', id: next }, next);
      await hover(target);
      await check('pointer took over', { type: 'pointerenter', id: target }, target);
      await leave();
      await check('no focus revival', { type: 'pointerleave', id: target });
      await hover(transfer);
      await press('Shift+Tab');
      await check('keyboard took over', { type: 'focus', id: target }, target);
      await page.evaluate(() => document.activeElement.blur());
      await check('no hover revival', { type: 'blur', id: target });
      await leave();
      await press('Tab');
      await hover(transfer);
      await press('Shift+Tab');
      await leave();
      await check('older pointer left', { type: 'pointerleave', id: transfer }, target);
      await page.evaluate(() => document.activeElement.blur());
      await check('blur', { type: 'blur', id: target });
      await page.evaluate(() => document.querySelectorAll('[tabindex]')[0].focus());
      await hover(ids[0]);
      await page.evaluate(() => document.activeElement.blur());
      await check('older focus blurred', { type: 'blur', id: ids[0] }, ids[0]);
      await leave();
      await check('final leave', { type: 'pointerleave', id: ids[0] });
    } finally { await page.close(); }
  }
  return example;
}

export async function runPreview(fixture, { request, inspect, browser }) {
  const study = fixture.checks.find(c => c.operation === 'preview');
  if (!study) throw new Error('No preview exercise for ' + fixture.id);
  const model = fixture.checks.find(c => c.operation === 'render').expected.model;
  const row = { caseId: fixture.id, capability: study.capability, operation: 'preview', failures: [], metrics: {} };
  try {
    const readStatic = async () => ({
      parse: await request('parse'), layout: await request('layout'),
      render: await request('render', { colorScheme: study.expected.scheme }),
    });
    const before = await readStatic();
    requireMatch(!Object.values(before).some(result => result?.status === 'unimplemented'), 'unimplemented');
    requireMatch(before.parse?.status === 'ok' && equal(before.parse.model, model), 'source graph differs');
    const rest = before.render;
    requireMatch(rest?.status === 'ok' && typeof rest.svg === 'string' &&
      before.layout?.status === 'ok' && equal(before.layout.scene, rest.scene), 'static scene differs');
    const failures = await inspect(rest, model);
    requireMatch(!failures.length, 'static drawing: ' + failures.join(', '));
    const result = await exercisePreview({
      browser: await browser(), rest, model, expected: study.expected, request, inspect: (actual, drawing = model, scheme) => inspect(actual, drawing, scheme),
    });
    requireMatch(equal(before, await readStatic()), 'preview changed static output');
    row.outcome = 'pass';
    return { result, checks: [row] };
  } catch (error) {
    row.outcome = error instanceof Mismatch ? 'fail' : 'unavailable';
    row.failures.push(error.message);
    return { error: error.message, checks: [row] };
  }
}
