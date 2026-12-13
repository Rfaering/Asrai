import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';
import { createEngine } from '../../evaluation/engine.mjs';
import { readFrameCases } from '../../evaluation/lib/contract.mjs';
import { json, root as checkout } from '../../evaluation/lib/io.mjs';
import { adapterPath, candidateRequest } from '../../evaluation/lib/process.mjs';
import { fixtureFrame } from './frame-responses.mjs';

test('motion fixtures accept controlled artwork and detect wrong paint, paths, markers and hold', async t => {
  const root = await mkdtemp(resolve(tmpdir(), 'asrai-handoff-evaluation-'));
  const directory = resolve(root, 'src');
  const engine = createEngine(root);
  t.after(async () => {
    await engine.close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(directory);
  await writeFile(resolve(directory, 'adapter.mjs'), `
    import { readFile } from 'node:fs/promises';
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    const request = JSON.parse(input);
    const { baseline, responses } = JSON.parse(await readFile(new URL('./responses.json', import.meta.url), 'utf8'));
    process.stdout.write(JSON.stringify(request.operation === 'render' ? baseline : responses[request.timestampMs]));
  `);
  const policy = await json('specs/policy.json');
  const fixtures = new Map((await readFrameCases()).filter(fixture => ['FC019', 'FC020', 'FC021', 'FC022', 'FC023', 'FC024'].includes(fixture.capability))
    .map(fixture => [fixture.id, fixture]));
  const baselines = new Map();
  async function baselineFor(source) {
    if (!source) return undefined;
    if (!baselines.has(source)) {
      baselines.set(source, await candidateRequest(adapterPath(checkout), { protocolVersion: 1, operation: 'render', source }));
    }
    return baselines.get(source);
  }
  async function run(fixture, overrides = {}) {
    const baseline = await baselineFor(fixture.baselineSource);
    const { diagnostic } = fixture;
    const responses = diagnostic ? {
      [diagnostic.timestampMs]: { status: 'ok', accepted: false, diagnostics: [{ ...diagnostic, severity: 'error', message: 'Test rejection' }] },
    } : Object.fromEntries(fixture.samples.map(sample => [sample.timestampMs, fixtureFrame(baseline, sample)]));
    await writeFile(resolve(directory, 'responses.json'), JSON.stringify({ baseline, responses: { ...responses, ...overrides } }));
    return (await engine.runFrameCase(fixture, policy)).samples;
  }

  for (const fixture of fixtures.values()) {
    const samples = await run(fixture);
    assert.ok(samples.every(({ outcome }) => outcome === 'pass'), JSON.stringify({ id: fixture.id, samples: samples.filter(s => s.outcome !== 'pass') }));
  }

  async function wrongFrame(id, time, change, reason, include = []) {
    const fixture = fixtures.get(id);
    const sample = fixture.samples.find(sample => sample.timestampMs === time);
    const baseline = await baselineFor(fixture.baselineSource);
    const frame = fixtureFrame(baseline, sample);
    const samples = fixture.samples.filter(sample => [...include, time].includes(sample.timestampMs));
    const results = await run({ ...fixture, samples }, { [time]: change(frame, sample, baseline) });
    const failing = results.find(sample => sample.timestampMs === time);
    assert.equal(failing.outcome, 'fail');
    assert.ok(failing.failures.includes(reason), JSON.stringify(failing.failures));
  }

  const alterSvg = (modify) => frame => ({ ...frame, svg: modify(frame.svg) });
  await wrongFrame('timed-node-boundaries', 300,
    alterSvg(svg => svg.replace('<g data-node-id="issue">', '<g data-node-id="issue" opacity="0.01">')),
    'node issue paint differs from its expected sampled colors');
  await wrongFrame('timed-node-boundaries', 800,
    (_frame, sample, baseline) => fixtureFrame(baseline, { ...sample, drawnChecks: { issue: 1 } }),
    'drawn check has the wrong geometry for issue');
  await wrongFrame('timed-node-boundaries', 800,
    alterSvg(svg => svg.replace('data-completion-node-id="issue"', 'data-completion-node-id="issue" stroke-dasharray="1 2"')),
    'invalid visible drawn check for issue');
  await wrongFrame('timed-node-boundaries', 800,
    alterSvg(svg => svg.replace(/(<g data-node-id="issue">)(.*?)(<path data-completion-node-id="issue"[^>]+>)/s, '$1$3$2')),
    'invalid visible drawn check for issue');
  await wrongFrame('eased-handoff-marker', 1350,
    (_frame, sample, baseline) => fixtureFrame(baseline, { ...sample, marker: { ...sample.marker, handoff: { phase: 'travel', eased: 0.25 } } }),
    'drawn handoff marker is outside its expected position');
  await wrongFrame('eased-handoff-marker', 2100,
    alterSvg(svg => svg.replace(/(<circle data-animation-marker[^>]* r=")[^"]+/, (_match, prefix) => `${prefix}3.75`)),
    'drawn handoff marker has the wrong circular radius');
  await wrongFrame('eased-handoff-marker', 850,
    alterSvg(svg => svg.replace(/(<g data-node-id="issue">)(.*?)(<circle data-animation-marker[^>]+>)/s, '$3$1$2')),
    'drawn handoff marker must paint above the nodes');
  await wrongFrame('composed-eased-storyboard', 3600,
    (_frame, sample, baseline) => fixtureFrame(baseline, { ...sample, marker: { ...sample.marker, source: 'issue', target: 'review' } }),
    'expected one handoff marker on the specified directed edge');
  await wrongFrame('composed-eased-storyboard', 2320,
    (_frame, sample, baseline) => fixtureFrame(baseline, { ...sample, marker: { source: 'issue', target: 'review', progress: 0.9 } }),
    'unexpected animation marker');
  await wrongFrame('composed-eased-storyboard', 6200, alterSvg(svg => `${svg}\n`), 'held frame response bytes differ', [5490]);
  await wrongFrame('paired-routed-handoffs', 2050, alterSvg(svg => svg.replace('cy="46"', 'cy="34"')),
    'drawn handoff marker is outside its expected position');
  await wrongFrame('bent-routed-handoff', 850, alterSvg(svg => svg.replace('cx="280"', 'cx="284.5"')),
    'drawn handoff marker is outside its expected position');
  await wrongFrame('deactivate-and-return', 500, (_frame, sample, baseline) =>
    fixtureFrame(baseline, { ...sample, drawnChecks: { review: 1 } }), 'drawn checks differ from expected node states');
  await wrongFrame('authored-review-loop', 4900, alterSvg(svg => svg.replace('url(#chosen)', 'url(#asrai-arrow)')),
    'highlighted shaft or arrow has the wrong paint');
  await wrongFrame('authored-review-loop', 4900, alterSvg(svg => svg.replace(/(<marker id="chosen"[^>]+)orient="auto"/, '$1orient="0"')),
    'highlighted arrow geometry changed');
  await wrongFrame('authored-review-loop', 4900, alterSvg(svg => svg.replace('fill="#475569"', 'fill="#b45309"')),
    'inactive route paint changed');
  await wrongFrame('adjacent-route-highlights', 3250, (_frame, sample, baseline) =>
    fixtureFrame(baseline, { ...sample, highlight: { source: 'review', target: 'revise', accent: 'green' } }),
    'inactive route paint changed');
  await wrongFrame('authored-review-loop', 4900, alterSvg(svg => svg.replace(/(<circle [^>]+)fill="#b45309"/, '$1fill="blue"')),
    'marker must match its highlighted route');
});
