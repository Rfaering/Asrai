import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { root } from '../../../evaluation/lib/io.mjs';

export async function verifyPlayback(page, url) {
  const sample = 'frame-authored-storyboard-0ms';
  const play = page.locator('#play');
  const slider = page.getByRole('slider', { name: 'Frame time' });
  const advance = ms => page.evaluate(time => window.advance(time), ms);
  const seek = ms => slider.evaluate((input, time) => {
    input.value = time;
    input.dispatchEvent(new Event('input'));
  }, ms);
  async function frame(ms, verdict = 'pass') {
    await page.waitForFunction(time => document.querySelector('#timeline').valueAsNumber === time &&
      document.querySelector('#response img')?.naturalWidth > 0, ms, { polling: 20 });
    assert.equal(await page.locator('#case-meta').textContent(), `Animation · ${ms} ms`);
    assert.equal(await page.locator('#expected [data-verdict]').getAttribute('data-verdict'), verdict);
    assert.equal(await page.locator('[data-operation="renderFrame"] [data-verdict]').getAttribute('data-verdict'), verdict);
    return page.locator('#response details pre').first().textContent();
  }

  await page.locator(`[data-case-id="${sample}"]`).click();
  assert.equal(await slider.getAttribute('max'), '3000');
  await frame(0);
  await page.evaluate(() => {
    let time = 0, callback;
    performance.now = () => time;
    window.requestAnimationFrame = next => { callback = next; return 1; };
    window.cancelAnimationFrame = () => { callback = undefined; };
    window.advance = ms => {
      time += ms;
      const step = callback;
      callback = undefined;
      step?.(time);
    };
  });
  await seek(1000);
  const midpoint = await frame(1000);
  assert.match(midpoint, /data-animation-marker/);
  await slider.press('Home');
  await frame(0);
  await play.press('Enter');
  await advance(750);
  const preview = await frame(750, 'none');
  assert.match(preview, /data-animation-marker/);
  assert.notEqual(preview, midpoint);
  await advance(250);
  assert.equal(await frame(1000), midpoint);
  await play.press('Enter');
  await advance(4000);
  assert.equal(await frame(1000), midpoint);
  assert.match(page.url(), /case=frame-authored-storyboard-1000ms&phase=renderFrame$/);
  await page.screenshot({ path: resolve(root, 'artifacts/explorer-frames/paused-1000ms.png'), fullPage: true });

  await play.press('Enter');
  await advance(1000);
  await frame(2000);
  await advance(1250);
  assert.match(await frame(3000), /data-completion-node-id="merged"/);
  assert.equal(await play.textContent(), 'Replay');
  await advance(500);
  await frame(3000);
  await play.press('Enter');
  await frame(0);

  // Hold a real response even after cancellation. A later selection must win.
  await page.evaluate(() => {
    const fetch = window.fetch;
    window.fetch = async (...args) => {
      const response = await fetch(...args);
      if (String(args[0]).endsWith('timestampMs=1000')) {
        const body = await response.text();
        await new Promise(resolve => { window.release = resolve; });
        return new Response(body);
      }
      return response;
    };
  });
  await advance(1000);
  await page.waitForFunction(() => window.release, null, { polling: 20 });
  await seek(750);
  assert.equal(await frame(750, 'none'), preview);
  await page.evaluate(() => window.release());
  assert.equal(await frame(750, 'none'), preview);
  assert.match(await page.locator('#expected').textContent(), /Preview only/);
  assert.equal(await page.locator('#case-list [aria-pressed="true"]').count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const time of ['-1', '1.5', '3001', '']) {
    const response = await fetch(new URL(`api/run?case=${sample}&operation=renderFrame&timestampMs=${time}`, url));
    assert.equal(response.status, 400);
  }
  console.log('Explorer playback passed arbitrary seek, verdict parity, pause, replay and late responses.');
}
