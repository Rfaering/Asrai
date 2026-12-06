import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createEngine } from '../../evaluation/engine.mjs';
import { readFrameCases } from '../../evaluation/lib/contract.mjs';
import { json, root as checkout } from '../../evaluation/lib/io.mjs';
import { adapterPath, candidateRequest } from '../../evaluation/lib/process.mjs';

test('storyboard evaluator measures drawn completion, marker position, and source diagnostics', async (t) => {
  const cases = new Map((await readFrameCases()).map((fixture) => [fixture.id, fixture]));
  const policy = await json('specs/policy.json');
  const root = await mkdtemp(resolve(tmpdir(), 'asrai-storyboard-evaluation-'));
  const directory = resolve(root, 'src');
  await mkdir(directory);
  const engine = createEngine(root);
  t.after(async () => {
    await engine.close();
    await rm(root, { recursive: true, force: true });
  });

  const { baselineSource } = cases.get('authored-storyboard');
  const baseline = await candidateRequest(adapterPath(checkout), {
    protocolVersion: 1, operation: 'render', source: baselineSource,
  });
  const scene = baseline.scene;
  const [start, end] = scene.edges.find(({ source, target }) => source === 'issue' && target === 'review').points;
  const snapshots = {
    'storyboard-node-states': {
      0: { active: ['issue'] }, 999: { active: ['issue'] },
      1000: { complete: ['issue'] }, 1999: { complete: ['issue'] },
      2000: { active: ['review'], complete: ['issue'] },
      3000: { complete: ['issue', 'review', 'merged'] }, 3500: { complete: ['issue', 'review', 'merged'] },
    },
    'source-order-node-state': { 99: {}, 100: { complete: ['review'] }, 199: { complete: ['review'] }, 200: { active: ['review'] } },
    'issue-review-marker': {
      0: {}, 499: {}, 500: { x: start.x }, 1000: { x: (start.x + end.x) / 2 },
      1499: { x: end.x - (end.x - start.x) / 1000 }, 1500: {}, 2000: {},
    },
    'authored-storyboard': {
      0: { active: ['issue'] },
      1000: { complete: ['issue'], x: (start.x + end.x) / 2 },
      2000: { active: ['review'], complete: ['issue'] },
      3000: { complete: ['issue', 'review', 'merged'] },
    },
  };
  function draw({ active = [], complete = [], x }) {
    let svg = baseline.svg;
    for (const id of active) {
      const match = new RegExp(`(<g data-node-id="${id}"><rect[^>]*?)fill="[^"]+"`);
      svg = svg.replace(match, '$1fill="#92d1bf"');
    }
    for (const id of complete) {
      const node = scene.nodes.find((entry) => entry.id === id);
      const closingGroup = svg.indexOf('</g>', svg.indexOf(`<g data-node-id="${id}">`));
      const mark = `<text data-completion-node-id="${id}" x="${node.x + node.width - 11}" y="${node.y + 13}" font-size="12">✓</text>`;
      svg = svg.slice(0, closingGroup) + mark + svg.slice(closingGroup);
    }
    if (x !== undefined) {
      svg = svg.replace('</svg>', `<circle data-animation-marker="true" data-edge-source="issue" data-edge-target="review" cx="${x}" cy="${start.y}" r="4" fill="blue"/></svg>`);
    }
    return { status: 'ok', scene, svg };
  }
  const rejected = (line, column) => ({
    status: 'ok', accepted: false,
    diagnostics: [{ code: 'ASRAI_SYNTAX', severity: 'error', line, column, message: 'Test-only diagnostic' }],
  });
  const responses = {
    ...Object.fromEntries(Object.entries(snapshots).map(([id, frames]) => [
      id, Object.fromEntries(Object.entries(frames).map(([time, expected]) => [time, draw(expected)])),
    ])),
    'storyboard-unknown-node': { 0: rejected(5, 22) },
    'storyboard-ambiguous-edge': { 0: rejected(6, 8) },
    'storyboard-missing-edge': { 0: rejected(5, 8) },
  };
  await writeFile(resolve(directory, 'adapter.mjs'), `
    import { readFile } from 'node:fs/promises';
    const { baseline, baselineSource, tables } =
      JSON.parse(await readFile(new URL('./responses.json', import.meta.url), 'utf8'));
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    const { source, operation, timestampMs } = JSON.parse(input);
    const actual = operation === 'render' && source === baselineSource ? baseline
      : operation === 'renderFrame' ? tables[source]?.[timestampMs] : undefined;
    process.stdout.write(JSON.stringify(actual ?? { status: 'unimplemented' }));
  `);
  async function run(id, overrides = {}) {
    const fixture = cases.get(id);
    await writeFile(resolve(directory, 'responses.json'), JSON.stringify({
      baseline, baselineSource, tables: { [fixture.source]: { ...responses[id], ...overrides } },
    }));
    return (await engine.runFrameCase(fixture, policy)).samples;
  }
  for (const id of Object.keys(responses)) {
    const samples = await run(id);
    assert.ok(samples.every(({ outcome }) => outcome === 'pass'), JSON.stringify(samples));
  }
  const completion = responses['storyboard-node-states'][1000];
  const hidden = { ...completion, svg: completion.svg.replace('data-completion-node-id="issue"', 'data-completion-node-id="issue" opacity="0"') };
  const full = responses['authored-storyboard'][1000];
  const midpoint = (start.x + end.x) / 2;
  const markerFrame = responses['issue-review-marker'][1000];
  function transformMarker(horizontal, vertical, rotation = 0) {
    const transform = `translate(${midpoint} ${start.y}) rotate(${rotation}) scale(${horizontal} ${vertical}) translate(${-midpoint} ${-start.y})`;
    return { ...markerFrame, svg: markerFrame.svg.replace('<circle data-animation-marker', `<circle transform="${transform}" data-animation-marker`) };
  }
  const transformed = await run('issue-review-marker', { 1000: transformMarker(2, 0.5, 45) });
  const transformedSample = transformed.find(({ timestampMs }) => timestampMs === 1000);
  assert.equal(transformedSample.outcome, 'pass', JSON.stringify(transformedSample.failures));

  const incorrect = [
    ['storyboard-node-states', 1000, hidden, 'invalid visible completion checkmark for issue'],
    ['storyboard-node-states', 1000, baseline, 'drawn completion checkmarks differ from expected node states'],
    ['issue-review-marker', 1000, draw({ x: start.x }), 'drawn marker is outside its expected position'],
    ['issue-review-marker', 1000, transformMarker(0, 0), 'invalid visible animation marker'],
    ['issue-review-marker', 1000, transformMarker(0, 1), 'invalid visible animation marker'],
    ['issue-review-marker', 1000, transformMarker(1, 0), 'invalid visible animation marker'],
    ['issue-review-marker', 1000, transformMarker(0, 1, 45), 'invalid visible animation marker'],
    ['issue-review-marker', 1500, draw({ x: end.x }), 'unexpected animation marker'],
    ['authored-storyboard', 1000, { ...full, svg: full.svg.replace(/<circle data-animation-marker[^>]*\/>/, '') }, 'expected one marker on the specified directed edge'],
    ['storyboard-ambiguous-edge', 0, rejected(6, 17), 'diagnostic column differs'],
    ['storyboard-unknown-node', 0, { ...rejected(5, 22), svg: baseline.svg }, 'rejected frame must omit scene and SVG'],
  ];
  for (const [id, timestamp, response, failure] of incorrect) {
    const selected = await run(id, { [timestamp]: response });
    const sample = selected.find(({ timestampMs }) => timestampMs === timestamp);
    assert.equal(sample.outcome, 'fail');
    assert.ok(sample.failures.includes(failure), JSON.stringify(sample.failures));
  }
});
