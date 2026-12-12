import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from '../preview.mjs';

let server, url, browser;

before(async () => {
  // Exercise the same relative URLs that a repository GitHub Pages site uses.
  ({ server, url } = await preview({ basePath: '/Asrai/' }));
  browser = await chromium.launch();
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    if (server) {
      server.close();
      await once(server, 'close');
    }
  }
});

async function capture(page, name) {
  const directory = process.env.WEBSITE_SCREENSHOTS;
  if (directory) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(directory, `${name}.png`), fullPage: true });
  }
}

async function assertStatic(page) {
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent().then(text => text.trim()), 'See how a process unfolds');
  const labels = await page.locator('#diagram [data-node-id] > text').allTextContents();
  assert.deepEqual(labels, ['Issue', 'Review', 'Merged']);
  const edges = await page.locator('#diagram path[data-edge-source][marker-end]').evaluateAll(paths =>
    paths.map(path => [path.dataset.edgeSource, path.dataset.edgeTarget]),
  );
  assert.deepEqual(edges, [['issue', 'review'], ['review', 'merged']]);
  assert.equal(await page.locator('[data-animation-marker], [data-completion-node-id]').count(), 0);
}

test('homepage loads a static, navigable example without JavaScript', async t => {
  const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  t.after(() => page.close());
  await page.goto(url);
  await assertStatic(page);
  assert.equal(await page.getByRole('button', { name: 'Play' }).isDisabled(), true);
  assert.equal(await page.locator('.examples button:enabled, #progress:enabled').count(), 0);
  assert.ok(await page.getByText('Playback needs JavaScript').isVisible());
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

test('Play is in view on arrival at short laptop and phone sizes', async t => {
  const page = await browser.newPage();
  t.after(() => page.close());
  for (const viewport of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 320, height: 568 }]) {
    await page.setViewportSize(viewport);
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    const play = page.getByRole('button', { name: 'Play', exact: true });
    const bounds = await play.boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height,
      `Play should fit within the initial viewport at ${viewport.width}×${viewport.height}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
});

async function controlClock(page) {
  await page.addInitScript(() => {
    let time = 0;
    let id = 0;
    const callbacks = new Map();
    performance.now = () => time;
    window.requestAnimationFrame = next => {
      callbacks.set(++id, next);
      return id;
    };
    window.cancelAnimationFrame = handle => callbacks.delete(handle);
    window.advancePlaybackTo = timestamp => {
      time = timestamp;
      const current = [...callbacks.values()];
      callbacks.clear();
      for (const frame of current) frame(time);
    };
  });
  return ms => page.evaluate(time => window.advancePlaybackTo(time), ms);
}

test('one verified engine serves both examples and preserves Simple steps playback and replay', async t => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  const errors = [];
  const engineModules = new Map();
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => errors.push(`${request.url()} failed`));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.url()} returned ${response.status()}`);
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/Asrai/engine/')) engineModules.set(path.slice('/Asrai/engine/'.length), response);
  });
  const advanceClock = await controlClock(page);
  await page.goto(url);
  const declaredPin = JSON.parse(await readFile(new URL('../engine.json', import.meta.url), 'utf8'));
  const servedPin = await (await page.request.get(new URL('engine.json', url).href)).json();
  assert.deepEqual(servedPin, declaredPin);
  assert.equal(declaredPin.commit, '4dd0b97cf8204d91afaac4aae7a3890b05d085c2');
  assert.equal(declaredPin.report, 'https://github.com/Rfaering/Asrai/actions/runs/48833926815/job/150155760630');
  for (const spec of ['flowchart-core', 'animation-handoffs']) {
    assert.equal(await page.locator(`a[href="https://github.com/Rfaering/Asrai/blob/${declaredPin.commit}/specs/${spec}.md"]`).count(), 1);
  }
  assert.equal(await page.getByRole('link', { name: 'Animation extension' }).getAttribute('href'),
    `https://github.com/Rfaering/Asrai/blob/${declaredPin.commit}/specs/animation-storyboard.md`);
  assert.ok(engineModules.has('index.mjs'), 'the page imported the engine from its own build');
  for (const [module, response] of engineModules) {
    const expected = execFileSync('git', ['show', `${declaredPin.commit}:src/${module}`]);
    assert.deepEqual(await response.body(), expected, module);
  }
  await assertStatic(page);
  assert.equal(await page.locator('#progress').inputValue(), '0');
  assert.equal(await page.getByRole('button', { name: 'Two handoffs' }).getAttribute('aria-pressed'), 'true');
  await capture(page, 'homepage');
  const staticReviewFill = await page.locator('[data-node-id="review"] rect').evaluate(shape => getComputedStyle(shape).fill);
  await page.getByRole('button', { name: 'Simple steps' }).press('Enter');
  assert.equal(await page.locator('#progress').getAttribute('max'), '3000');

  const issue = page.locator('[data-node-id="issue"] [data-node-shape]');
  const review = page.locator('[data-node-id="review"] [data-node-shape]');
  const marker = page.locator('[data-animation-marker]');
  const mergedCheck = page.locator('[data-completion-node-id="merged"]');
  const status = page.getByRole('status');
  let startSvg, finalSvg;

  for (const replay of [false, true]) {
    const advance = ms => advanceClock((replay ? 3000 : 0) + ms);
    const control = page.getByRole('button', { name: replay ? 'Replay' : 'Play', exact: true });
    await control.focus();
    await page.keyboard.press('Enter');
    await issue.and(page.locator('[fill="#fde68a"]')).waitFor();
    assert.equal(await page.locator('#progress').inputValue(), '0');
    assert.equal(await marker.count(), 0);
    assert.equal(await mergedCheck.count(), 0);
    const start = await page.locator('#diagram').innerHTML();
    if (replay) assert.equal(start, startSvg);
    else startSvg = start;

    await advance(1000);
    await marker.waitFor();
    assert.equal(await page.locator('#progress').inputValue(), '1000');
    const position = await marker.evaluate(circle => {
      const edge = document.querySelector('path[data-edge-source="issue"][data-edge-target="review"]');
      const { x, y } = edge.getPointAtLength(edge.getTotalLength() / 2);
      return { x, y, cx: circle.cx.baseVal.value, cy: circle.cy.baseVal.value };
    });
    assert.equal(position.cx, position.x);
    assert.equal(position.cy, position.y);
    assert.equal(await status.textContent(), 'Moving to Review');
    assert.equal(await review.evaluate(shape => getComputedStyle(shape).fill), staticReviewFill);
    if (!replay) await capture(page, 'marker-1000ms');

    await advance(1999);
    assert.equal(await review.evaluate(shape => getComputedStyle(shape).fill), staticReviewFill);
    assert.equal(await status.textContent(), 'Issue is complete');
    await advance(2000);
    await review.and(page.locator('[fill="#fde68a"]')).waitFor();
    assert.equal(await page.locator('#progress').inputValue(), '2000');
    assert.equal(await status.textContent(), 'Review is active');
    assert.equal(await marker.count(), 0);
    assert.notEqual(await review.evaluate(shape => getComputedStyle(shape).fill), staticReviewFill);
    assert.equal(await mergedCheck.count(), 0);
    if (!replay) await capture(page, 'review-2000ms');

    await advance(2999);
    assert.equal(await mergedCheck.count(), 0);
    await advance(3000);
    await page.getByRole('button', { name: 'Replay', exact: true }).waitFor();
    assert.equal(await page.locator('#progress').inputValue(), '3000');
    assert.equal(await status.textContent(), 'Workflow complete');
    assert.ok(await mergedCheck.isVisible());
    assert.equal(await mergedCheck.textContent(), '✓');
    const end = await page.locator('#diagram').innerHTML();
    if (replay) assert.equal(end, finalSvg);
    else finalSvg = end;
    assert.equal(await page.evaluate(() => document.activeElement.id), 'play');
  }
  await capture(page, 'merged-3000ms');
  assert.deepEqual(errors, []);
});

test('mobile playback finishes on the browser clock with reduced motion enabled', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  t.after(() => page.close());
  await page.goto(url);
  await assertStatic(page);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await capture(page, 'homepage-mobile');
  await page.evaluate(() => {
    const progress = document.querySelector('#progress');
    window.sampledTimes = [];
    new MutationObserver(() => window.sampledTimes.push(progress.valueAsNumber))
      .observe(progress, { attributes: true, attributeFilter: ['aria-valuetext'] });
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Replay', exact: true }).waitFor({ timeout: 12000 });
  assert.ok(await page.locator('[data-completion-node-id="merged"]').isVisible());
  assert.equal(await page.locator('#progress').inputValue(), '6200');
  const sampledTimes = await page.evaluate(() => window.sampledTimes);
  assert.deepEqual(sampledTimes, [0, 1000, 2000, 3000, 4000, 5000, 6000, 6200]);
  await page.getByRole('slider').press('ArrowLeft');
  assert.equal(await page.locator('#elapsed').textContent(), '6.199');
});

async function seek(page, ms) {
  await page.getByRole('slider').evaluate((input, value) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }, ms);
}

test('Two handoffs preserves intermediate paint, transfers and drawn checks across pauses and seeks', async t => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  const advance = await controlClock(page);
  await page.goto(url);
  const marker = page.locator('[data-animation-marker]');
  const check = id => page.locator(`path[data-completion-node-id="${id}"]`);
  const length = id => check(id).evaluate(path => path.getTotalLength());
  const paint = id => page.locator(`[data-node-id="${id}"] rect`).evaluate(shape => {
    const { fill, stroke } = getComputedStyle(shape);
    return { fill, stroke };
  });
  const diagram = page.locator('#diagram');
  const play = page.locator('#play');
  const progress = page.getByRole('slider');
  const status = page.getByRole('status');
  const press = () => play.press('Space');
  await advance(0);
  await assertStatic(page);
  await press();
  await advance(200);
  const idle = await paint('issue');
  await advance(425);
  const middle = await paint('issue');
  await capture(page, 'activating-425ms');
  await advance(650);
  const active = await paint('issue');
  for (const key of ['fill', 'stroke']) {
    assert.equal(new Set([idle[key], middle[key], active[key]]).size, 3, key);
  }
  await advance(850);
  assert.ok(await marker.evaluate(circle => circle.cx.baseVal.value < 112 && circle.r.baseVal.value > 0));
  await advance(1550);
  assert.ok(await marker.evaluate(circle => circle.cx.baseVal.value > 112 && circle.cx.baseVal.value < 160));
  assert.equal(await status.textContent(), 'Moving to Review');
  await advance(2320);
  assert.equal(await marker.count(), 0);
  assert.notDeepEqual(await paint('review'), idle);
  assert.equal(await check('issue').count(), 0);
  await advance(2610);
  const firstPartial = await length('issue');
  const firstFrame = await diagram.innerHTML();
  assert.equal(await check('issue').evaluate(path => getComputedStyle(path).fill), 'none');
  await capture(page, 'drawing-2610ms');
  await advance(3900);
  assert.ok(firstPartial > 0 && firstPartial < await length('issue'));
  assert.equal(await marker.getAttribute('data-edge-source'), 'review');
  assert.equal(await marker.getAttribute('data-edge-target'), 'merged');
  assert.equal(await status.textContent(), 'Moving to Merged');
  const secondFrame = await diagram.innerHTML();
  await capture(page, 'handoff-3900ms');
  await press();
  await advance(4900);
  assert.equal(await diagram.innerHTML(), secondFrame);
  assert.equal(await progress.inputValue(), '3900');
  assert.equal(await page.locator('#elapsed').textContent(), '3.900');
  assert.equal(await progress.getAttribute('aria-valuetext'), '3.9 of 6.2 seconds');
  await seek(page, 2610);
  assert.equal(await diagram.innerHTML(), firstFrame);
  await seek(page, 3899);
  await progress.press('ArrowRight');
  assert.equal(await diagram.innerHTML(), secondFrame);
  await press();
  await advance(5550);
  assert.equal(await marker.count(), 0);
  assert.equal(await check('review').count(), 0);
  await advance(6280);
  const lastPartial = await length('merged');
  assert.equal(await status.textContent(), 'Finishing merge');
  await advance(6490);
  assert.ok(lastPartial > 0 && lastPartial < await length('merged'));
  assert.equal(await diagram.locator('path[data-completion-node-id]').count(), 3);
  assert.equal(await status.textContent(), 'Workflow complete');
  const finalFrame = await diagram.innerHTML();
  await advance(7300);
  assert.equal(await progress.inputValue(), '6200');
  assert.equal(await diagram.innerHTML(), finalFrame);
  assert.ok(await page.getByRole('button', { name: 'Replay' }).isVisible());
  await capture(page, 'complete-6200ms');
  await press();
  await assertStatic(page);
  assert.equal(await progress.inputValue(), '0');
  await advance(7400);
  await press();
  assert.equal(await status.textContent(), 'Paused');
  assert.equal(await progress.inputValue(), '100');
});

// Hold or reject a real browser request without changing the shipped engine.
async function interceptFrame(page, body) {
  await page.route('**/engine/index.mjs', async route => {
    const response = await route.fetch();
    const source = (await response.text()).replace('export async function execute(', 'async function original(');
    await route.fulfill({ response, body: source + '\nexport async function execute(request) { ' + body + '\nreturn original(request); }' });
  });
}

test('switching examples invalidates an in-flight frame and restores the correct timeline', async t => {
  const page = await browser.newPage();
  t.after(() => page.close());
  const advance = await controlClock(page);
  await interceptFrame(page, 'if (request.timestampMs === 3900) await new Promise(resolve => window.release = resolve);');
  await page.goto(url);
  await page.locator('#play').press('Enter');
  await advance(3900);
  await page.getByRole('button', { name: 'Simple steps' }).press('Enter');
  await page.evaluate(() => window.release());
  assert.equal(await page.getByRole('slider').inputValue(), '0');
  assert.equal(await page.locator('#duration').textContent(), '3.000');
  assert.equal(await page.getByRole('status').textContent(), 'Issue is active');
  assert.equal(await page.locator('circle').count(), 0);
  await page.locator('#play').press('Enter');
  await advance(4900);
  assert.equal(await page.locator('circle').count(), 1);
  await page.getByRole('button', { name: 'Two handoffs' }).press('Enter');
  await advance(6000);
  await assertStatic(page);
  assert.equal(await page.getByRole('slider').getAttribute('max'), '6200');
  assert.equal(await page.locator('#duration').textContent(), '6.200');
  assert.equal(await page.getByRole('slider').inputValue(), '0');
});

test('a rejected frame stops playback with a static diagram and Play can retry', async t => {
  const page = await browser.newPage();
  t.after(() => page.close());
  const advance = await controlClock(page);
  await interceptFrame(page, 'if (request.timestampMs === 2000) return { status: "ok", accepted: false };');
  await page.goto(url);
  const play = page.locator('#play');
  await play.press('Enter');
  await advance(1550);
  await advance(2000);
  await advance(4000);
  await assertStatic(page);
  assert.match(await page.getByRole('status').textContent(), /Playback failed/);
  assert.equal(await page.getByRole('slider').inputValue(), '0');
  await play.press('Enter');
  await advance(7900);
  assert.equal(await page.getByRole('status').textContent(), 'Moving to Merged');
});
