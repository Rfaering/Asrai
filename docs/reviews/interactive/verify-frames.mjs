import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, cp, mkdir, readdir, writeFile } from 'node:fs/promises';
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
  const fixtures = await readFrameCases();
  const candidate = resolve(scratch, 'frames');
  await cp(resolve(root, 'src'), resolve(candidate, 'src'), { recursive: true });
  const setup = resolve(candidate, 'src/frames.json');
  const setupFrames = (wrongAtBoundary) => writeFile(setup, JSON.stringify({ wrongAtBoundary, fixtures }));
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
  const { fixtures, wrongAtBoundary } =
    JSON.parse(await readFile(new URL('./frames.json', import.meta.url), 'utf8'));
  const fixture = fixtures.find((fixture) => fixture.source === source);
  if (!fixture) throw new Error('Expected a source from the frame fixtures.');
  if (fixture.diagnostic?.timestampMs === timestampMs) {
    const { code, line, column } = fixture.diagnostic;
    process.stdout.write(JSON.stringify({
      status: 'ok', accepted: false,
      diagnostics: [{ code, line, column, severity: 'error', message: 'Test fixture rejection' }],
    }));
  } else {
    const sample = fixture.samples?.find((sample) => sample.timestampMs === timestampMs);
    if (!sample) throw new Error('Expected a timestamp from the fixture.');
    const frame = await execute({ ...request, source: fixture.baselineSource, operation: 'render' });
    const wrong = wrongAtBoundary && timestampMs === 2000 && fixture.id === 'review-activation';
    for (const id of wrong ? [] : sample.activeNodes) {
      frame.svg = frame.svg.replace(new RegExp('(<g data-node-id="' + id + '"><rect[^>]*?)fill="[^"]+"'), '$1fill="#92d1bf"');
    }
    for (const id of sample.completedNodes ?? []) {
      const { x, y, width } = frame.scene.nodes.find((node) => node.id === id);
      const group = frame.svg.indexOf('<g data-node-id="' + id + '">');
      const end = frame.svg.indexOf('</g>', group);
      const mark = '<text data-completion-node-id="' + id + '" x="' + (x + width - 11)
        + '" y="' + (y + 13) + '" font-size="12">✓</text>';
      frame.svg = frame.svg.slice(0, end) + mark + frame.svg.slice(end);
    }
    if (sample.marker) {
      const { source, target, progress } = sample.marker;
      const { points } = frame.scene.edges.find((edge) => edge.source === source && edge.target === target);
      const [start, end] = [points[0], points.at(-1)];
      const x = start.x + (end.x - start.x) * progress;
      const y = start.y + (end.y - start.y) * progress;
      const marker = '<circle data-animation-marker="true" data-edge-source="' + source
        + '" data-edge-target="' + target + '" cx="' + x + '" cy="' + y + '" r="4" fill="blue"/>';
      frame.svg = frame.svg.replace('</svg>', marker + '</svg>');
    }
    process.stdout.write(JSON.stringify(frame));
  }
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

    await page.getByRole('button', { name: /frame-storyboard-unknown-node-0ms/ }).click();
    await pass.waitFor();
    await page.getByText('Expected diagnostic: ASRAI_SYNTAX (5:22)', { exact: true }).waitFor();
    await page.locator('#response .diagnostics').getByText(/ASRAI_SYNTAX/).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    await server.stop();
  }

  await setupFrames(false);
  const output = `${evidence}/evaluation`;
  const report = await evaluate({ suite: 'animation', candidate, output });
  assert.equal(report.summary.failed, 0, JSON.stringify(report.results.filter(({ outcome }) => outcome !== 'pass')));
  const capture = (directory) => run(process.execPath, [
    resolve(root, 'docs/reviews/interactive/capture.mjs'), '--candidate', candidate,
    '--report', resolve(root, directory, 'report.json'),
  ], { windowsHide: true });
  const suiteCapture = await capture(output);
  assert.ok(suiteCapture.stdout.includes('frame-storyboard-unknown-node-0ms-renderFrame.png'));
  for (const time of [1999, 2000]) {
    assert.ok(suiteCapture.stdout.includes(screenshot(time)));
    await copyFile(resolve(candidate, 'docs/reviews/animation', screenshot(time)), resolve(root, evidence, screenshot(time)));
  }
  const featureOutput = `${evidence}/fc016`;
  const feature = await evaluate({ capability: 'FC016', candidate, output: featureOutput });
  assert.equal(feature.summary.failed, 0, JSON.stringify(feature.results.filter(({ outcome }) => outcome !== 'pass')));
  const featureCapture = await capture(featureOutput);
  assert.ok(featureCapture.stdout.includes(`docs/reviews/FC016/${screenshot(2000)}`));
  const files = await readdir(resolve(candidate, 'docs/reviews/FC016'));
  const frameChecks = feature.results.filter(({ capability }) => capability === 'FC016');
  const distinctTimes = new Set(frameChecks.map(({ caseId, timestampMs }) => `${caseId}:${timestampMs}`));
  assert.equal(files.length, distinctTimes.size);
  console.log(`Asrai explorer confirmed 1999 and 2000 ms, rejected the wrong frame, and captured the passing frames (${report.summary.passed} trusted checks).`);
  console.log(`FC016 standard feature capture passed ${feature.summary.passed} trusted checks and saved ${files.length} distinct frame views.`);
}
