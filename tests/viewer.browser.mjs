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

async function timedViewer(page, source) {
  const view = await page.evaluateHandle(async source => {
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
    const { detach } = mountViewer(host, { source });
    const root = host.firstChild.shadowRoot;
    const targets = [...root.querySelectorAll('[data-target-id]')];
    function advance(ms) {
      time += ms;
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(time);
    }
    return { root, targets, pending, canceled, advance, detach };
  }, source);
  async function check(pin, count, frames, progress) {
    const actual = await view.evaluate(({ root, pending, canceled }, fraction) => {
      // Simulate delivery of canceled callbacks after a transfer, clear or detach.
      for (const stale of canceled.splice(0)) stale(performance.now() + 500);
      const circles = [...root.querySelectorAll('svg > circle')];
      const pins = [...root.querySelectorAll('[data-target-id][aria-pressed=true]')].map(button => button.dataset.targetId);
      const paths = [...root.querySelectorAll('path[data-edge-source][stroke-width="2.5"]')];
      const accurate = circles.every((circle, index) => {
        const path = paths[index];
        if (circle.dataset.edgeSource !== path.dataset.edgeSource || circle.dataset.edgeTarget !== path.dataset.edgeTarget) return false;
        const point = path.getPointAtLength(path.getTotalLength() * fraction);
        return Math.hypot(circle.cx.baseVal.value - point.x, circle.cy.baseVal.value - point.y) < 0.25;
      });
      return { pins, count: circles.length, frames: pending.size, accurate };
    }, progress);
    assert.deepEqual(actual, { pins: pin ? [pin] : [], count, frames, accurate: true });
  }
  const advance = ms => view.evaluate(({ advance }, delta) => advance(delta), ms);
  return { view, advance, check };
}

test('click, tap and Enter each pin once and cancel earlier frames', async t => {
  const page = await viewerPage(t, { hasTouch: true, reducedMotion: 'no-preference' });
  const source = 'graph LR; first --> middle --> last; second --> middle; first --> side';
  const { view, advance, check } = await timedViewer(page, source);
  // Drive native input at measured centers without depending on animation frames.
  const [first, middle, canvas] = await view.evaluate(({ root, targets }) => {
    const svg = root.querySelector('svg').getBoundingClientRect();
    const centers = targets.slice(0, 2).map(target => {
      const { x, y, width, height } = target.getBoundingClientRect();
      return [x + width / 2, y + height / 2];
    });
    return [...centers, [svg.x + 4, svg.y + 4]];
  });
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

function controls(page, view) {
  const positions = () => view.evaluate(({ targets }) =>
    targets.map(target => target.getBoundingClientRect().toJSON()));
  const status = () => page.getByRole('status').textContent();
  const button = name => page.getByRole('button', { name, exact: true });
  const center = async name => {
    const box = await button(name).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const active = name => button(name).evaluate(button =>
    button.matches(':focus-visible') && getComputedStyle(button).outlineStyle !== 'none');
  const selected = name => button(name).getAttribute('aria-pressed');
  return { positions, status, button, center, active, selected };
}

test('mounted Trace keeps the drawing, inputs and pin clock stable through view and motion changes', async t => {
  const page = await viewerPage(t, { hasTouch: true, reducedMotion: 'no-preference' });
  const source = 'graph LR; a[Open] --> b[Sort] --> c[Pack] --> d[Send]; i[Idle]';
  const { view, advance, check } = await timedViewer(page, source);
  const { positions, status, button, center, active, selected } = controls(page, view);
  const initial = await positions();
  assert.equal(await selected('Focus'), 'true');
  assert.equal(await button('Both').count(), 0);
  for (const name of ['Open', 'Sort', 'Pack', 'Send', 'Idle', 'Focus', 'Trace']) {
    await page.keyboard.press('Tab');
    assert.ok(await active(name));
    if (name === 'Sort') await page.keyboard.press('Enter');
  }
  await advance(800);
  await page.keyboard.press('Enter');
  assert.ok(await active('Trace'));
  assert.equal(await selected('Both'), 'true');
  assert.equal(await status(), 'Both · Sort · 3 other nodes');
  await check('b', 3, 1, 0.5);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert.ok(await active('Upstream'));
  assert.equal(await status(), 'Upstream · Sort · 1 other node');
  await check('b', 1, 1, 0.5);
  await advance(1000);
  await page.mouse.click(...await center('Downstream'));
  assert.equal(await status(), 'Downstream · Sort · 2 other nodes');
  await check('b', 0, 1);
  await advance(600);
  await check('b', 2, 1, 0.25);
  assert.deepEqual(await positions(), initial);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(({ pending }) => !pending.size, view, { polling: 10 });
  await check('b', 0, 0);
  assert.equal(await selected('Downstream'), 'true');
  assert.equal(await page.locator('path[data-edge-source][stroke-width="2.5"]').count(), 2);
  await advance(400);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(({ pending }) => pending.size, view, { polling: 10 });
  await check('b', 2, 1, 0.5);
  await page.touchscreen.tap(...await center('Idle'));
  assert.equal(await status(), 'Downstream · Idle · 0 other nodes');
  assert.equal(await selected('Idle'), 'true');
  await check('i', 0, 0);
  await page.keyboard.press('Escape');
  assert.equal(await selected('Idle'), 'false');
  assert.equal(await selected('Downstream'), 'true');
  assert.deepEqual(await positions(), initial);
  await page.touchscreen.tap(...await center('Open'));
  await check('a', 3, 1, 0);
  await page.mouse.click(...await center('Focus'));
  assert.equal(await selected('Open'), 'true');
  await check('a', 1, 1, 0);
  assert.ok(await view.evaluate(({ root, detach, pending }) => {
    const before = root.querySelector('svg');
    detach();
    root.querySelector('[data-view=trace]').click();
    return !pending.size && root.querySelector('svg') === before;
  }));
});

test('mounted comparison previews quietly and preserves keyboard focus, geometry and the pin clock', async t => {
  const page = await viewerPage(t, { hasTouch: true, reducedMotion: 'no-preference' });
  const source = 'graph LR; a[Open] --> b[Sort] --> c[Pack] --> d[Send]; a --> c';
  const { view, advance, check } = await timedViewer(page, source);
  const { positions, status, button, center, active, selected } = controls(page, view);
  const initial = await positions();
  const click = async name => page.mouse.click(...await center(name));
  const key = name => page.keyboard.press(name);
  const compare = 'Compare paths';
  await click('Trace');
  assert.equal(await button(compare).count(), 0);
  await click('Open');
  await advance(400);
  await click(compare);
  assert.match(await status(), /Choose an endpoint.*Open/);
  await page.mouse.move(...await center('Send'));
  assert.match(await status(), /Preview.*2 paths from Open to Send.*2 hops, 3 hops/);
  await check('a', 0, 0);
  await page.mouse.move(0, 0);
  assert.match(await status(), /Choose an endpoint/);
  for (const name of ['Trace', 'Focus', 'Send']) {
    await key('Shift+Tab');
    assert.ok(await active(name));
  }
  assert.match(await status(), /Preview.*2 paths/);
  await advance(400);
  await key('Enter');
  assert.ok(await active('Send'));
  assert.equal(await selected('All'), 'true');
  await check('a', 4, 1, 0.5);
  for (const name of ['Focus', 'Trace', compare, 'All', '1 · 2 hops', '2 · 3 hops']) {
    await key('Tab');
    assert.ok(await active(name), name);
  }
  await key('Enter');
  assert.ok(await active('2 · 3 hops'));
  assert.match(await status(), /2 paths from Open to Send.*Path 2 · 3 hops/);
  await page.mouse.move(...await center('Sort'));
  await check('a', 3, 1, 0.5);
  assert.deepEqual(await positions(), initial);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(({ pending }) => !pending.size, view, { polling: 10 });
  await check('a', 0, 0);
  assert.equal(await selected('2 · 3 hops'), 'true');
  await advance(400);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(({ pending }) => pending.size, view, { polling: 10 });
  await check('a', 3, 1, 0.75);
  await key('Escape');
  assert.ok(await active(compare));
  assert.equal(await status(), 'Both · Open · 3 other nodes');
  await check('a', 4, 1, 0.75);
  assert.deepEqual(await positions(), initial);
  await key('Escape');
  await check(null, 0, 0);
});

test('touch recovers from empty and excessive answers, resets the choice and detaches cleanly', async t => {
  const page = await viewerPage(t, { hasTouch: true, reducedMotion: 'no-preference' });
  const source = 'graph LR; a --> b --> c --> d --> e --> f; a --> b; b --> c; c --> d; d --> e; e --> f; idle';
  const { view, check } = await timedViewer(page, source);
  const { center, status, selected } = controls(page, view);
  const tap = async name => page.touchscreen.tap(...await center(name));
  for (const name of ['a', 'Trace', 'Compare paths', 'idle']) await tap(name);
  assert.match(await status(), /No path from a to idle/);
  assert.equal(await page.locator('[data-route]').count(), 0);
  await check('a', 0, 0);
  await tap('f');
  assert.match(await status(), /More than 16 paths from a to f/);
  assert.equal(await page.locator('[data-route]').count(), 0);
  await check('a', 0, 0);
  await tap('e');
  assert.equal(await page.locator('[data-route]').count(), 17);
  assert.match(await status(), /16 paths from a to e · All · 4 hops each/);
  assert.equal(await selected('All'), 'true');
  await check('a', 8, 1, 0);
  await tap('16 · 4 hops');
  assert.match(await status(), /16 paths from a to e · Path 16 · 4 hops/);
  await check('a', 4, 1, 0);
  await tap('b');
  assert.equal(await selected('All'), 'true');
  assert.match(await status(), /2 paths from a to b/);
  await check('a', 2, 1, 0);
  assert.ok(await view.evaluate(({ root, detach, pending }) => {
    const before = root.querySelector('svg');
    detach();
    root.querySelector('[data-route="1"]').click();
    root.querySelector('[data-view=paths]').click();
    return !pending.size && root.querySelector('svg') === before;
  }));
});
