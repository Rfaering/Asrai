import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browser, url, capture, controlClock } from '../browser-tools.mjs';
import { guides } from '../site/guides.mjs';

async function openPage(t, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...options });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (!r.ok()) errors.push(r.url()); });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  return page;
}

const story = (slug, n = 1) => url + '#guides/' + slug + (n === 1 ? '' : '/' + n);
const drawing = page => page.locator('#viewer svg[role=img]');

async function visit(page, slug, n = 1) {
  const step = guides.find(g => g.slug === slug).steps[n - 1];
  await page.goto(story(slug, n));
  await page.getByRole('heading', { name: step.title, exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
}

async function edit(page) {
  const source = page.getByRole('textbox');
  if (!await source.isVisible()) await page.locator('#edit').click();
  return source;
}

for (const width of [1440, 320]) {
  test('all three guides open one interactive example with source collapsed at ' + width, async t => {
    const page = await openPage(t, { viewport: { width, height: 850 } });
    await page.goto(url);
    await page.getByRole('link', { name: 'Guides' }).press('Enter');
    await page.locator('.tiles').waitFor();
    assert.equal(await page.locator('.tiles a').count(), 3);
    assert.ok(await page.locator('.tiles img').evaluateAll(async images => {
      await Promise.all(images.map(img => img.decode()));
      return images.every(img => img.naturalWidth);
    }));
    await capture(page, 'guides-' + width);
    assert.deepEqual(guides.map(g => [g.slug, g.steps.length]), [['decisions', 7], ['grouping', 5], ['styling', 7]]);
    for (const [i, guide] of guides.entries()) {
      const card = page.locator('.tiles a').nth(i);
      assert.equal(await card.locator('span').innerText(), guide.steps.length + ' examples →');
      await card.press('Enter');
      await page.waitForURL(story(guide.slug));
      for (const [j, step] of guide.steps.entries()) {
        const menu = page.getByRole('navigation', { name: 'Guide examples' })
          .getByRole('combobox', { name: 'Choose an example in ' + guide.name });
        await menu.waitFor();
        if (j) await menu.selectOption({ index: j });
        await page.waitForURL(story(guide.slug, j + 1));
        await page.getByRole('heading', { name: step.title, exact: true }).waitFor();
        assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H1');
        assert.equal(await page.locator('#cafe-source').isVisible(), false);
        assert.equal(await page.locator('#cafe-source').inputValue(), step.source);
        const svg = drawing(page);
        assert.equal(await svg.count(), 1);
        const nodes = svg.locator('[data-node-id]');
        assert.equal(await page.locator('[data-target-id]').count(), await nodes.count());
        assert.ok(await nodes.evaluateAll(cells => cells.every(cell => {
          const label = cell.querySelector('text');
          const shape = cell.querySelector('[data-node-shape]').getBoundingClientRect();
          const box = label.getBoundingClientRect();
          return box.height >= 10 && box.left >= shape.left && box.right <= shape.right;
        })), step.title);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const first = page.locator('[data-target-id]').first();
        await first.press('Enter');
        assert.equal(await first.getAttribute('aria-pressed'), 'true');
        await page.keyboard.press('Escape');
        await page.locator('#theme').click();
        assert.equal(await drawing(page).count(), 1);
        if (width === 320) await capture(page, guide.slug + '-' + (j + 1));
      }
      await page.locator('#steps a[href="#guides"]').click();
      await page.locator('.tiles').waitFor();
    }
  });
}

test('retired links reach useful pages without leaving a history loop', async t => {
  for (const javaScriptEnabled of [true, false]) {
    const page = await openPage(t, { javaScriptEnabled });
    await page.goto(url + 'animations.html');
    await page.waitForURL(url);
    assert.ok(await page.getByRole('heading', { name: 'Café orders' }).isVisible());
    await page.goto(url + '#guides/animation');
    if (!javaScriptEnabled) {
      assert.ok(await page.locator('#fallback svg').isVisible());
      continue;
    }
    await page.waitForURL(url + '#guides');
    await page.locator('.tiles a').first().click();
    await page.waitForURL(story('decisions'));
    await page.goBack();
    await page.locator('.tiles').waitFor();
    await page.goBack();
    await page.waitForURL(url);
    await page.goForward();
    await page.locator('.tiles').waitFor();
    assert.equal(await page.getByRole('slider').count(), 0);
    assert.equal(await page.getByText('Animation', { exact: true }).count(), 0);
  }
});

test('the café example traces upstream and downstream and isolates a shared tail', async t => {
  const page = await openPage(t);
  const advance = await controlClock(page);
  await visit(page, 'decisions');
  const target = id => page.locator('[data-target-id=' + id + ']');
  const press = name => page.locator('[data-view=' + name + ']').press('Enter');
  const status = () => page.locator('#viewer [role=status]').innerText();
  const pulses = drawing(page).locator('circle[data-edge-source]');
  await target('desk').hover();
  assert.equal(await pulses.count(), 0);
  await target('desk').click();
  await advance(320);
  assert.equal(await pulses.count(), 7);
  await target('pack').click();
  assert.equal(await pulses.count(), 4);
  await target('desk').press('Enter');
  await press('trace');
  for (const [name, count] of [['upstream', 3], ['both', 16], ['downstream', 13]]) {
    await press(name);
    assert.equal(await pulses.count(), count);
  }
  assert.match(await status(), /12 other nodes/);
  await press('paths');
  await target('pickup').focus();
  assert.match(await status(), /^Preview · 2 paths/);
  assert.equal(await pulses.count(), 0);
  await target('pickup').press('Enter');
  assert.equal(await pulses.count(), 5);
  await page.locator('[data-route="2"]').click();
  assert.deepEqual(await pulses.evaluateAll(nodes => nodes.map(n => n.dataset.edgeSource).sort()), ['desk', 'food', 'pack']);
  await page.keyboard.press('Escape');
  assert.match(await status(), /Downstream · Order desk/);
  await press('paths');
  await target('deliver').click();
  assert.match(await status(), /Delivery · All/);
  const input = await edit(page);
  const original = await input.inputValue();
  await input.fill(original.replace(' --> pickup[Pickup]', ''));
  assert.equal(await pulses.count(), 0);
  assert.equal(await target('pickup').count(), 0);
  assert.ok(await page.locator('#compare').isDisabled());
  await page.locator('#restore').click();
  await page.locator('#edit').click();
  await page.locator('#compare').click();
  assert.match(await status(), /2 paths from Order desk to Pickup/);
  await capture(page, 'decisions-compare');
});

test('source edits, invalid drafts, diagnostic links, clipboard and reset stay local', async t => {
  const page = await openPage(t);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText() { throw Error('unavailable'); } } });
  });
  await visit(page, 'grouping', 1);
  const input = await edit(page);
  const original = await input.inputValue();
  await input.fill(original.replace('Counter', 'Till'));
  await page.locator('#copy').click();
  assert.equal(await input.evaluate(el => el.selectionEnd - el.selectionStart), (await input.inputValue()).length);
  await input.fill(original.replace('end', ''));
  assert.equal(await drawing(page).count(), 0);
  await page.locator('#steps a').last().click();
  await page.waitForURL(story('grouping', 2));
  await page.locator('[data-target-id=order]').waitFor();
  await page.goBack();
  await page.locator('#cafe-error button').click();
  assert.ok(await input.evaluate(el => el.matches(':focus') && el.selectionStart === el.selectionEnd));
  assert.equal(await input.inputValue(), original.replace('end', ''));
  await page.locator('#restore').click();
  assert.equal(await input.inputValue(), original);
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  const label = '<img src=outside onerror=window.ran=true>';
  await input.fill('flowchart LR\n  x["' + label + '"]');
  assert.equal(await drawing(page).locator('[data-node-id=x] text').textContent(), label);
  assert.equal(await page.evaluate(() => window.ran), undefined);
  assert.deepEqual(requests, []);
  await page.reload();
  assert.equal(await (await edit(page)).inputValue(), original);
});

async function checkCounter(section, ids) {
  const svg = drawing(section);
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
    // CSS zoom introduces fractions of a pixel into Chromium’s SVG bounding boxes.
    const same = (a, b) => Math.abs(a - b) < 0.0001;
    return [...svg.querySelectorAll('path[data-edge-source]')].every(path => {
      const from = box(path.dataset.edgeSource);
      const to = box(path.dataset.edgeTarget);
      const start = path.getPointAtLength(0);
      const end = path.getPointAtLength(path.getTotalLength());
      return path.hasAttribute('marker-end') && same(start.x, from.x + from.width) &&
        same(start.y, from.y + from.height / 2) && same(end.x, to.x) && same(end.y, to.y + to.height / 2);
    });
  }), 'Counter contains the shapes, their labels and attached arrows');
}

for (const width of [1440, 390, 375, 320]) {
  test('order book and printed receipt keep separate drafts at ' + width, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    await visit(page, 'grouping', 3);
    const input = await edit(page);
    const printed = await input.inputValue();
    const gift = printed.replace('Printed receipt', 'Gift receipt');
    await input.fill(gift);
    await checkCounter(page, ['order', 'pay', 'slip']);
    const svg = drawing(page);
    const slip = svg.locator('[data-node-id=slip]');
    assert.equal(await slip.locator('text').textContent(), 'Gift receipt');
    assert.match(await slip.locator('path').getAttribute('d'), / H.* V.* Q.* Q/);
    await visit(page, 'grouping', 2);
    await checkCounter(page, ['order', 'pay']);
    await edit(page);
    const original = await input.inputValue();
    assert.ok(await svg.locator('ellipse').isVisible());
    assert.match(await svg.locator('[data-node-id=order] path').getAttribute('d'), / A/);
    await input.fill(original.replace('[(Order book)]', '[Order book]'));
    assert.ok(await svg.locator('[data-node-id=order] rect').isVisible());
    await checkCounter(page, ['order', 'pay']);
    await input.fill(original.replace(')]', ']'));
    assert.match(await page.getByRole('alert').textContent(), /Line 3, column 10/);
    assert.equal(await svg.count(), 0);
    await input.fill(original.replace('Order book', 'Orders'));
    await page.locator('#restore').click();
    assert.equal(await input.inputValue(), original);
    assert.ok(await svg.locator('ellipse').isVisible());
    await visit(page, 'grouping', 3);
    await edit(page);
    assert.equal(await input.inputValue(), gift);
    await input.fill(gift.replace('}', ''));
    assert.match(await page.getByRole('alert').textContent(), /Line 3, column 39/);
    assert.equal(await svg.count(), 0);
    await input.fill(gift);
    assert.equal(await page.getByRole('alert').textContent(), '');
    await page.locator('#restore').click();
    assert.equal(await input.inputValue(), printed);
    assert.equal(await slip.locator('text').textContent(), 'Printed receipt');
  });
}

test('nested café stations follow the source', async t => {
  const page = await openPage(t);
  await visit(page, 'grouping', 5);
  const last = drawing(page);
  await (await edit(page)).fill(guides[1].steps[4].source.replace('Drinks', 'Coffee bar'));
  assert.equal(await last.locator('[data-subgraph-id="drinks"] text').textContent(), 'Coffee bar');
  assert.ok(await last.evaluate(section => {
    const box = id => section.querySelector('[data-subgraph-id=' + id + '] rect').getBBox();
    const kitchen = box('back');
    return [box('food'), box('drinks')].every(b => b.x > kitchen.x && b.y > kitchen.y &&
      b.x + b.width < kitchen.x + kitchen.width && b.y + b.height < kitchen.y + kitchen.height);
  }));
  assert.equal(await last.locator('path[data-edge-target="pickup"]').count(), 2);
});

for (const width of [1440, 390]) {
  test(`oven routes keep their stroke, endpoints and independent drafts at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });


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
            Math.abs(point.x - target.x) < 0.0001 && Math.abs(point.y - target.y - target.height / 2) < 0.0001,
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
      await visit(page, 'decisions', step + 1);
      const section = drawing(page);
      const editor = await edit(page);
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
      assert.match(await page.getByRole('alert').textContent(), /Line 2, column 2[01]/);
      assert.equal(await section.count(), 0);
      await visit(page, 'decisions', dotted ? 4 : 3);
      assert.ok(await drawing(page).isVisible());
      await visit(page, 'decisions', step + 1);
      await editor.fill(open);
      await checkRoute(section, dotted, false);
      await page.locator('#restore').click();
      assert.equal(await editor.inputValue(), original);
      assert.equal(await page.getByRole('alert').textContent(), '');
      await checkRoute(section, dotted, true);
    }
  });
}

test('the shared viewer preserves a preparation hexagon beside a decision', async t => {
  const page = await openPage(t);
  await visit(page, 'decisions', 2);
  const section = drawing(page);
  await (await edit(page)).fill('flowchart LR\n  prep{{Preheat oven}} --> hot{Ready?}');
  assert.deepEqual(await section.locator('polygon').evaluateAll(shapes =>
    shapes.map(shape => shape.points.numberOfItems)), [6, 4]);
  assert.equal(await section.locator('[data-node-id="prep"] text').textContent(), 'Preheat oven');
  assert.equal(await section.locator('[data-node-id="hot"] text').textContent(), 'Ready?');
  assert.equal(await section.locator('[data-node-id="hot"] text').evaluate(text => getComputedStyle(text).fontSize), '16px');
});

test('opposing arrows keep their separate side ports', async t => {
  const page = await openPage(t);
  await visit(page, 'decisions', 2);
  const first = drawing(page);
  await (await edit(page)).fill('flowchart LR\nA --> B --> A');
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

test('cake loops, answer labels and the edited finish stay visible', async t => {
  const page = await openPage(t);
  for (const n of [2, 5, 6]) {
    await visit(page, 'decisions', n);
    const svg = drawing(page);
    assert.deepEqual(await svg.locator('text[data-edge-source=wet]').allTextContents(), ['Yes', 'No']);
    assert.equal(await svg.locator('polygon').count(), 1);
    const loop = svg.locator('path[data-edge-source=bake][data-edge-target=test]');
    if (n === 2) assert.equal(await loop.count(), 0);
    else assert.ok(await loop.evaluate(path => {
      const node = id => path.ownerSVGElement.querySelector('[data-node-id=' + id + '] rect').getBBox();
      const left = node('test'), right = node('bake');
      const from = path.getPointAtLength(0), to = path.getPointAtLength(path.getTotalLength());
      const box = path.getBBox();
      return from.x === right.x && to.x === left.x + left.width &&
        box.y + box.height > left.y + left.height && box.y + box.height < path.ownerSVGElement.viewBox.baseVal.height;
    }));
  }
  const input = await edit(page);
  const source = (await input.inputValue()).replace('Add frosting and candles', 'Add strawberries');
  await input.fill(source);
  assert.equal(await drawing(page).locator('[data-node-id=party] text').textContent(), 'Add strawberries');
  await input.fill(source.replace('bake --> test', 'bake --> timer'));
  assert.equal(await drawing(page).locator('path[data-edge-source=bake]').getAttribute('data-edge-target'), 'timer');
});

test('each palette changes actual paint, preserves edits and copies the full source', async t => {
  const page = await openPage(t);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText(text) { window.copied = text; } } });
  });
  await visit(page, 'styling');
  const input = await edit(page);
  assert.equal(await page.locator('#palettes button[aria-pressed=true]').innerText(), 'Default');
  const recipe = (await input.inputValue()).replace('Mix', 'Stir');
  await input.fill(recipe);
  const choose = name => page.locator('#palettes').getByRole('button', { name }).click();
  const svg = drawing(page);
  const mix = svg.locator('[data-node-id=mix]');
  for (const scheme of ['dark', 'light']) {
    if (scheme === 'light') await page.locator('#theme').click();
    const seen = new Set();
    for (const name of ['Default', 'Cobalt', 'Apricot', 'Orchid']) {
      await choose(name);
      const text = await input.inputValue();
      assert.equal(await mix.locator('text').textContent(), 'Stir');
      assert.ok(text.endsWith(recipe));
      const paint = await mix.locator('rect').getAttribute('fill');
      const swatch = page.locator('#palettes button[aria-pressed=true] span');
      assert.equal(await swatch.evaluate(el => getComputedStyle(el).backgroundColor),
        await mix.locator('rect').evaluate(el => getComputedStyle(el).fill));
      seen.add(paint);
      if (name === 'Default') assert.equal(text, recipe);
      else {
        for (const [key, selector, attribute] of [['primaryColor', 'rect', 'fill'],
          ['primaryBorderColor', 'rect', 'stroke'], ['primaryTextColor', 'text', 'fill']]) {
          const value = await mix.locator(selector).getAttribute(attribute);
          assert.ok(text.includes(key + ': "' + value + '"'));
        }
        const line = await svg.locator('path[marker-end]').first().getAttribute('stroke');
        assert.ok(text.includes('lineColor: "' + line + '"'));
        assert.ok(await svg.locator('path[marker-end]').evaluateAll(edges => edges.every(edge => {
          const marker = edge.getRootNode().getElementById(edge.getAttribute('marker-end').slice(5, -1));
          return marker.querySelector('path').getAttribute('fill') === edge.getAttribute('stroke');
        })));
      }
      await page.locator('#copy').click();
      assert.equal(await page.evaluate(() => window.copied), text);
      await page.locator('#edit').click();
      await capture(page, 'style-' + scheme + '-' + name);
      await edit(page);
    }
    assert.equal(seen.size, 4);
  }
  const custom = (await input.inputValue()).replace('#f3e7ff', '#e3dcff');
  await input.fill(custom);
  await choose('Cobalt');
  await choose('Orchid');
  assert.equal(await input.inputValue(), custom);
  await input.fill(custom + '\n  mix -->');
  await choose('Default');
  assert.equal(await input.inputValue(), recipe + '\n  mix -->');
  assert.equal(await svg.count(), 0);
  await choose('Orchid');
  assert.equal(await input.inputValue(), custom + '\n  mix -->');
  await page.locator('#restore').click();
  assert.equal(await mix.locator('text').textContent(), 'Mix');
});

test('lemonade source exercises keep each draft and recolor text, fills and lines', async t => {
  const page = await openPage(t);
  await visit(page, 'styling', 2);
  const input = await edit(page);
  await input.fill((await input.inputValue()).replace('#fff095', '#ffcfde'));
  await visit(page, 'styling', 3);
  await edit(page);
  await input.fill((await input.inputValue()).replace('#54370c', '#194234'));
  const node = drawing(page).locator('[data-node-id=a]');
  assert.equal(await node.locator('text').getAttribute('fill'), '#194234');
  await visit(page, 'styling', 4);
  await edit(page);
  await input.fill((await input.inputValue()).replace('#fff095', '#c9efbc')
    .replace('#8f600e', '#215c3a').replace('#54370c', '#215c3a').replace('#638672', '#235439'));
  assert.equal(await node.locator('rect').getAttribute('fill'), '#c9efbc');
  assert.equal(await node.locator('rect').getAttribute('stroke'), '#215c3a');
  assert.equal(await node.locator('text').getAttribute('fill'), '#215c3a');
  assert.equal(await drawing(page).locator('path[marker-end]').first().getAttribute('stroke'), '#235439');
  await visit(page, 'styling', 2);
  assert.equal(await node.locator('rect').getAttribute('fill'), '#ffcfde');
});

for (const width of [1440, 390]) {
  test(`guide edits keep measured text, icons and both marker ends local at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    await visit(page, 'styling', 2);
    const first = drawing(page);
    const editor = await edit(page);
    const source = 'flowchart LR\nbar[Barista] <--> food[Kitchen]\nstyle bar fill:#ffeecc\nicon bar coffee\nicon food chef';
    for (const [prefix, color] of [['', '#798d82'], [guides[2].steps[3].source.split('flowchart')[0], '#638672']]) {
      await editor.fill(prefix ? prefix + 'flowchart LR\na <--> b' : source);
      const colors = await first.locator('path[marker-start]').evaluate(path =>
        ['marker-start', 'marker-end'].map(attribute => {
          const marker = path.getRootNode().getElementById(path.getAttribute(attribute).slice(5, -1));
          return marker?.ownerSVGElement === path.ownerSVGElement && marker.querySelector('path').getAttribute('fill');
        }));
      assert.deepEqual(colors, [color, color]);
    }
    await editor.fill(source);
    assert.equal(await first.locator('[data-node-id="bar"] > rect').getAttribute('fill'), '#ffeecc');
    assert.equal(await first.locator('[role="presentation"]').count(), 2);
    assert.ok(await first.locator('[data-node-id]').evaluateAll(nodes => nodes.every(node =>
      node.querySelector('[role="presentation"]').getBoundingClientRect().right <
      node.querySelector('text').getBoundingClientRect().left)));
    await capture(page, `guide-icons-${width}`);
    await editor.fill(source.replace('coffee', 'whisk'));
    assert.match(await page.getByRole('alert').textContent(), /Line 4.*whisk/);
    assert.equal(await first.count(), 0);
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
    if (width === 390) assert.ok(await page.locator('.viewport').evaluate(el => el.scrollWidth > el.clientWidth));
    await page.locator('#restore').click();
    assert.equal(await editor.inputValue(), guides[2].steps[1].source);
  });

  test(`group arrows leave the frame and recover after an edit at ${width}px`, async t => {
    const page = await openPage(t, { viewport: { width, height: 844 } });
    await visit(page, 'grouping');
    const section = page.locator('#cafe');
    const editor = await edit(page);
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
    assert.equal(await drawing(page).count(), 0);
    assert.match(await page.getByRole('alert').textContent(), /Line/);
    await editor.fill(source);
    assert.ok(await arrow.evaluate(path => path.getTotalLength() > 0));
    await page.locator('#restore').click();
    assert.equal(await editor.inputValue(), guides[1].steps[0].source);
  });
}

test('mobile style comparison keeps the same region and restores incomplete recipes', async t => {
  const page = await openPage(t, { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  await visit(page, 'styling');
  const pane = page.locator('#viewer .viewport');
  await page.locator('#plus').tap();
  const scale = await page.locator('#scale').textContent();
  await pane.evaluate(el => { el.scrollLeft = 250; });
  for (const selector of ['#palettes button:nth-child(3)', '#theme', '#palettes button:first-child']) {
    await page.locator(selector).tap();
    assert.equal(await pane.evaluate(el => el.scrollLeft), 250);
    assert.equal(await page.locator('#scale').textContent(), scale);
  }
  const input = await edit(page);
  const broken = '---\nconfig:\n';
  await input.fill(broken);
  await page.locator('#palettes button').last().tap();
  assert.equal(await input.inputValue(), broken);
  assert.match(await page.locator('#feedback').textContent(), /Close the settings block/);
});

test('quiet focus transfers, clears and never revives older arrows', async t => {
  const page = await openPage(t);
  await visit(page, 'decisions');
  const svg = drawing(page);
  const target = id => page.locator('[data-target-id=' + id + ']');
  const rest = await svg.evaluate(el => el.outerHTML);
  await target('desk').hover();
  assert.equal(await svg.locator('path[marker-end*="incoming"]').count(), 3);
  assert.equal(await svg.locator('path[marker-end*="outgoing"]').count(), 4);
  await target('pack').hover();
  await target('desk').focus();
  assert.equal(await svg.locator('circle[data-edge-source]').count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await svg.evaluate(el => el.outerHTML), rest);
  await target('pack').focus();
  await target('pack').blur();
  assert.equal(await svg.evaluate(el => el.outerHTML), rest);
  await target('desk').click();
  await target('pack').hover();
  assert.equal(await target('desk').getAttribute('aria-pressed'), 'true');
  await target('pack').click();
  await target('pack').click();
  assert.equal(await svg.evaluate(el => el.outerHTML), rest);
  await target('desk').click();
  await svg.click({ position: { x: 4, y: 4 } });
  assert.equal(await svg.evaluate(el => el.outerHTML), rest);
});

test('touch and reduced motion keep the selected anchor across Focus and Trace', async t => {
  const page = await openPage(t, { isMobile: true, hasTouch: true, reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  await visit(page, 'decisions');
  const desk = page.locator('[data-target-id=desk]');
  const status = page.locator('#viewer [role=status]');
  for (const scheme of ['dark', 'light']) {
    if (scheme === 'light') await page.locator('#theme').tap();
    await desk.tap();
    await page.locator('[data-view=trace]').tap();
    await page.locator('[data-view=downstream]').tap();
    assert.match(await status.innerText(), /12 other nodes/);
    await page.locator('[data-view=focus]').tap();
    assert.equal(await desk.getAttribute('aria-pressed'), 'true');
    assert.match(await status.innerText(), /7 other nodes/);
    await page.locator('#compare').tap();
    await page.locator('[data-route="2"]').tap();
    assert.match(await status.innerText(), /Path 2 · 3 hops/);
    assert.equal(await drawing(page).locator('circle[data-edge-source], [data-completion-node-id]').count(), 0);
    await capture(page, 'guide-paths-' + scheme);
  }
});

// Check the displayed geometry in SVG units. Viewport zoom must scale the tips
// together with the shapes, including when a phone fits the whole diagram.
async function connections(svg) {
  return svg.locator('path[data-edge-target]').evaluateAll(paths => paths.map(path => {
    const drawing = path.ownerSVGElement;
    const rect = id => drawing.querySelector('[data-node-id="' + id + '"] rect').getBBox();
    const from = rect(path.dataset.edgeSource);
    const to = rect(path.dataset.edgeTarget);
    const start = path.getPointAtLength(0);
    const end = path.getPointAtLength(path.getTotalLength());
    const marker = drawing.querySelector(path.getAttribute('marker-end').slice(4, -1));
    const onFace = (p, r, x) => Math.abs(p.x - x) < 0.001 && p.y > r.y && p.y < r.y + r.height;
    if (!onFace(start, from, from.x + from.width) || !onFace(end, to, to.x) ||
        marker.getAttribute('refX') !== '11' || !marker.querySelector('path').getAttribute('d').includes('L11 4') ||
        getComputedStyle(path).stroke === 'none') throw Error('Detached or missing arrow');
    return [path.dataset.edgeSource, Math.round(end.x), Math.round(end.y)];
  }));
}

test('a manually entered tint survives a round trip through its matching theme', async t => {
  const page = await openPage(t);
  for (const [step, light, dark] of [[5, '#ffeecc', '#80481c'], [7, '#b1e0cf', '#35655a']]) {
    await visit(page, 'styling', step);
    const input = await edit(page);
    const original = await input.inputValue();
    const custom = original.replace(light, dark).replace('Mix', 'Blend');
    if (step === 5) await page.locator('#change-example').click();
    await input.fill(custom);
    await page.locator('#theme').click();
    assert.ok(await page.locator('#change-example').isHidden());
    await visit(page, 'decisions');
    await visit(page, 'styling', step);
    await page.locator('#theme').click();
    await edit(page);
    assert.equal(await input.inputValue(), custom);
    await page.locator('#restore').click();
    assert.equal(await input.inputValue(), original);
    await page.locator('#theme').click();
    assert.equal(await input.inputValue(), original.replace(light, dark));
    assert.ok(await page.locator('#change-example').isVisible());
  }
});

for (const width of [1440, 320]) {
  test('Check cake has two separate arrivals and a reversible cooling branch at ' + width, async t => {
    const page = await openPage(t, { viewport: { width, height: 900 }, hasTouch: true });
    await visit(page, 'decisions', 7);
    const input = page.locator('#cafe-source');
    const original = await input.inputValue();
    const svg = drawing(page);
    const change = page.getByRole('button', { name: 'Remove cooling branch' });
    const restore = page.getByRole('button', { name: 'Restore cooling branch' });
    for (const scheme of ['dark', 'light']) {
      if (scheme === 'light') await page.locator('#theme').click();
      if (width === 320) await page.locator('#scale').tap();
      assert.deepEqual(await connections(svg), [['bake', 285, 47], ['cool', 285, 59]]);
      assert.ok(await page.locator('.viewport').evaluate(pane => pane.scrollWidth <= pane.clientWidth + 1));
      const raw = await page.evaluate(async ({ source, colorScheme }) => {
        const { execute } = await import('./engine/index.mjs');
        const result = await execute({ protocolVersion: 1, operation: 'render', source, colorScheme });
        const doc = new DOMParser().parseFromString(result.svg, 'image/svg+xml');
        return {
          paths: Array.from(doc.querySelectorAll('path[data-edge-source]'), path => path.getAttribute('d')),
          active: doc.querySelectorAll('script, [tabindex], animate, [data-target-id]').length,
        };
      }, { source: original, colorScheme: scheme });
      assert.equal(raw.active, 0);
      assert.deepEqual(await svg.locator('path[data-edge-source]').evaluateAll(paths =>
        paths.map(path => path.getAttribute('d'))), raw.paths);
      await capture(page, 'arrivals-' + scheme + '-' + width);
      await change.tap();
      assert.equal(await input.inputValue(), original.split('\n').slice(0, 2).join('\n'));
      assert.deepEqual(await connections(svg), [['bake', 249, 47]]);
      await restore.press('Enter');
      assert.ok(await change.evaluate(el => el.matches(':focus')));
      assert.equal(await input.inputValue(), original);
    }
  });

  test('long labels expand the step without shrinking letters at ' + width, async t => {
    const page = await openPage(t, { viewport: { width, height: 900 } });
    await visit(page, 'styling', 6);
    const svg = drawing(page);
    const desk = svg.locator('[data-node-id=desk]');
    const measure = () => desk.locator('rect').evaluate(el => el.getBBox().width);
    const original = await measure();
    const scale = await page.locator('#scale').innerText();
    await page.getByRole('button', { name: 'Use long label' }).press('Enter');
    const label = 'Café Østerbro — Vérification des commandes à emporter';
    assert.ok((await page.locator('#cafe-source').inputValue()).includes('desk["' + label + '"]'));
    assert.equal(await page.locator('#scale').innerText(), scale);
    assert.ok(await measure() >= original + 160);
    assert.equal(await desk.locator('text').textContent(), label);
    assert.ok(await desk.evaluate(node => {
      const box = node.querySelector('rect').getBBox();
      const text = node.querySelector('text');
      const bounds = text.getBBox();
      return !text.children.length && getComputedStyle(text).fontSize === '16px' &&
        bounds.x > box.x && bounds.x + bounds.width < box.x + box.width;
    }));
    assert.equal((await connections(svg)).length, 2);
    if (width === 320) {
      const pane = page.locator('.viewport');
      assert.ok(await pane.evaluate(el => el.scrollWidth > el.clientWidth));
      await svg.locator('[data-node-id=kitchen]').scrollIntoViewIfNeeded();
      assert.ok(await pane.evaluate(el => el.scrollLeft > 0));
    }
    await capture(page, 'long-label-' + width);
    await page.getByRole('button', { name: 'Use short label' }).click();
    assert.equal(await measure(), original);
  });

  test('Mix alone changes color and icons alone take up space at ' + width, async t => {
    const page = await openPage(t, { viewport: { width, height: 900 }, hasTouch: true });
    const svg = drawing(page);
    const change = page.locator('#change-example');
    const input = page.locator('#cafe-source');
    const paint = id => svg.locator('[data-node-id=' + id + '] > rect').getAttribute('fill');
    const contrast = id => svg.locator('[data-node-id=' + id + ']').evaluate(node => {
      function luminance(selector) {
        const [r, g, b] = getComputedStyle(node.querySelector(selector)).fill.match(/\d+/g)
          .map(c => Number(c) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const ink = luminance('text');
      const fill = luminance('[data-node-shape]');
      return (Math.max(ink, fill) + 0.05) / (Math.min(ink, fill) + 0.05);
    });
    const geometry = () => svg.evaluate(el => Array.from(el.querySelectorAll('[data-node-shape],path[data-edge-source],text'),
      part => {
        const { x, y, width, height } = part.getBBox();
        return [x, y, width, height, part.getAttribute('d'), getComputedStyle(part).stroke];
      }));
    const fills = () => svg.locator('[data-node-id] rect').evaluateAll(rects =>
      rects.map(rect => getComputedStyle(rect).fill));
    const widths = () => svg.locator('[data-node-id] > rect').evaluateAll(rects =>
      rects.map(rect => Number(rect.getAttribute('width'))));
    for (const [scheme, mix, bar] of [['light', '#ffeecc', '#b1e0cf'], ['dark', '#80481c', '#35655a']]) {
      await visit(page, 'styling', 5);
      if (scheme === 'dark') await page.locator('#theme').click();
      const source = await input.inputValue();
      assert.equal(source, 'flowchart LR\n  a(Squeeze) --> b[Mix] --> c(Serve) --> sale[Sale]\n  style b fill:' + mix);
      const positions = await geometry();
      const colors = await fills();
      assert.equal(await paint('b'), mix);
      assert.ok(await contrast('b') >= 4.5);
      assert.notEqual(await paint('sale'), mix);
      assert.equal((await connections(svg)).length, 3);
      await capture(page, 'mix-' + scheme + '-' + width);
      await change.tap();
      const plain = await fills();
      assert.deepEqual(colors.map((c, i) => c !== plain[i]), [false, true, false, false]);
      assert.deepEqual(await geometry(), positions);
      assert.equal(await input.inputValue(), source.split('\n').slice(0, 2).join('\n'));
      await change.tap();
      assert.equal(await input.inputValue(), source);

      await visit(page, 'styling', 7);
      if (scheme === 'dark') await page.locator('#theme').click();
      const original = await input.inputValue();
      assert.ok(original.endsWith('icon bar coffee\nicon food chef'));
      const icons = svg.locator('[role=presentation]');
      assert.equal(await icons.count(), 2);
      assert.equal(await paint('bar'), bar);
      assert.ok(await contrast('bar') >= 4.5);
      const expanded = await widths();
      assert.deepEqual(expanded, [147, 150]);
      await capture(page, 'stations-' + scheme + '-' + width);
      await change.tap();
      assert.equal(await icons.count(), 0);
      assert.deepEqual(await widths(), expanded.map(w => w - 44));
      assert.equal(await paint('bar'), bar);
      assert.deepEqual(await svg.locator('text').allTextContents(), ['Barista', 'Kitchen']);
      assert.equal((await connections(svg)).length, 1);
      await change.tap();
      assert.equal(await input.inputValue(), original);
    }
    // Original author color also remains a valid manual edit in either theme.
    await edit(page);
    const custom = (await input.inputValue()).replace('#35655a', '#758785');
    await input.fill(custom);
    assert.ok(await change.isHidden());
    await page.locator('#theme').click();
    assert.equal(await input.inputValue(), custom);
    assert.equal(await paint('bar'), '#758785');
    await input.fill(custom.split('\n').slice(0, 3).join('\n'));
    assert.equal(await paint('bar'), '#758785');
    assert.equal(await svg.locator('[role=presentation]').count(), 0);
  });

  test('custom edits and all four diagnostics stay local at ' + width, async t => {
    const page = await openPage(t, { viewport: { width, height: 900 } });
    for (const [slug, n, from, to, error] of [
      ['styling', 5, '#ffeecc', '#gggggg', /Line 3.*hex fill/],
      ['styling', 6, '"]', '"', /Line 2/],
      ['styling', 7, 'coffee', 'whisk', /Line 4.*whisk/],
      ['decisions', 7, 'cool[Let it cool] --> check', 'cool[Let it cool] -->', /Line 3.*target/],
    ]) {
      await visit(page, slug, n);
      const change = page.locator('#change-example');
      const input = await edit(page);
      const original = await input.inputValue();
      if (n === 6) await change.click();
      const valid = await input.inputValue();
      const broken = valid.replace(from, to);
      await input.fill(broken);
      assert.match(await page.getByRole('alert').innerText(), error);
      assert.equal(await drawing(page).count(), 0);
      assert.ok(await change.isHidden());
      await visit(page, slug, 1);
      assert.equal(await drawing(page).count(), 1);
      assert.ok(await change.isHidden());
      await visit(page, slug, n);
      assert.equal(await input.inputValue(), broken);
      await input.fill(valid);
      assert.equal(await drawing(page).count(), 1);
      await page.locator('#restore').click();
      assert.equal(await input.inputValue(), original);
      assert.ok(await change.isVisible());
    }
  });
}
