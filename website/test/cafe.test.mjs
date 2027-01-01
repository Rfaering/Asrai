import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browser, url, capture, controlClock, interceptRender } from '../browser-tools.mjs';

async function open(t, options = {}, setup) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, ...options });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  const advance = await setup?.(page);
  await page.goto(url);
  const viewer = page.locator('#viewer');
  return {
    page, viewer, advance,
    desk: viewer.locator('[data-target-id=desk]'),
    pickup: viewer.locator('[data-target-id=pickup]'),
    pulses: viewer.locator('circle[data-edge-source]'),
    status: () => viewer.getByRole('status').innerText(),
  };
}

test('the script-free café has the same 20 steps and readable scrolling width', async t => {
  const { page } = await open(t, { javaScriptEnabled: false, viewport: { width: 375, height: 700 } });
  const fallback = page.locator('#fallback');
  assert.equal(await fallback.locator('[data-node-id]').count(), 20);
  assert.equal(await fallback.locator('path[data-edge-source=desk][marker-end]').count(), 4);
  assert.ok(await fallback.evaluate(el => el.scrollWidth > el.clientWidth && document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.getByRole('button').count(), 0);
  await capture(page, 'cafe-static');
});

test('quiet hover and Tab, keyboard pin, trace and compare two routes with a shared tail', async t => {
  const { page, viewer, desk, pickup, pulses, status, advance } = await open(t, {}, controlClock);
  assert.equal(await viewer.locator('[data-target-id]').count(), 20);
  await capture(page, 'cafe');
  await desk.hover();
  const incoming = viewer.locator('path[data-edge-target=desk][marker-end*="incoming"]');
  assert.equal(await incoming.count(), 3);
  assert.equal(await viewer.locator('path[data-edge-source=desk][marker-end*="outgoing"]').count(), 4);
  assert.equal(await pulses.count(), 0);
  await page.mouse.move(0, 0);
  assert.equal(await incoming.count(), 0);
  for (let i = 0; i < 32 && !await desk.evaluate(el => el.matches(':focus')); i++) await page.keyboard.press('Tab');
  assert.ok(await desk.evaluate(el => el.matches(':focus-visible')));
  assert.equal(await incoming.count(), 3);
  assert.equal(await pulses.count(), 0);
  await page.keyboard.press('Enter');
  await advance(250);
  assert.match(await status(), /Order desk · 7 other nodes/);
  assert.equal(await pulses.count(), 7);
  const positions = () => pulses.evaluateAll(nodes => nodes.map(n => [n.getAttribute('cx'), n.getAttribute('cy')]));
  const before = await positions();
  await advance(450);
  assert.notDeepEqual(await positions(), before);
  await viewer.locator('[data-view=trace]').press('Enter');
  await viewer.locator('[data-view=downstream]').press('Enter');
  assert.match(await status(), /Downstream · Order desk · 12 other nodes/);
  await viewer.locator('[data-view=paths]').press('Enter');
  await pickup.hover();
  assert.match(await status(), /Preview · 2 paths/);
  assert.equal(await pulses.count(), 0);
  await pickup.click();
  assert.match(await status(), /^2 paths from Order desk to Pickup · All · 3 hops each/);
  assert.equal(await pulses.count(), 5);
  await capture(page, 'cafe-compare');
  for (const [route, branch] of [[1, 'bar'], [2, 'food']]) {
    await viewer.locator('[data-route="' + route + '"]').press('Enter');
    assert.deepEqual(await pulses.evaluateAll(nodes => nodes.map(n => n.dataset.edgeSource).sort()), [branch, 'desk', 'pack'].sort());
    assert.equal(await viewer.locator('circle[data-edge-source=pack][data-edge-target=pickup]').count(), 1);
    assert.equal(await viewer.locator('[data-completion-node-id]').count(), 0);
  }
  await page.keyboard.press('Escape');
  assert.match(await status(), /Downstream · Order desk · 12/);
  await page.keyboard.press('Escape');
  assert.equal(await desk.getAttribute('aria-pressed'), 'false');
});

test('touch, theme, zoom, reset and motion preference on a narrow phone', async t => {
  for (const width of [390, 320]) {
    const { page, viewer, desk, pulses, status } = await open(t, {
      viewport: { width, height: 820 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
    });
    const pane = viewer.locator('.viewport');
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.locator('.repository').evaluate(nav => {
      const brand = document.querySelector('.wordmark').getBoundingClientRect();
      return nav.getBoundingClientRect().left >= brand.right + 8 &&
        [...nav.children].every(link => link.offsetHeight <= 24);
    }));
    assert.ok(await pane.evaluate(el => el.scrollWidth > el.clientWidth));
    await desk.tap();
    assert.match(await status(), /7 other nodes/);
    assert.equal(await pulses.count(), 0);
    await page.locator('#theme').tap();
    assert.equal(await page.locator('#cafe').getAttribute('data-scheme'), 'light');
    await page.locator('#compare').tap();
    const fork = await viewer.locator('[data-target-id=bar]').boundingBox();
    assert.ok(fork.x > 0 && fork.x + fork.width < width);
    await viewer.locator('[data-route="2"]').tap();
    assert.match(await status(), /Path 2 · 3 hops/);
    assert.equal(await pulses.count(), 0);
    assert.ok(await pane.evaluate(el => el.scrollLeft > 0 && document.documentElement.scrollWidth <= innerWidth));
    assert.ok((await page.locator('#plus').boundingBox()).y < (await pane.boundingBox()).y);
    await capture(page, 'cafe-phone-' + width);
    await page.locator('#scale').tap();
    assert.ok(await pane.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.locator('#plus').tap();
    assert.ok(await pane.evaluate(el => el.scrollWidth > el.clientWidth));
    await page.locator('#clear').tap();
    assert.match(await status(), /Pin a node/);
  }
});

test('drafts dispose selected targets, recover from diagnostics and show static-only group arrows', async t => {
  const { page, viewer, desk, status } = await open(t, {}, page =>
    interceptRender(page, "if (request.source === 'invalid') await new Promise(resolve => window.release = resolve);"));
  await desk.click();
  assert.equal(await desk.getAttribute('aria-pressed'), 'true');
  await page.locator('#edit').click();
  const source = page.locator('#cafe-source');
  const original = await source.inputValue();
  await source.fill('invalid');
  assert.equal(await viewer.locator('svg').count(), 0);
  await source.fill(original.replace('Receipt', 'Bill'));
  await page.evaluate(() => window.release());
  assert.equal(await desk.getAttribute('aria-pressed'), 'false');
  assert.match(await status(), /Pin a node/);
  await page.locator('#theme').click();
  assert.equal(await viewer.getByRole('button', { name: 'Bill' }).count(), 1);
  await source.fill('<svg onload=window.ran=true>');
  assert.equal(await viewer.locator('svg').count(), 0);
  assert.equal(await page.evaluate(() => window.ran), undefined);
  await page.getByRole('button', { name: /Line 1/ }).click();
  assert.equal(await source.evaluate(el => el.matches(':focus')), true);
  await source.fill('flowchart LR\nsubgraph orders\n bar[Barista]\nend\norders --> pickup[Pickup]');
  assert.equal(await viewer.locator('.static-draft svg').count(), 1);
  assert.match(await page.locator('#notice').innerText(), /Static preview/);
  await page.locator('#restore').click();
  assert.equal(await desk.count(), 1);
  assert.equal(await page.locator('#cafe-error').innerText(), '');
  await page.locator('#compare').click();
  assert.match(await status(), /2 paths from Order desk/);
});

test('guide navigation keeps the draft but detaches the viewer', async t => {
  const { page, desk, status } = await open(t);
  await page.locator('#edit').click();
  const source = page.locator('#cafe-source');
  await source.fill((await source.inputValue()).replace('Receipt', 'Bill'));
  await desk.click();
  await page.getByRole('link', { name: 'Guides' }).click();
  await page.locator('.tiles').waitFor();
  assert.equal(await desk.count(), 0);
  await page.goBack();
  await desk.waitFor();
  assert.match(await source.inputValue(), /Bill/);
  assert.match(await status(), /Pin a node/);
});

test('homepage and guides load the reviewed engine and viewer from the same pin', async t => {
  const page = await browser.newPage();
  t.after(() => page.close());
  const modules = new Map();
  page.on('response', r => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/Asrai/engine/')) modules.set(path.slice('/Asrai/engine/'.length), r);
  });
  const pin = JSON.parse(await readFile(new URL('../engine.json', import.meta.url), 'utf8'));
  assert.deepEqual(await (await page.request.get(url + 'engine.json')).json(), pin);
  assert.equal(pin.commit, '54c666bca37d4896c7cbb2eeb97601a3ddf77695');
  assert.equal(pin.report, 'https://github.com/Rfaering/Asrai/actions/runs/53191054458/job/164720564519');
  await page.goto(url);
  for (const spec of ['flowchart-core', 'paths']) {
    const href = 'https://github.com/Rfaering/Asrai/blob/' + pin.commit + '/specs/' + spec + '.md';
    assert.equal(await page.locator('a[href="' + href + '"]').count(), 1);
  }
  await page.goto(url + '#guides/styling');
  await page.locator('[data-target-id=mix]').waitFor();
  assert.ok(modules.has('index.mjs') && modules.has('viewer.mjs'));
  for (const [module, response] of modules) {
    const expected = execFileSync('git', ['show', pin.commit + ':src/' + module]);
    assert.deepEqual(await response.body(), expected, module);
  }
});
