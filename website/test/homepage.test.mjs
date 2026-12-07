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

test('Play and replay render the exact midpoint, activation and completion from the pinned engine', async t => {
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
  await page.addInitScript(() => {
    // Drive the browser's real playback loop at exact times independent of display refresh.
    let time = 0;
    let callback;
    performance.now = () => time;
    window.requestAnimationFrame = next => { callback = next; };
    window.advancePlaybackTo = timestamp => {
      if (!callback) throw new Error('No frame scheduled');
      time = timestamp;
      const frame = callback;
      callback = undefined;
      frame(time);
    };
  });
  await page.goto(url);
  const declaredPin = JSON.parse(await readFile(new URL('../engine.json', import.meta.url), 'utf8'));
  const servedPin = await (await page.request.get(new URL('engine.json', url).href)).json();
  assert.deepEqual(servedPin, declaredPin);
  assert.equal(await page.getByRole('link', { name: 'Animation extension' }).getAttribute('href'),
    `https://github.com/Rfaering/Asrai/blob/${declaredPin.commit}/specs/animation-storyboard.md`);
  assert.ok(engineModules.has('index.mjs'), 'the page imported the engine from its own build');
  for (const [module, response] of engineModules) {
    const expected = execFileSync('git', ['show', `${declaredPin.commit}:src/${module}`]);
    assert.deepEqual(await response.body(), expected, module);
  }
  await assertStatic(page);
  assert.equal(await page.locator('#progress').getAttribute('value'), '0');
  await capture(page, 'homepage');

  const issue = page.locator('[data-node-id="issue"] [data-node-shape]');
  const review = page.locator('[data-node-id="review"] [data-node-shape]');
  const staticReviewFill = await review.evaluate(shape => getComputedStyle(shape).fill);
  const marker = page.locator('[data-animation-marker]');
  const mergedCheck = page.locator('[data-completion-node-id="merged"]');
  const status = page.getByRole('status');
  let startSvg, finalSvg;

  for (const replay of [false, true]) {
    const advance = ms => page.evaluate(time => window.advancePlaybackTo(time), (replay ? 3000 : 0) + ms);
    const control = page.getByRole('button', { name: replay ? 'Replay' : 'Play', exact: true });
    await control.focus();
    await page.keyboard.press('Enter');
    await issue.and(page.locator('[fill="#fde68a"]')).waitFor();
    assert.equal(await page.locator('#progress').getAttribute('value'), '0');
    assert.equal(await marker.count(), 0);
    assert.equal(await mergedCheck.count(), 0);
    const start = await page.locator('#diagram').innerHTML();
    if (replay) assert.equal(start, startSvg);
    else startSvg = start;

    await advance(1000);
    await marker.waitFor();
    assert.equal(await page.locator('#progress').getAttribute('value'), '1000');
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
    assert.equal(await page.locator('#progress').getAttribute('value'), '2000');
    assert.equal(await status.textContent(), 'Review is active');
    assert.equal(await marker.count(), 0);
    assert.notEqual(await review.evaluate(shape => getComputedStyle(shape).fill), staticReviewFill);
    assert.equal(await mergedCheck.count(), 0);
    if (!replay) await capture(page, 'review-2000ms');

    await advance(2999);
    assert.equal(await mergedCheck.count(), 0);
    await advance(3000);
    await page.getByRole('button', { name: 'Replay', exact: true }).waitFor();
    assert.equal(await page.locator('#progress').getAttribute('value'), '3000');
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
    new MutationObserver(() => window.sampledTimes.push(progress.value))
      .observe(progress, { attributes: true, attributeFilter: ['value'] });
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Replay', exact: true }).waitFor({ timeout: 8000 });
  assert.ok(await page.locator('[data-completion-node-id="merged"]').isVisible());
  assert.equal(await page.locator('#progress').getAttribute('value'), '3000');
  const sampledTimes = await page.evaluate(() => window.sampledTimes);
  assert.ok(sampledTimes.includes(3000));
  assert.ok(sampledTimes.every(time => time % 1000 === 0), sampledTimes.join(', '));
});
