// After reference:install and reference:browser, run node --test tests/viewer.browser.mjs.
// Keep this browser check separate from the dependency-free npm test suite.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const { chromium } = createRequire(new URL('../reference/package.json', import.meta.url))('playwright');

test('real pointer and keyboard input share stable named targets until detach', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.route('**/*', async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><main></main>' });
    if (!/^\/src\/[\w-]+\.mjs$/.test(pathname)) return route.abort();
    const body = await readFile(new URL(`..${pathname}`, import.meta.url));
    return route.fulfill({ contentType: 'text/javascript', body });
  });
  await page.goto('http://viewer.test/');
  const view = await page.evaluateHandle(async () => {
    const { mountViewer } = await import('/src/viewer.mjs');
    const host = document.querySelector('main');
    const source = 'graph LR; b[Mix] --> a[Serve] --> c[Mix]';
    const { scene, detach } = mountViewer(host, { source, colorScheme: 'dark' });
    const root = host.lastElementChild.shadowRoot;
    const targets = [...root.querySelectorAll('[data-target-id]')];
    return { host, scene, root, targets, detach };
  });
  const targets = await view.evaluate(({ scene, root, targets }) => {
    const origin = root.querySelector('svg').getBoundingClientRect();
    return targets.map((target, i) => {
      const { left, top, width, height } = target.getBoundingClientRect();
      const node = scene.nodes[i];
      return {
        id: target.dataset.targetId, name: target.getAttribute('aria-label'),
        aligned: left - origin.left === node.x && top - origin.top === node.y &&
          width === node.width && height === node.height,
      };
    });
  });
  assert.deepEqual(targets, [
    { id: 'b', name: 'Mix', aligned: true },
    { id: 'a', name: 'Serve', aligned: true },
    { id: 'c', name: 'Mix', aligned: true },
  ]);
  const selected = () => view.evaluate(({ root }) =>
    root.querySelector('[data-node-shape][stroke-width="4"]')?.parentElement.dataset.nodeId);
  const keyboard = () => view.evaluate(({ root, targets }) => {
    const target = root.activeElement;
    const style = getComputedStyle(target);
    return targets.includes(target) && target.matches(':focus-visible') &&
      style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 && target.dataset.targetId;
  });
  await page.getByRole('img', { name: 'Serve' }).hover();
  assert.equal(await selected(), 'a');
  await page.keyboard.press('Escape');
  assert.equal(await selected(), undefined);
  await page.keyboard.press('Tab');
  assert.equal(await keyboard(), 'b');
  assert.equal(await selected(), 'b');
  await page.keyboard.press('Tab');
  assert.equal(await selected(), 'a');
  await page.mouse.move(0, 0);
  assert.equal(await selected(), 'a');
  await page.keyboard.press('Escape');
  assert.equal(await selected(), undefined);
  assert.equal(await keyboard(), 'a');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await selected(), 'b');
  assert.equal(await keyboard(), 'b');

  assert.ok(await view.evaluate(({ root, targets, host, detach }) => {
    const svg = root.querySelector('svg');
    detach();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    targets[2].dispatchEvent(new PointerEvent('pointerenter'));
    return !host.firstChild && root.querySelector('svg') === svg;
  }));
});
