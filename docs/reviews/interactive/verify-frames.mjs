import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { readFrameCases } from '../../../evaluation/lib/contract.mjs';
import { root } from '../../../evaluation/lib/io.mjs';
import { evaluate } from '../../../evaluation/run.mjs';
import { serve } from './serve.mjs';

const run = promisify(execFile);
const evidence = 'artifacts/explorer-frames';
const screenshot = (time) => `frame-review-activation-${time}ms-renderFrame.png`;

export async function verifyFrames(browser, scratch) {
  const [activation, independent] = await readFrameCases();
  const candidate = resolve(scratch, 'frames');
  await cp(resolve(root, 'src'), resolve(candidate, 'src'), { recursive: true });
  const setup = resolve(candidate, 'src/frames.json');
  const setupFrames = (wrongAtBoundary) => writeFile(setup, JSON.stringify({
    wrongAtBoundary, baselineSource: activation.baselineSource,
    activation: activation.source, independent: independent.source,
  }));
  await setupFrames(false);
  // Serve known frame responses on top of the static product used for accepted regressions.
  await writeFile(resolve(candidate, 'src/adapter.mjs'), `
import { readFile } from 'node:fs/promises';
import { execute } from './index.mjs';
process.stdin.setEncoding('utf8');
let input = '';
for await (const chunk of process.stdin) input += chunk;
const request = JSON.parse(input);
const { timestampMs, source, operation } = request;
if (operation !== 'renderFrame') {
  process.stdout.write(JSON.stringify(await execute(request)));
} else {
  const { baselineSource, activation, independent, wrongAtBoundary } =
    JSON.parse(await readFile(new URL('./frames.json', import.meta.url), 'utf8'));
  const knownTimes = source === activation ? [1999, 2000, 2500] : source === independent ? [0, 2000, 2400] : [];
  if (!knownTimes.includes(timestampMs)) throw new Error('Expected a timestamp from the fixture.');
  const frame = await execute({ ...request, source: baselineSource, operation: 'render' });
  if (timestampMs >= 2000 && !(wrongAtBoundary && timestampMs === 2000 && source === activation)) {
    const activeNodes = timestampMs === 2400 ? ['review', 'merged'] : ['review'];
    for (const id of activeNodes) {
      frame.svg = frame.svg.replace(new RegExp('(<g data-node-id="' + id + '"><rect[^>]*?)fill="[^"]+"'), '$1fill="#92d1bf"');
    }
  }
  process.stdout.write(JSON.stringify(frame));
}
`);

  await mkdir(resolve(root, evidence), { recursive: true });
  const server = await serve(candidate);
  const page = await browser.newPage({ baseURL: server.url, viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto('/#case=frame-review-activation-1999ms&phase=renderFrame');
    const pass = page.locator('#expected').getByText('Matches expectation', { exact: true });
    const frame = page.getByRole('button', { name: 'Frame', exact: true });
    await pass.waitFor();
    assert.equal(await frame.getAttribute('aria-pressed'), 'true');
    await page.locator('#case-meta').filter({ hasText: /^Animation · 1999 ms$/ }).waitFor();
    await page.getByText('Expected active nodes: None', { exact: true }).waitFor();
    const inactiveMarkup = await page.locator('#response details').first().textContent();
    assert.doesNotMatch(inactiveMarkup, /#92d1bf/);
    await page.getByRole('searchbox', { name: 'Filter cases' }).fill('animation');
    const atBoundary = page.getByRole('button', { name: /frame-review-activation-2000ms/ });
    assert.equal(await atBoundary.count(), 1);
    await atBoundary.click();
    await pass.waitFor();
    await page.locator('#case-meta').filter({ hasText: /^Animation · 2000 ms$/ }).waitFor();
    await page.getByText('Expected active nodes: Review', { exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('#response img')?.naturalWidth > 0);
    const activeMarkup = await page.locator('#response details').first().textContent();
    assert.match(activeMarkup, /#92d1bf/);
    assert.match(page.url(), /#case=frame-review-activation-2000ms&phase=renderFrame$/);

    await setupFrames(true);
    await page.locator('#expected').getByText('Does not match expectation', { exact: true }).waitFor();
    await page.getByText('node review must have a visible active fill or stroke change', { exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('#response img')?.naturalWidth > 0);
    assert.doesNotMatch(await page.locator('#response details').first().textContent(), /#92d1bf/);
    await page.screenshot({ path: resolve(root, evidence, 'wrong-at-2000ms.png'), fullPage: true, animations: 'disabled' });
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    await server.stop();
  }

  await setupFrames(false);
  const output = `${evidence}/evaluation`;
  const report = await evaluate({ suite: 'animation', candidate, output });
  assert.equal(report.summary.failed, 0, JSON.stringify(report.results.filter(({ outcome }) => outcome !== 'pass')));
  const capture = await run(process.execPath, [
    resolve(root, 'docs/reviews/interactive/capture.mjs'), '--candidate', candidate,
    '--report', resolve(root, output, 'report.json'),
  ], { windowsHide: true });
  for (const time of [1999, 2000]) {
    assert.ok(capture.stdout.includes(screenshot(time)));
    await copyFile(resolve(candidate, 'docs/reviews/animation', screenshot(time)), resolve(root, evidence, screenshot(time)));
  }
  console.log(`Asrai explorer confirmed 1999 and 2000 ms, rejected the wrong frame, and captured the passing frames (${report.summary.passed} trusted checks).`);
}
