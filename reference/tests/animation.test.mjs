import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createEngine } from '../../evaluation/engine.mjs';
import { readFrameCases } from '../../evaluation/lib/contract.mjs';
import { json, root as checkout } from '../../evaluation/lib/io.mjs';
import { adapterPath, candidateRequest } from '../../evaluation/lib/process.mjs';

test('animation evaluator measures node paint, geometry, and repeated response bytes', async (t) => {
  const fixtures = await readFrameCases();
  const [activation, independent] = fixtures;
  const policy = await json('specs/policy.json');
  const root = await mkdtemp(resolve(tmpdir(), 'asrai-frame-evaluation-'));
  const directory = resolve(root, 'src');
  await mkdir(directory);
  const engine = createEngine(root);
  t.after(async () => {
    await engine.close();
    await rm(root, { recursive: true, force: true });
  });

  // This response table is a test double. All scene geometry comes from the current static renderer.
  const baseline = await candidateRequest(adapterPath(checkout), {
    protocolVersion: 1, operation: 'render', source: activation.baselineSource,
  });
  const repaint = (response, id, paint) => ({
    ...response,
    svg: response.svg.replace(new RegExp(`(<g data-node-id="${id}"><rect[^>]*?)fill="[^"]+"`), `$1${paint}`),
  });
  const active = repaint(baseline, 'review', 'fill="#92d1bf"');
  const both = repaint(active, 'merged', 'fill="#92d1bf"');
  assert.notEqual(active.svg, baseline.svg);
  assert.notEqual(both.svg, active.svg);
  const tables = {
    [activation.source]: { 1999: baseline, 2000: active, 2500: active },
    [independent.source]: { 0: baseline, 2000: active, 2400: both },
  };
  await writeFile(resolve(directory, 'adapter.mjs'), `
    import { readFile } from 'node:fs/promises';
    const { baseline, baselineSource, tables, variableWhitespace } =
      JSON.parse(await readFile(new URL('./responses.json', import.meta.url), 'utf8'));
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    const { operation, source, timestampMs } = JSON.parse(input);
    let response;
    if (operation === 'render' && source === baselineSource) response = baseline;
    if (operation === 'renderFrame') response = tables[source]?.[timestampMs];
    const suffix = variableWhitespace && timestampMs === 2000
      ? process.pid.toString(2).replaceAll('0', ' ').replaceAll('1', '\\t') : '';
    process.stdout.write(JSON.stringify(response ?? { status: 'unimplemented' }) + suffix);
  `);

  async function run(fixture, overrides = {}, variableWhitespace = false) {
    await writeFile(resolve(directory, 'responses.json'), JSON.stringify({
      baseline, baselineSource: fixture.baselineSource, variableWhitespace,
      tables: { ...tables, [fixture.source]: { ...tables[fixture.source], ...overrides } },
    }));
    return (await engine.runFrameCase(fixture, policy)).samples;
  }

  const samples = await run(activation);
  assert.deepEqual(samples.map(({ timestampMs }) => timestampMs), [2000, 1999, 2000, 2500]);
  assert.ok(samples.every(({ outcome }) => outcome === 'pass'), JSON.stringify(samples));
  assert.deepEqual(samples[0].result, samples[2].result);
  const twoActive = await run(independent);
  assert.ok(twoActive.every(({ outcome }) => outcome === 'pass'), JSON.stringify(twoActive));
  const onlyMerged = repaint(baseline, 'merged', 'fill="#92d1bf"');
  const lostReview = await run(independent, { 2400: onlyMerged });
  assert.deepEqual(lostReview.at(-1).failures, ['node review must have a visible active fill or stroke change']);

  const edge = active.scene.edges[0].points;
  const end = edge.at(-1);
  // Add a bend while preserving both endpoints and the declared scene.
  const alteredPath = active.svg.replace(/(data-edge-source="issue" data-edge-target="review" d=")([^"]+)"/,
    `$1M${edge[0].x} ${edge[0].y} L${(edge[0].x + end.x) / 2} ${end.y + 10} L${end.x} ${end.y}"`);
  assert.notEqual(alteredPath, active.svg);
  const invisiblePaint = {
    ...baseline,
    svg: baseline.svg.replace(/(<g data-node-id="review"><rect[^>]*?)stroke="[^"]+"/, '$1stroke="#92d1bf" stroke-opacity="0"'),
  };
  const equivalentPaint = repaint(baseline, 'review', 'fill="color(srgb 0.9372549 0.9647059 1)"');
  assert.notEqual(equivalentPaint.svg, baseline.svg);
  for (const [response, expected] of [
    [baseline, 'node review must have a visible active fill or stroke change'],
    [invisiblePaint, 'node review must have a visible active fill or stroke change'],
    [equivalentPaint, 'node review must have a visible active fill or stroke change'],
    [{ ...active, svg: alteredPath }, 'drawn frame geometry differs from static render'],
    [{ ...active, scene: { ...active.scene, width: active.scene.width + 0.5 } }, 'frame scene geometry differs from static render'],
  ]) {
    const [frame] = await run(activation, { 2000: response });
    assert.equal(frame.outcome, 'fail');
    assert.ok(frame.failures.includes(expected), JSON.stringify(frame.failures));
  }
  const differingBytes = await run(activation, {}, true);
  assert.deepEqual(differingBytes[0].result, differingBytes[2].result);
  assert.deepEqual(differingBytes[2].failures, ['repeated timestamp response bytes differ']);
});
