import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browser, url, capture, controlClock, interceptFrame, routeColors } from '../browser-tools.mjs';
import { guides } from '../site/guides.mjs';

async function openPage(t, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...options });
  page.setDefaultTimeout(5000);
  t.after(() => page.close());
  return page;
}

const story = slug => url + '#guides/' + slug;
const lesson = (page, n) => page.locator('.lesson').nth(n - 1);
const enter = link => link.press('Enter');

test('four keyboard-accessible tiles, direct URLs, reload, back and fifteen live previews', async t => {
  const page = await openPage(t);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (!r.ok()) errors.push(r.url()); });
  await page.goto(url);
  await enter(page.getByRole('link', { name: 'Guides' }));
  await page.waitForSelector('.tiles img');
  assert.equal(page.url(), url + '#guides');
  await page.reload();
  assert.equal(await page.locator('.tiles a').count(), 4);
  assert.ok(await page.locator('.tiles img').evaluateAll(images => images.every(img => img.naturalWidth)));
  await capture(page, 'guide-index');
  const topics = ['decisions', 'animation', 'grouping', 'styling'];
  for (const [i, slug] of topics.entries()) {
    await enter(page.locator('.tiles a').nth(i));
    await page.waitForSelector('.lesson');
    assert.equal(page.url(), story(slug));
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H1');
    await page.goBack();
    await page.waitForSelector('.tiles');
    await page.goto(story(slug));
    await page.reload();
    assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), guides[i].title);
    const count = [5, 2, 5, 3][i];
    assert.equal(await page.locator('.lesson').count(), count);
    for (let n = 1; n <= count; n++) {
      const section = lesson(page, n);
      const step = guides[i].steps[n - 1];
      assert.equal(await section.locator('h2').textContent(), `${n} ${step.title}`);
      assert.equal(await section.getByRole('textbox').inputValue(), step.source);
      assert.ok(await section.locator('svg').isVisible(), step.title);
      assert.equal(await section.locator('.diagnostic').textContent(), '');
      const actual = await section.locator('[data-node-id]').evaluateAll(nodes => nodes.map(n => n.dataset.nodeId));
      assert.ok(actual.length && actual.every(id => step.source.includes(id)));
      assert.equal(await section.locator('input').count(), slug === 'animation' ? 1 : 0);
    }
    if (slug === 'decisions') await capture(page, 'guide-cake');
    if (slug === 'grouping') await capture(page, 'guide-cafe');
    await enter(page.getByRole('link', { name: /Next guide/ }));
    const next = topics[(i + 1) % topics.length];
    await page.waitForURL(story(next));
    // The hash changes before the reader replaces the previous guide's links.
    await page.waitForSelector(`#${next}-1`);
    await enter(page.locator('.story-nav a').first());
    await page.waitForSelector('.tiles');
  }
  assert.deepEqual(errors, []);
});

test('both cake branches stay visible, and the edited loop uses a separate lane', async t => {
  const page = await openPage(t);
  await page.goto(story('decisions'));
  for (const n of [1, 4, 5]) {
    const section = lesson(page, n);
    assert.deepEqual(await section.locator('text[data-edge-source="wet"]').allTextContents(), ['Yes', 'No']);
    assert.equal(await section.locator('polygon').count(), 1);
    const loop = section.locator('path[data-edge-source="bake"][data-edge-target="test"]');
    if (n === 1) assert.equal(await loop.count(), 0);
    else {
      assert.ok(await loop.evaluate(path => {
        const node = id => path.ownerSVGElement.querySelector('[data-node-id=' + id + '] rect').getBBox();
        const from = path.getPointAtLength(0);
        const to = path.getPointAtLength(path.getTotalLength());
        return from.x === node('bake').x + node('bake').width / 2 && from.y === node('bake').y &&
          to.x === node('test').x + node('test').width / 2 && to.y === node('test').y &&
          path.getBBox().y < path.ownerSVGElement.querySelector('polygon').getBBox().y;
      }));
      assert.match(await section.locator('.presentation').textContent(), /return arrow/);
    }
  }
  const last = lesson(page, 5);
  const edit = guides[0].steps[4].source.replace('Add frosting and candles', 'Add strawberries');
  await last.locator('textarea').fill(edit);
  assert.equal(await last.locator('[data-node-id="party"] text').textContent(), 'Add strawberries');
  await capture(page, 'guide-edited');
  await last.locator('textarea').fill(edit.replace('bake --> test', 'bake --> timer'));
  assert.equal(await last.locator('path[data-edge-source="bake"]').getAttribute('data-edge-target'), 'timer');
  await last.locator('textarea').fill('flowchart LR\n  wet{Wet batter?} -->|Yes| bake[Bake longer]');
  assert.ok(await last.locator('polygon').evaluate(diamond => {
    const box = diamond.getBBox();
    const view = diamond.ownerSVGElement.viewBox.baseVal;
    return box.y > view.y && box.y + box.height < view.y + view.height;
  }));
});

for (const width of [1440, 390]) {
  test(`oven routes keep their stroke, endpoints and independent drafts at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    await page.goto(story('decisions'));

    async function checkRoute(section, dotted, directed) {
      assert.deepEqual(await section.locator('text[data-edge-source]').allTextContents(), ['No']);
      const [oven, cool] = await section.locator('path[data-edge-source]').evaluateAll(paths => paths.map(path => {
        const svg = path.ownerSVGElement;
        const tip = path.getAttribute('marker-end');
        const target = svg.querySelector(`[data-node-id="${path.dataset.edgeTarget}"] rect`).getBBox();
        const point = path.getPointAtLength(path.getTotalLength());
        const start = path.getPointAtLength(0);
        const diamond = svg.querySelector('polygon').getBBox();
        return {
          target: path.dataset.edgeTarget,
          // Each branch starts on the right slope or tip, at its own height.
          attached: Math.abs(start.x - (diamond.x + diamond.width -
            Math.abs(start.y - diamond.y - diamond.height / 2) * diamond.width / diamond.height)) < 0.01 &&
            start.x > diamond.x + diamond.width / 2 &&
            point.x === target.x && point.y === target.y + target.height / 2,
          tip: tip && svg.querySelector(tip.slice(4, -1))?.tagName,
          width: parseFloat(getComputedStyle(path).strokeWidth),
          dash: getComputedStyle(path).strokeDasharray,
        };
      }));
      assert.equal(oven.target, 'bake');
      assert.equal(cool.target, 'cool');
      assert.ok(oven.attached && cool.attached);
      assert.equal(oven.tip, directed ? 'marker' : null);
      assert.equal(cool.tip, 'marker');
      assert.equal(cool.dash, 'none');
      assert.equal(oven.dash, dotted ? '2px, 3px' : 'none');
      assert.ok(dotted ? oven.width === cool.width : oven.width > cool.width);
    }

    for (const [step, arrow, line] of [[2, '-.->', '-.-'], [3, '==>', '===']]) {
      const section = lesson(page, step);
      const editor = section.getByRole('textbox');
      const original = await editor.inputValue();
      const dotted = step === 2;
      assert.ok(original.includes(arrow + ' bake[Back to the oven]'));
      if (dotted) {
        await editor.fill(original.replace(arrow, '-->'));
        assert.equal(await section.locator('path[stroke-dasharray]').count(), 0);
        await editor.fill(original);
      }
      await checkRoute(section, dotted, true);
      const open = original.replace(arrow, line);
      await editor.fill(open);
      await checkRoute(section, dotted, false);
      await editor.fill(open.replace(' bake[Back to the oven]', ''));
      assert.match(await section.getByRole('alert').textContent(), /Line 2, column 2[01]/);
      assert.equal(await section.locator('svg').count(), 0);
      assert.ok(await lesson(page, dotted ? 3 : 2).locator('svg').isVisible());
      await editor.fill(open);
      await checkRoute(section, dotted, false);
      await enter(section.locator('.reset'));
      assert.equal(await editor.inputValue(), original);
      assert.equal(await section.getByRole('alert').textContent(), '');
      await checkRoute(section, dotted, true);
    }
  });
}

test('guide formatting preserves a preparation hexagon beside a decision', async t => {
  const page = await openPage(t);
  await page.goto(story('decisions'));
  const section = lesson(page, 1);
  await section.getByRole('textbox').fill('flowchart LR\n  prep{{Preheat oven}} --> hot{Ready?}');
  assert.deepEqual(await section.locator('polygon').evaluateAll(shapes =>
    shapes.map(shape => shape.points.numberOfItems)), [6, 4]);
  assert.equal(await section.locator('[data-node-id="prep"] text').textContent(), 'Preheat oven');
  assert.equal(await section.locator('[data-node-id="hot"] text').textContent(), 'Ready?');
  assert.equal(await section.locator('[data-node-id="hot"] text').evaluate(text => getComputedStyle(text).fontSize), '16px');
});

test('opposing arrows keep their separate side ports', async t => {
  const page = await openPage(t);
  await page.goto(story('decisions'));
  const first = lesson(page, 1);
  await first.getByRole('textbox').fill('flowchart LR\nA --> B --> A');
  const lanes = await first.locator('path[data-edge-source]').evaluateAll(paths => paths.map(path => {
    const start = path.getPointAtLength(0);
    const end = path.getPointAtLength(path.getTotalLength());
    return [start.y, end.y, path.getBBox().height];
  }));
  assert.equal(lanes.length, 2);
  assert.notEqual(lanes[0][0], lanes[1][0]);
  for (const [from, to, height] of lanes) {
    assert.equal(from, to);
    assert.equal(height, 0);
  }
});

test('drafts, rejected edits, copy and reset stay local across navigation', async t => {
  const page = await openPage(t);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText(text) {
      if (window.deny) throw new Error('denied');
      window.copied = text;
    } } });
  });
  await page.goto(story('decisions'));
  const first = lesson(page, 1);
  const second = lesson(page, 2);
  const original = guides[0].steps[0].source;
  const draft = original.replace('Let it cool', 'Take it out');
  await first.locator('textarea').fill(draft);
  await enter(first.locator('.copy'));
  assert.equal(await page.evaluate(() => window.copied), draft);
  await page.evaluate(() => { window.deny = true; });
  await enter(first.locator('.copy'));
  assert.equal(await first.locator('textarea').evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), draft);
  assert.match(await first.getByRole('status').textContent(), /Clipboard unavailable/);
  const invalid = 'flowchart LR\n  wet[Wet batter?';
  await second.locator('textarea').fill(invalid);
  assert.match(await second.getByRole('alert').textContent(), /Line 2.*close/);
  assert.equal(await second.locator('svg').count(), 0);
  await capture(page, 'guide-error');
  await enter(page.locator('.story-nav a').last());
  await page.waitForURL(story('animation'));
  await page.goBack();
  await page.waitForSelector('#decisions-1');
  assert.equal(await first.locator('textarea').inputValue(), draft);
  assert.equal(await second.locator('textarea').inputValue(), invalid);
  await enter(second.locator('.reset'));
  assert.ok(await second.locator('svg').isVisible());
  assert.equal(await second.getByRole('alert').textContent(), '');
  assert.equal(await first.locator('[data-node-id="cool"] text').textContent(), 'Take it out');
  await capture(page, 'guide-recovery');

  const requests = [];
  page.on('request', request => requests.push(request.url()));
  const label = '<img src=outside onerror=window.ran=true>';
  await first.locator('textarea').fill('flowchart LR\n  x["' + label + '"]');
  assert.equal(await first.locator('[data-node-id="x"] text').textContent(), label);
  assert.equal(await first.locator('img').count(), 0);
  assert.equal(await page.evaluate(() => window.ran), undefined);
  assert.deepEqual(requests, []);
  await page.reload();
  assert.equal(await first.locator('textarea').inputValue(), original);
});

async function checkCounter(section, ids) {
  const svg = section.locator('svg');
  assert.deepEqual(await svg.locator('[data-node-id]').evaluateAll(nodes => nodes.map(n => n.dataset.nodeId)), ids);
  assert.equal(await svg.locator('[data-subgraph-id] text').textContent(), 'Counter');
  assert.equal(await svg.locator('path[data-edge-source]').count(), ids.length - 1);
  assert.ok(await svg.evaluate(svg => {
    const group = svg.querySelector('[data-subgraph-id] rect').getBoundingClientRect();
    const inside = (a, b) => a.left > b.left && a.right < b.right && a.top > b.top && a.bottom < b.bottom;
    for (const cell of svg.querySelectorAll('[data-node-id]')) {
      const shape = cell.querySelector('[data-node-shape]').getBoundingClientRect();
      const text = cell.querySelector('text').getBoundingClientRect();
      const lid = cell.querySelector('ellipse')?.getBoundingClientRect();
      if (!inside(shape, group) || !inside(text, shape) || text.height < 10) return false;
      if (lid && (text.top <= lid.bottom || text.bottom >= shape.bottom - lid.height / 2)) return false;
    }
    const box = id => svg.querySelector(`[data-node-id="${id}"] [data-node-shape]`).getBBox();
    return [...svg.querySelectorAll('path[data-edge-source]')].every(path => {
      const from = box(path.dataset.edgeSource);
      const to = box(path.dataset.edgeTarget);
      const start = path.getPointAtLength(0);
      const end = path.getPointAtLength(path.getTotalLength());
      return path.hasAttribute('marker-end') && start.x === from.x + from.width &&
        start.y === from.y + from.height / 2 && end.x === to.x && end.y === to.y + to.height / 2;
    });
  }), 'Counter contains the shapes, their labels and attached arrows');
}

for (const width of [1440, 390, 375, 320]) {
  test(`café records and receipts stay inside Counter at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    await page.goto(story('grouping'));
    await page.waitForSelector('#grouping-3');
    await page.evaluate(() => document.fonts.ready);
    const book = lesson(page, 2);
    const receipt = lesson(page, 3);
    const order = book.getByRole('textbox');
    const slip = receipt.getByRole('textbox');
    const original = await order.inputValue();
    const printed = await slip.inputValue();
    await checkCounter(book, ['order', 'pay']);
    await checkCounter(receipt, ['order', 'pay', 'slip']);
    assert.ok(await book.locator('[data-node-id="order"] ellipse').isVisible());
    assert.match(await book.locator('[data-node-id="order"] path').getAttribute('d'), / A/);
    assert.match(await receipt.locator('[data-node-id="slip"] path').getAttribute('d'), / H.* V.* Q.* Q/);
    assert.equal(await receipt.locator('path[data-edge-source="pay"][data-edge-target="slip"]').count(), 1);
    if (width >= 375) {
      for (const section of [book, receipt]) {
        assert.ok(await section.locator('.drawing').evaluate(el => el.scrollWidth <= el.clientWidth));
        assert.ok(await section.locator('.scroll-hint').isHidden());
      }
    }

    const gift = printed.replace('Printed receipt', 'Gift receipt');
    await slip.fill(gift);
    await checkCounter(receipt, ['order', 'pay', 'slip']);
    assert.equal(await receipt.locator('[data-node-id="slip"] text').textContent(), 'Gift receipt');
    await order.fill(original.replace('[(Order book)]', '[Order book]'));
    assert.ok(await book.locator('[data-node-id="order"] rect').isVisible());
    await order.fill(original.replace(')]', ']'));
    assert.match(await book.getByRole('alert').textContent(), /Line 3, column 10\b/);
    assert.equal(await book.locator('svg').count(), 0);
    await order.fill(original);
    assert.ok(await book.locator('ellipse').isVisible());
    await order.fill(original.replace('Order book', 'Orders'));
    await enter(book.locator('.reset'));
    assert.equal(await order.inputValue(), original);
    assert.equal(await slip.inputValue(), gift);

    await slip.fill(gift.replace('}', ''));
    assert.match(await receipt.getByRole('alert').textContent(), /Line 3, column 39\b/);
    assert.equal(await receipt.locator('svg').count(), 0);
    assert.ok(await book.locator('ellipse').isVisible());
    await slip.fill(gift);
    assert.equal(await receipt.getByRole('alert').textContent(), '');
    await enter(receipt.locator('.reset'));
    assert.equal(await slip.inputValue(), printed);
    assert.equal(await receipt.locator('[data-node-id="slip"] text').textContent(), 'Printed receipt');
  });
}

test('nested café stations follow the source', async t => {
  const page = await openPage(t);
  await page.goto(story('grouping'));
  const last = lesson(page, 5);
  await last.locator('textarea').fill(guides[2].steps[4].source.replace('Drinks', 'Coffee bar'));
  assert.equal(await last.locator('[data-subgraph-id="drinks"] text').textContent(), 'Coffee bar');
  assert.ok(await last.evaluate(section => {
    const box = id => section.querySelector('[data-subgraph-id=' + id + '] rect').getBBox();
    const kitchen = box('back');
    return [box('food'), box('drinks')].every(b => b.x > kitchen.x && b.y > kitchen.y &&
      b.x + b.width < kitchen.x + kitchen.width && b.y + b.height < kitchen.y + kitchen.height);
  }));
  assert.equal(await last.locator('path[data-edge-target="pickup"]').count(), 2);
});

test('independent lemonade palettes follow the source', async t => {
  const page = await openPage(t);
  await page.goto(story('styling'));
  const last = lesson(page, 3);
  await page.waitForSelector('#styling-3');
  await last.locator('textarea').fill(guides[3].steps[2].source.replace('#fff095', '#c9efbc')
    .replace('#8f600e', '#215c3a').replace('#54370c', '#215c3a'));
  const node = last.locator('[data-node-id="a"]');
  assert.equal(await node.locator('rect').getAttribute('fill'), '#c9efbc');
  assert.equal(await node.locator('rect').getAttribute('stroke'), '#215c3a');
  assert.equal(await node.locator('text').getAttribute('fill'), '#215c3a');
  assert.equal(await last.locator('marker path').getAttribute('fill'), '#397449');
  assert.equal(await last.locator('path[data-edge-source]').first().getAttribute('marker-end'), 'url(#styling-3-arrow)');
  assert.equal(await lesson(page, 1).locator('[data-node-shape]').first().getAttribute('fill'), '#fff095');
  await capture(page, 'guide-lemonade');
});

async function seek(section, ms) {
  await section.getByRole('slider').evaluate((slider, time) => {
    slider.value = time;
    slider.dispatchEvent(new Event('input'));
  }, ms);
}

for (const width of [1440, 390]) {
  test(`the second delivery follows both bends and resets independently at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    const advance = await controlClock(page);
    await page.goto(story('animation'));
    const straight = lesson(page, 1);
    const delivery = lesson(page, 2);
    const firstEditor = straight.getByRole('textbox');
    const original = await firstEditor.inputValue();
    const editor = delivery.getByRole('textbox');
    const slider = delivery.getByRole('slider');
    const play = delivery.locator('.play');
    const ball = delivery.locator('[data-animation-marker]');
    const delayed = original.replace('2700ms', '3500ms');
    await firstEditor.fill(delayed);
    await enter(straight.locator('.play'));
    const start = 1000;
    await advance(start);
    const bent = await editor.inputValue();
    assert.equal(bent, original.replace('depot(Depot) --> home', 'depot(Depot) --> locker(Locker)\n  depot --> home')
      .replace('4400ms with handoff', '4400ms with routed handoff'));
    assert.equal(await slider.inputValue(), '0');
    assert.equal(await slider.getAttribute('max'), '5500');
    assert.equal(await play.getAttribute('data-mode'), 'play');
    assert.ok(await delivery.locator('[data-node-id="locker"]').isVisible());
    if (width === 390) await play.click();
    else await enter(play);
    assert.equal(await straight.locator('.play').getAttribute('data-mode'), 'resume');
    for (const [ms, x, y] of [[3200, 257.53, 40], [3763, 280, 92.59], [4040, 283.30, 136]]) {
      await advance(start + ms);
      assert.equal(await ball.getAttribute('data-edge-target'), 'home');
      assert.ok(Math.abs(Number(await ball.getAttribute('cx')) - x) < 0.01, `x at ${ms}ms`);
      assert.ok(Math.abs(Number(await ball.getAttribute('cy')) - y) < 0.01, `y at ${ms}ms`);
    }
    const radius = Number(await ball.getAttribute('r'));
    await advance(start + 4300);
    assert.ok(Number(await ball.getAttribute('cx')) > 304);
    assert.ok(Number(await ball.getAttribute('r')) < radius);
    await advance(start + 4400);
    assert.equal(await ball.count(), 0);
    await seek(delivery, 3763);
    assert.equal(await ball.getAttribute('cx'), '280');
    await capture(page, width === 390 ? 'guide-parcel-bend-mobile' : 'guide-parcel-bend');
    await seek(delivery, 4400);
    assert.equal(await ball.count(), 0);

    await editor.fill(bent.replace('routed ', ''));
    assert.match(await delivery.getByRole('alert').textContent(), /Line 10, column 8\b/);
    assert.equal(await delivery.locator('svg').count(), 0);
    assert.ok(await straight.locator('svg').isVisible());
    if (width === 1440) await capture(page, 'guide-parcel-bend-error');
    await editor.fill(bent);
    await seek(delivery, 3763);
    assert.equal(await delivery.getByRole('alert').textContent(), '');
    assert.equal(await ball.getAttribute('cx'), '280');
    await editor.fill(bent.replace('locker(Locker)', 'locker(Pickup)'));
    await seek(delivery, 3763);
    await enter(delivery.locator('.reset'));
    assert.equal(await editor.inputValue(), bent);
    assert.equal(await slider.inputValue(), '0');
    assert.deepEqual(await delivery.locator('[data-node-id] text').allTextContents(), ['Shop', 'Depot', 'Locker', 'Home']);
    assert.equal(await firstEditor.inputValue(), delayed);
    assert.equal(await straight.getByRole('slider').inputValue(), '1000');
    assert.equal(await straight.locator('[data-animation-marker]').getAttribute('data-edge-target'), 'depot');
  });

  test(`the first delivery can return Depot to idle without a check at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    const advance = await controlClock(page);
    await page.goto(story('animation'));
    const delivery = lesson(page, 1);
    const editor = delivery.getByRole('textbox');
    const original = await editor.inputValue();
    const depot = delivery.locator('[data-node-id="depot"] rect');
    const checks = () => delivery.locator('[data-completion-node-id]').evaluateAll(
      nodes => nodes.map(node => node.dataset.completionNodeId));
    assert.match(await delivery.locator('.exercise').innerText(), /complete depot.*deactivate depot/);
    const idle = original.replace('complete depot', 'deactivate depot');
    await editor.fill(idle);
    await enter(delivery.locator('.play'));
    await advance(4550);
    assert.equal(await depot.getAttribute('fill'), '#f6eec5');
    assert.equal(await depot.getAttribute('stroke'), '#624c46');
    assert.equal(await delivery.locator('[data-node-id="home"] rect').getAttribute('fill'), '#fde68a');
    await advance(4700);
    assert.equal(await depot.getAttribute('fill'), '#eff6ff');
    assert.equal(await depot.getAttribute('stroke'), '#31577d');
    assert.deepEqual(await checks(), ['shop']);
    await advance(5500);
    assert.equal(await depot.getAttribute('fill'), '#eff6ff');
    assert.deepEqual(await checks(), ['shop', 'home']);
    await capture(page, width === 390 ? 'guide-parcel-idle-mobile' : 'guide-parcel-idle');

    await seek(delivery, 4550);
    assert.equal(await depot.getAttribute('fill'), '#f6eec5');
    await editor.fill(idle.replace('deactivate depot over 300ms', 'deactivate depot over 0ms'));
    assert.match(await delivery.getByRole('alert').textContent(), /Line 10, column 35\b/);
    assert.equal(await delivery.locator('svg').count(), 0);
    if (width === 1440) await capture(page, 'guide-parcel-idle-error');
    await editor.fill(idle);
    await seek(delivery, 5500);
    assert.equal(await delivery.getByRole('alert').textContent(), '');
    assert.deepEqual(await checks(), ['shop', 'home']);
    await enter(delivery.locator('.reset'));
    assert.equal(await editor.inputValue(), original);
    await seek(delivery, 5500);
    assert.deepEqual(await checks(), ['shop', 'depot', 'home']);
  });

  test(`the parcel and active arrow share a highlight until arrival at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    const advance = await controlClock(page);
    await page.goto(story('animation'));
    const delivery = lesson(page, 1);
    const editor = delivery.getByRole('textbox');
    const original = await editor.inputValue();
    const highlights = await delivery.locator('.exercise code').allTextContents();
    assert.deepEqual(highlights.filter(text => text.startsWith('highlight ')), ['highlight amber', 'highlight green']);
    const accented = original
      .replace('1900ms with handoff', '1900ms with handoff highlight amber')
      .replace('4400ms with handoff', '4400ms with handoff highlight green');
    const plain = 'rgb(71, 85, 105)';
    const amber = 'rgb(180, 83, 9)';
    const green = 'rgb(21, 128, 61)';
    const samples = [
      [300, amber, plain, null], [1300, amber, plain, amber], [1900, plain, plain, null],
      [2700, plain, green, null], [3763, plain, green, green], [4400, plain, plain, null],
    ];
    async function checkColors([ms, first, second, ball]) {
      assert.deepEqual(await routeColors(delivery), { edges: [[first, first], [second, second]], ball }, ms + 'ms');
    }

    await seek(delivery, 3763);
    const unaccented = await routeColors(delivery);
    await editor.fill(accented);
    await enter(delivery.locator('.play'));
    for (const sample of samples) {
      await advance(sample[0]);
      await checkColors(sample);
      if (sample[0] === 1300 && width === 1440) await capture(page, 'guide-parcel-amber');
      if (sample[0] === 3763 && width === 390) await capture(page, 'guide-parcel-highlight');
    }
    await advance(5500);
    assert.deepEqual(await delivery.locator('[data-completion-node-id]').evaluateAll(
      nodes => nodes.map(node => node.dataset.completionNodeId)), ['shop', 'depot', 'home']);
    for (const sample of [...samples.toReversed(), ...samples]) {
      await seek(delivery, sample[0]);
      await checkColors(sample);
    }

    await editor.fill(accented.replace('green', 'purple'));
    assert.equal(await delivery.locator('svg').count(), 0);
    assert.match(await delivery.getByRole('alert').textContent(), /Line 9, column 67\b/);
    if (width === 390) await capture(page, 'guide-parcel-invalid-accent');
    await editor.fill(accented);
    await seek(delivery, 3763);
    assert.equal(await delivery.getByRole('alert').textContent(), '');
    assert.equal((await routeColors(delivery)).ball, green);
    await enter(delivery.locator('.reset'));
    assert.equal(await editor.inputValue(), original);
    assert.equal(await delivery.getByRole('slider').inputValue(), '0');
    await seek(delivery, 3763);
    assert.deepEqual(await routeColors(delivery), unaccented);
  });
}

test('the first delivery keeps both transfers, editing, seek and replay', async t => {
  const page = await openPage(t);
  const advance = await controlClock(page);
  await page.goto(story('animation'));
  const deliver = lesson(page, 1);
  const slider = deliver.getByRole('slider');
  const play = deliver.locator('.play');
  const marker = deliver.locator('[data-animation-marker]');
  assert.deepEqual(await page.locator('.lesson h2').allTextContents(), ['1 Complete the delivery', '2 Follow a bent route']);
  assert.equal(await page.getByRole('textbox').count(), 2);
  assert.equal(await page.getByRole('slider').count(), 2);
  assert.equal(await slider.inputValue(), '0');
  assert.equal(await slider.getAttribute('max'), '5500');
  assert.equal(await deliver.locator('.play-label').textContent(), 'Play');
  assert.deepEqual(await deliver.locator('[data-node-id] text').allTextContents(), ['Shop', 'Depot', 'Home']);
  await enter(play);
  await advance(299);
  assert.equal(await marker.count(), 0);
  await advance(1100);
  assert.equal(await marker.getAttribute('data-edge-target'), 'depot');
  await enter(play);
  await advance(1400);
  assert.equal(await slider.inputValue(), '1100');
  await enter(play);
  await advance(2200);
  assert.equal(await deliver.locator('[data-node-id="depot"] rect').getAttribute('fill'), '#fde68a');
  await slider.press('End');
  assert.equal(await slider.inputValue(), '5500');
  assert.equal(await deliver.locator('.play-label').textContent(), 'Replay');
  await seek(deliver, 3500);
  assert.equal(await deliver.locator('[data-animation-marker]').getAttribute('data-edge-target'), 'home');
  await capture(page, 'guide-parcel');
  await enter(deliver.locator('.play'));
  await advance(4200);
  assert.equal(await deliver.locator('[data-completion-node-id]').count(), 3);
  assert.equal(await deliver.locator('.play-label').textContent(), 'Replay');
  await enter(deliver.locator('.play'));
  assert.equal(await deliver.locator('input').inputValue(), '0');
  await advance(5000);
  await deliver.locator('textarea').fill(guides[1].steps[0].source.replace('2700ms', '3500ms'));
  await advance(6000);
  assert.equal(await deliver.locator('input').inputValue(), '0');
  await seek(deliver, 3200);
  assert.equal(await deliver.locator('[data-animation-marker]').count(), 0);
  await deliver.locator('textarea').fill('animated-flowchart LR');
  assert.equal(await deliver.locator('svg').count(), 0);
  await enter(deliver.locator('.reset'));
  assert.ok(await deliver.locator('svg').isVisible());
});

test('reduced motion steps, exact end, hidden tab and a delayed response after navigation', async t => {
  const page = await openPage(t, { reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  const advance = await controlClock(page);
  await interceptFrame(page, 'if (request.timestampMs === 3500) await new Promise(resolve => window.release = resolve);');
  await page.goto(story('animation'));
  const deliver = lesson(page, 1);
  const slider = deliver.getByRole('slider');
  await enter(deliver.locator('.play'));
  await advance(999);
  assert.equal(await slider.inputValue(), '0');
  await advance(1500);
  assert.equal(await slider.inputValue(), '1000');
  await advance(5500);
  assert.equal(await slider.inputValue(), '5500');
  await enter(deliver.locator('.play'));
  await advance(6500);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await advance(7800);
  assert.equal(await deliver.locator('input').inputValue(), '1000');
  await seek(deliver, 3500);
  await enter(page.locator('.story-nav a').last());
  await page.waitForSelector('#grouping-1');
  await page.goBack();
  await page.waitForSelector('#animation-1');
  await page.evaluate(() => window.release());
  await advance(8000);
  assert.equal(await deliver.locator('input').inputValue(), '1000');
  assert.equal(await deliver.locator('.play-label').textContent(), 'Resume');
  await seek(deliver, 3550);
  await capture(page, 'guide-parcel-mobile');
});

test('phone layouts keep the source expanded and flag scrollable diagrams', async t => {
  const page = await openPage(t);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const { slug } of guides) {
      await page.goto(story(slug));
      await page.waitForSelector(`#${slug}-1`);
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(await page.locator('.lesson').evaluateAll(sections => sections.every(section => {
        const input = section.querySelector('textarea');
        const diagram = section.querySelector('.drawing');
        const hint = section.querySelector('.scroll-hint');
        return input.scrollHeight <= input.clientHeight && input.scrollWidth <= input.clientWidth &&
          diagram.getBoundingClientRect().bottom <= input.getBoundingClientRect().top &&
          (diagram.scrollWidth > diagram.clientWidth ? !hint.hidden && diagram.tabIndex === 0 : hint.hidden);
      })), `${slug} at ${width}px`);
      if (slug === 'decisions') {
        const arrow = page.locator('.explanation').getByText('bake --> test', { exact: true });
        assert.ok(await arrow.evaluate(el => el.offsetHeight < 30));
        if (width === 390) await capture(page, 'guide-cake-mobile');
      }
    }
  }
});

for (const width of [1440, 390]) {
  test(`guide edits keep measured text, icons and both marker ends local at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    await page.goto(story('styling'));
    await page.evaluate(() => document.fonts.ready);
    const first = lesson(page, 1);
    const second = lesson(page, 2);
    const editor = first.getByRole('textbox');
    const source = 'flowchart LR\nbar[Barista] <--> food[Kitchen]\nstyle bar fill:#ffeecc\nicon bar coffee\nicon food chef';
    const palette = guides[3].steps[2].source.split('flowchart')[0];
    await second.getByRole('textbox').fill(palette + 'flowchart LR\na <--> b');
    await editor.fill(source);
    for (const [section, color] of [[first, '#475569'], [second, '#397449']]) {
      const colors = await section.locator('path[marker-start]').evaluate(path =>
        ['marker-start', 'marker-end'].map(attribute => {
          const marker = document.getElementById(path.getAttribute(attribute).slice(5, -1));
          return marker?.ownerSVGElement === path.ownerSVGElement && marker.querySelector('path').getAttribute('fill');
        }));
      assert.deepEqual(colors, [color, color]);
    }
    assert.equal(await first.locator('[data-node-id="bar"] > rect').getAttribute('fill'), '#ffeecc');
    assert.equal(await first.locator('[role="presentation"]').count(), 2);
    assert.ok(await first.locator('[data-node-id]').evaluateAll(nodes => nodes.every(node =>
      node.querySelector('[role="presentation"]').getBoundingClientRect().right <
      node.querySelector('text').getBoundingClientRect().left)));
    await capture(page, `guide-icons-${width}`);
    await editor.fill(source.replace('coffee', 'whisk'));
    assert.match(await first.getByRole('alert').textContent(), /Line 4.*whisk/);
    assert.equal(await first.locator('svg').count(), 0);
    assert.ok(await second.locator('path[marker-start]').evaluate(path => path.getTotalLength() > 0));
    await editor.fill(source);
    assert.equal(await first.locator('[role="presentation"]').count(), 2);

    const desk = 'flowchart LR\napp[Mobile app] --> desk[Order desk] --> kitchen[Kitchen]';
    await editor.fill(desk);
    const box = first.locator('[data-node-id="desk"]');
    const original = Number(await box.locator('rect').getAttribute('width'));
    await editor.fill(desk.replace('Order desk', '"Café Østerbro — Vérification des commandes à emporter"'));
    assert.ok(await box.evaluate((node, original) => {
      const rect = node.querySelector('rect').getBBox();
      const label = node.querySelector('text');
      const text = label.getBBox();
      return rect.width >= original + 160 && getComputedStyle(label).fontSize === '16px' &&
        !label.childElementCount && text.x > rect.x && text.x + text.width < rect.x + rect.width;
    }, original));
    assert.ok(await first.locator('.scroll-hint').isVisible());
    await enter(first.locator('.reset'));
    assert.equal(await editor.inputValue(), guides[3].steps[0].source);
    assert.ok(await second.locator('path[marker-start]').evaluate(path => path.getTotalLength() > 0));
  });

  test(`group arrows leave the frame and recover after an edit at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    await page.goto(story('grouping'));
    const section = lesson(page, 1);
    const editor = section.getByRole('textbox');
    const source = 'flowchart TB\nCounter --> Pickup\nsubgraph Counter\nOrder\nend';
    await editor.fill(source);
    const arrow = section.locator('path[data-edge-source="Counter"][marker-end]');
    assert.ok(await arrow.evaluate(path => {
      const frame = path.ownerSVGElement.querySelector('[data-subgraph-shape]').getBBox();
      const target = path.ownerSVGElement.querySelector('[data-node-id="Pickup"] rect').getBBox();
      const start = path.getPointAtLength(0);
      const end = path.getPointAtLength(path.getTotalLength());
      return start.y === frame.y + frame.height && start.x === frame.x + frame.width / 2 &&
        end.y === target.y && end.x === target.x + target.width / 2;
    }));
    await editor.fill(source.replace('\nend', ''));
    assert.equal(await section.locator('svg').count(), 0);
    assert.match(await section.getByRole('alert').textContent(), /Line/);
    await editor.fill(source);
    assert.ok(await arrow.evaluate(path => path.getTotalLength() > 0));
    await enter(section.locator('.reset'));
    assert.equal(await editor.inputValue(), guides[2].steps[0].source);
  });
}
