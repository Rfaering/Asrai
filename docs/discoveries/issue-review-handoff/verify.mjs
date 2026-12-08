import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../../reference/node_modules/playwright/index.mjs';
import { durationMs, renderHandoff, sampleHandoff } from './handoff.mjs';
import { servePreview } from './preview.mjs';

const evidence = fileURLToPath(new URL('./evidence/', import.meta.url));
const artifacts = fileURLToPath(new URL('../../../artifacts/', import.meta.url));
const frames = [[450, 'highlight'], [850, 'emergence'], [1550, 'flight'], [2100, 'entry'], [2600, 'drawing'], [3200, 'complete']];
const clip = join(evidence, 'handoff.mp4');
const keyFrame = (time, phase) => join(evidence, `${time}ms-${phase}.png`);

assert.equal(sampleHandoff(200).highlight, 0);
assert.ok(sampleHandoff(300).highlight < sampleHandoff(500).highlight);
assert.equal(sampleHandoff(650).ball, undefined);
assert.ok(sampleHandoff(850).ball.radius < sampleHandoff(1050).ball.radius);
assert.equal(sampleHandoff(1050).ball.x, 112);
const movement = (start, end) => sampleHandoff(end).ball.x - sampleHandoff(start).ball.x;
assert.ok(movement(1050, 1150) < movement(1550, 1650));
assert.ok(movement(1550, 1650) > movement(2100, 2200));
assert.ok(sampleHandoff(2100).ball.x > 160);
assert.ok(sampleHandoff(2100).ball.radius < sampleHandoff(1550).ball.radius);
assert.equal(sampleHandoff(2249).receive.toFixed(5), '1.00000');
assert.equal(sampleHandoff(2250).receive, 1);
assert.equal(sampleHandoff(2250).ball, undefined);
assert.equal(sampleHandoff(2400).check, 0);
assert.ok(sampleHandoff(2600).check > 0 && sampleHandoff(2600).check < 1);
assert.equal(sampleHandoff(2820).check, 1);
assert.equal(renderHandoff(durationMs), renderHandoff(durationMs + 1));
assert.throws(() => sampleHandoff(-1), TypeError);
assert.throws(() => sampleHandoff(1.5), TypeError);
const flight = renderHandoff(1550);
for (const time of [3200, 0, 2600, 2250, 1550]) renderHandoff(time);
assert.equal(renderHandoff(1550), flight);

const browser = await chromium.launch();
const preview = await servePreview(0);
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 610 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.clock.install();
  await page.goto(`${preview.url}#t=1550`);
  const frame = page.locator('#frame');
  await frame.locator('[data-handoff-ball]').waitFor();
  const expectedFlight = await frame.innerHTML();
  const scrub = page.locator('#scrub');
  const time = page.locator('#time');
  const play = page.locator('#play');
  const seek = ms => scrub.evaluate((input, value) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }, ms);
  const checkmark = frame.locator('[data-drawn-check="issue"]');
  const checkLength = () => checkmark.evaluate(path => path.getTotalLength());
  const geometry = () => frame.locator('[data-node-shape], [data-edge-source]').evaluateAll(elements =>
    elements.map(el => ['x', 'y', 'width', 'height', 'd'].map(name => el.getAttribute(name))));
  await seek(0);
  const baseline = await geometry();
  assert.deepEqual(baseline, [
    [null, null, null, null, 'M112 40 L160 40'],
    ['16', '16', '96', '48', null],
    ['160', '16', '96', '48', null],
  ]);
  await seek(2600);
  const partialCheck = await checkLength();
  await seek(3200);
  assert.equal(await frame.locator('[data-drawn-check]').count(), 1);
  const completedCheck = await checkLength();
  assert.ok(partialCheck > 0 && completedCheck > partialCheck);
  assert.deepEqual(await geometry(), baseline);
  await seek(2320);
  assert.equal(await frame.locator('[data-handoff-ball], [data-drawn-check]').count(), 0);
  await time.fill('1550');
  await time.press('Enter');
  assert.equal(await frame.innerHTML(), expectedFlight);
  await seek(1550);
  await play.click();
  await page.clock.runFor(280);
  await play.click();
  const paused = Number(await time.inputValue());
  assert.ok(paused > 1550 && paused < 2250);
  const pausedSvg = await frame.innerHTML();
  await page.clock.runFor(650);
  assert.equal(Number(await time.inputValue()), paused);
  await seek(paused);
  assert.equal(await frame.innerHTML(), pausedSvg);
  await play.click();
  await page.clock.runFor(2300);
  assert.equal(Number(await time.inputValue()), durationMs);
  assert.equal(await play.textContent(), 'Replay');
  await play.click();
  assert.ok(Number(await time.inputValue()) < 200);
  await time.focus();
  assert.equal(await play.textContent(), 'Play');
  await page.setViewportSize({ width: 360, height: 480 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await page.setViewportSize({ width: 960, height: 610 });
  assert.deepEqual(pageErrors, []);
  console.log(`Timestamp, geometry timing, deep link, scrub, pause, replay and mobile width checks passed in Chromium ${browser.version()}.`);

  if (process.argv.includes('--capture')) {
    await mkdir(artifacts, { recursive: true });
    await mkdir(evidence, { recursive: true });
    const sequence = await mkdtemp(join(artifacts, 'handoff-'));
    try {
      for (const [ms, phase] of frames) {
        await seek(ms);
        await frame.screenshot({ path: keyFrame(ms, phase) });
      }
      for (let index = 0; index < 105; index++) {
        await seek(Math.round(index * 1000 / 30));
        await frame.screenshot({ path: join(sequence, `${String(index).padStart(3, '0')}.png`) });
      }
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', '30', '-i', join(sequence, '%03d.png'),
        '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', clip]);
    } finally {
      await rm(sequence, { recursive: true, force: true });
    }
  }

  for (const [ms, phase] of frames) {
    const png = await readFile(keyFrame(ms, phase));
    assert.equal(png.subarray(12, 16).toString(), 'IHDR');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [960, 540]);
  }
  const { streams } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', clip]));
  assert.equal(streams.length, 1);
  const [{ codec_name, width, height, pix_fmt, avg_frame_rate, duration, nb_frames }] = streams;
  assert.deepEqual([codec_name, width, height, pix_fmt, avg_frame_rate, +duration, +nb_frames],
    ['h264', 960, 540, 'yuv420p', '30/1', durationMs / 1000, 105]);
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', clip, '-f', 'null', '-']);

  const playback = await browser.newPage();
  await playback.goto(preview.url);
  const result = await playback.evaluate(async () => {
    const video = document.createElement('video');
    video.muted = true;
    video.src = '/evidence/handoff.mp4';
    document.body.append(video);
    const ended = new Promise((resolve, reject) => {
      video.addEventListener('ended', resolve, { once: true });
      setTimeout(() => reject(new Error('Video did not play to the end.')), 8000);
    });
    const start = performance.now();
    await video.play();
    await ended;
    return { duration: video.duration, rate: video.playbackRate, ended: video.ended, elapsed: performance.now() - start };
  });
  assert.equal(result.duration, 3.5);
  assert.equal(result.rate, 1);
  assert.equal(result.ended, true);
  assert.ok(result.elapsed >= 3200 && result.elapsed < 6000);
  console.log(`Verified 6 key frames and decoded all 105 video frames. Chromium played the 3.5 s MP4 to the end at 1×.`);
} finally {
  await browser.close();
  await preview.close();
}
