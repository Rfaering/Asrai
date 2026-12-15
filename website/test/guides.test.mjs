import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browser, url, capture, controlClock, interceptFrame } from '../browser-tools.mjs';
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

test('four keyboard-accessible tiles, direct URLs, reload, back and twelve live previews', async t => {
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
    assert.equal(await page.locator('.lesson').count(), 3);
    for (let n = 1; n <= 3; n++) {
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
    await page.waitForURL(story(topics[(i + 1) % topics.length]));
    await enter(page.locator('.story-nav a').first());
    await page.waitForSelector('.tiles');
  }
  assert.deepEqual(errors, []);
});

test('both cake branches stay visible, and the edited loop uses a separate lane', async t => {
  const page = await openPage(t);
  await page.goto(story('decisions'));
  for (const n of [1, 2, 3]) {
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
  const last = lesson(page, 3);
  const edit = guides[0].steps[2].source.replace('Add frosting and candles', 'Add strawberries');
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

test('nested café stations and independent lemonade palettes follow the source', async t => {
  const page = await openPage(t);
  await page.goto(story('grouping'));
  const last = lesson(page, 3);
  await last.locator('textarea').fill(guides[2].steps[2].source.replace('Drinks', 'Coffee bar'));
  assert.equal(await last.locator('[data-subgraph-id="drinks"] text').textContent(), 'Coffee bar');
  assert.ok(await last.evaluate(section => {
    const box = id => section.querySelector('[data-subgraph-id=' + id + '] rect').getBBox();
    const kitchen = box('back');
    return [box('food'), box('drinks')].every(b => b.x > kitchen.x && b.y > kitchen.y &&
      b.x + b.width < kitchen.x + kitchen.width && b.y + b.height < kitchen.y + kitchen.height);
  }));
  assert.equal(await last.locator('path[data-edge-target="pickup"]').count(), 2);
  await page.goto(story('styling'));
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

test('parcel timestamps, exclusive playback, editing, seek, completion and replay', async t => {
  const page = await openPage(t);
  const advance = await controlClock(page);
  await page.goto(story('animation'));
  const [light, send, deliver] = [1, 2, 3].map(n => lesson(page, n));
  assert.deepEqual(await page.getByRole('slider').evaluateAll(inputs => inputs.map(i => [i.value, i.max])),
    [['0', '2500'], ['0', '2800'], ['0', '5500']]);
  const shop = light.locator('[data-node-id="shop"] rect');
  await enter(light.locator('.play'));
  await advance(499);
  assert.equal(await shop.getAttribute('fill'), '#eff6ff');
  await advance(500);
  assert.equal(await shop.getAttribute('fill'), '#fde68a');
  await enter(send.locator('.play'));
  await advance(1000);
  assert.equal(await light.locator('input').inputValue(), '500');
  const marker = send.locator('[data-animation-marker]');
  assert.equal(await marker.getAttribute('cx'), '112');
  await advance(1750);
  assert.equal(await marker.getAttribute('cx'), '136');
  await send.getByRole('slider').press('End');
  assert.equal(await send.locator('input').inputValue(), '2800');
  assert.equal(await send.locator('.play-label').textContent(), 'Replay');
  await seek(send, 1250);
  await enter(send.locator('.play'));
  await enter(send.locator('.play'));
  await advance(2200);
  assert.equal(await send.locator('input').inputValue(), '1250');
  await seek(send, 2000);
  assert.equal(await send.locator('[data-node-id="depot"] rect').getAttribute('fill'), '#fde68a');
  assert.equal(await send.locator('[data-completion-node-id="shop"]').count(), 1);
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
  await deliver.locator('textarea').fill(guides[1].steps[2].source.replace('2700ms', '3500ms'));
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
  const light = lesson(page, 1);
  const deliver = lesson(page, 3);
  await enter(light.locator('.play'));
  await advance(999);
  assert.equal(await light.locator('input').inputValue(), '0');
  await advance(1500);
  assert.equal(await light.locator('input').inputValue(), '1000');
  await advance(2500);
  assert.equal(await light.locator('input').inputValue(), '2500');
  await enter(deliver.locator('.play'));
  await advance(3500);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await advance(5000);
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
