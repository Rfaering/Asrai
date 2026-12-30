// After reference:install and reference:browser, run node --test tests/viewer.browser.mjs.
// Keep this browser check separate from the dependency-free npm test suite.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const { chromium } = createRequire(new URL('../reference/package.json', import.meta.url))('playwright');

async function viewerPage(t, options) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage(options);
  await page.route('**/*', async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><main></main>' });
    if (!/^\/src\/[\w-]+\.mjs$/.test(pathname)) return route.abort();
    const body = await readFile(new URL(`..${pathname}`, import.meta.url));
    return route.fulfill({ contentType: 'text/javascript', body });
  });
  await page.goto('http://viewer.test/');
  return page;
}

test('real pointer and keyboard input share stable named targets until detach', async t => {
  const page = await viewerPage(t, { reducedMotion: 'reduce' });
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
  await page.getByRole('button', { name: 'Serve' }).hover();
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

  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Serve' }).hover();
  assert.equal(await selected(), 'b');
  assert.ok(await view.evaluate(({ root, targets }) =>
    targets[0].ariaPressed === 'true' && !root.querySelector('svg > circle')));
  await page.getByRole('button', { name: 'Serve' }).click();
  assert.equal(await selected(), 'a');
  assert.ok(await view.evaluate(({ root, targets }) =>
    targets[1].ariaPressed === 'true' && !root.querySelector('svg > circle')));
  await page.keyboard.press('Escape');
  assert.equal(await selected(), undefined);

  assert.ok(await view.evaluate(({ root, targets, host, detach }) => {
    const svg = root.querySelector('svg');
    detach();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    targets[2].dispatchEvent(new PointerEvent('pointerenter'));
    return !host.firstChild && root.querySelector('svg') === svg;
  }));
});

test('click, tap and Enter each pin once and cancel earlier frames', async t => {
  const page = await viewerPage(t, { hasTouch: true, reducedMotion: 'no-preference' });
  const view = await page.evaluateHandle(async () => {
    const { mountViewer } = await import('/src/viewer.mjs');
    let time = 100, id = 0;
    const pending = new Map(), canceled = [];
    performance.now = () => time;
    window.requestAnimationFrame = callback => {
      pending.set(++id, callback);
      return id;
    };
    window.cancelAnimationFrame = handle => {
      canceled.push(pending.get(handle));
      pending.delete(handle);
    };
    const host = document.querySelector('main');
    const source = 'graph LR; first --> middle --> last; second --> middle; first --> side';
    const { detach } = mountViewer(host, { source });
    const root = host.firstChild.shadowRoot;
    const targets = [...root.querySelectorAll('button')];
    function advance(ms) {
      time += ms;
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(time);
    }
    return { root, targets, pending, canceled, advance, detach };
  });
  // Drive native input at measured centers without depending on animation frames.
  const [first, middle, canvas] = await view.evaluate(({ root, targets }) => {
    const svg = root.querySelector('svg').getBoundingClientRect();
    const centers = targets.slice(0, 2).map(target => {
      const { x, y, width, height } = target.getBoundingClientRect();
      return [x + width / 2, y + height / 2];
    });
    return [...centers, [svg.x + 4, svg.y + 4]];
  });
  async function check(pin, count, frames, progress) {
    const actual = await view.evaluate(({ root, pending, canceled }, fraction) => {
      // Simulate delivery of canceled callbacks after a transfer, clear or detach.
      for (const stale of canceled.splice(0)) stale(performance.now() + 500);
      const circles = [...root.querySelectorAll('svg > circle')];
      const pins = [...root.querySelectorAll('[aria-pressed=true]')].map(button => button.dataset.targetId);
      const errors = circles.map(circle => {
        const { edgeSource, edgeTarget } = circle.dataset;
        const path = root.querySelector(`path[data-edge-source="${edgeSource}"][data-edge-target="${edgeTarget}"]`);
        const point = path.getPointAtLength(path.getTotalLength() * fraction);
        return Math.hypot(circle.cx.baseVal.value - point.x, circle.cy.baseVal.value - point.y);
      });
      return { pins, count: circles.length, frames: pending.size, accurate: errors.every(e => e < 0.25) };
    }, progress);
    assert.deepEqual(actual, { pins: pin ? [pin] : [], count, frames, accurate: true });
  }
  const advance = ms => view.evaluate(({ advance }, delta) => advance(delta), ms);
  await page.mouse.click(...middle);
  await check('middle', 3, 1, 0);
  await advance(400);
  await check('middle', 3, 1, 0.25);
  await page.mouse.move(...first);
  await page.keyboard.press('Tab');
  await advance(400);
  await check('middle', 3, 1, 0.5);
  await advance(800);
  await check('middle', 3, 1, 1);
  await advance(1);
  await check('middle', 0, 1);
  await advance(799);
  await check('middle', 3, 1, 0.25);
  await page.touchscreen.tap(...first);
  await check('first', 2, 1, 0);
  await page.touchscreen.tap(...first);
  await check(null, 0, 0);
  await page.keyboard.press('Tab');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await check('middle', 3, 1, 0);
  await page.keyboard.press('Escape');
  await check(null, 0, 0);
  assert.ok(await view.evaluate(({ root, targets }) =>
    root.activeElement === targets[1] && targets[1].matches(':focus-visible')));
  await page.keyboard.press('Enter');
  await page.mouse.click(...canvas);
  await check(null, 0, 0);
  await page.mouse.click(...first);
  await view.evaluate(({ detach }) => detach());
  await check('first', 2, 0, 0);
});
