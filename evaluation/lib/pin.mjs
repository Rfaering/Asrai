import { isDeepStrictEqual as equal } from 'node:util';
import { comparePreview } from './preview-paint.mjs';

// Collect activations on the same trusted targets as quiet previews. A touch
// generates one click. The bridge never decides which selection should win.
function listen(ids) {
  document.querySelectorAll('[tabindex]').forEach((el, i) => {
    el.addEventListener('click', event => {
      window.events.push({ type: event.pointerType === 'touch' ? 'tap' : 'click', id: ids[i] });
    });
    el.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.repeat) window.events.push({ type: 'enter', id: ids[i] });
    });
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('[tabindex]')) window.events.push({ type: 'canvas' });
  });
}

export async function exercisePin({ page, points, read, inspect, rest, expected, model, reduced, requireMatch, reset }) {
  const { target, transfer, elapsedMs } = expected;
  const ids = model.nodes.map(n => n.id);
  await page.evaluate(listen, ids);
  const history = () => page.evaluate(() => window.events);
  const click = id => page.mouse.click(...points[id]);
  const press = key => page.keyboard.press(key);
  async function last(type, id) {
    const event = (await history()).at(-1);
    requireMatch(event?.type === type && event.id === id, 'missed ' + type + ' on ' + (id ?? 'canvas'));
  }

  // Time is relative to the most recent activation. Sample out of order so
  // a stateful renderer cannot get credit for playing a canned sequence.
  async function check(step, active, ms) {
    const events = await history();
    const result = await read(events, ms);
    if (!active) {
      requireMatch(result.svg === rest.svg, step + ': pin did not clear to rest');
      return;
    }
    const problems = await inspect(result);
    requireMatch(!problems.length, step + ': ' + problems.join(', '));
    const neighbors = active === target ? expected : {
      target: active, scheme: expected.scheme,
      incoming: model.edges.filter(e => e.target === active).map(e => e.source),
      outgoing: model.edges.filter(e => e.source === active).map(e => e.target),
    };
    const phase = ms === undefined ? null : ms % 2000;
    const progress = !reduced && phase !== null && phase <= 1600 ? phase / 1600 : undefined;
    const failure = await page.evaluate(comparePreview, { ...neighbors, rest: rest.svg, svg: result.svg, progress });
    requireMatch(!failure, step + ': ' + failure);
    return result;
  }

  await click(target);
  await last('click', target);
  const example = await check('pin', target, elapsedMs);
  for (const ms of [0, 1200, 400, 1600, 1800, 2000, 2350]) await check('pin at ' + ms, target, ms);
  requireMatch(equal(example, await read(await history(), elapsedMs)), 'pin replay changed');
  await page.mouse.move(...points[transfer]);
  await last('pointerenter', transfer);
  await check('ignore hover', target, 600);
  await press('Tab');
  await last('focus', ids[ids.indexOf(target) + 1]);
  await check('ignore focus', target, 900);
  await click(transfer);
  await last('click', transfer);
  await check('transfer', transfer, 0);
  await check('new flow', transfer, 700);
  await click(transfer);
  await last('click', transfer);
  await check('toggle');
  await click(target);
  await click(transfer);
  await click(target);
  await check('rapid return', target, 300);
  const blank = await page.evaluate(() => {
    const image = document.querySelector('img');
    const { left, top, right, bottom } = image.getBoundingClientRect();
    for (let y = top + 2; y < bottom; y += 8) {
      for (let x = left + 2; x < right; x += 8) {
        if (document.elementFromPoint(x, y) === image) return [x, y];
      }
    }
  });
  requireMatch(blank, 'no empty canvas for clearing');
  await page.mouse.click(...blank);
  await last('canvas');
  await check('canvas');

  // Tab to the target from rest, then move focus away while pinned.
  await page.reload();
  await reset();
  await page.evaluate(listen, ids);
  for (let i = 0; i <= ids.indexOf(target); i++) await press('Tab');
  await last('focus', target);
  await check('quiet keyboard focus', target);
  await press('Enter');
  await last('enter', target);
  requireMatch(equal(example, await check('Enter', target, elapsedMs)), 'keyboard differs from click');
  await press('Tab');
  await check('keyboard pin survives blur', target, 1000);
  const next = ids[ids.indexOf(target) + 1];
  await press('Enter');
  await last('enter', next);
  await check('keyboard transfer', next, 400);
  await press('Enter');
  await last('enter', next);
  await check('keyboard toggle');
  await press('Enter');
  await press('Escape');
  await last('escape');
  await check('Escape');

  // Send actual touchscreen input without changing the shared desktop context.
  const touch = await page.context().newCDPSession(page);
  async function tap(id) {
    const [x, y] = points[id];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await last('tap', id);
  }
  try {
    await tap(target);
    requireMatch(equal(example, await check('tap', target, elapsedMs)), 'touch differs from click');
    await tap(transfer);
    await check('touch transfer', transfer, 500);
    await tap(transfer);
    await check('touch toggle');
  } finally { await touch.detach(); }
  await page.mouse.move(1, 1);
  await page.mouse.move(...points[target]);
  await last('pointerenter', target);
  await check('quiet hover resumes', target);
  return example;
}
