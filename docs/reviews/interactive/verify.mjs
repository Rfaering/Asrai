import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '../../../reference/node_modules/playwright/index.mjs';
import { json, root } from '../../../evaluation/lib/io.mjs';
import { createEngine } from '../../../evaluation/engine.mjs';
import { readCases } from '../../../evaluation/lib/contract.mjs';
import { serve } from './serve.mjs';
import { verifyFrames } from './verify-frames.mjs';
import { verifyPlayback } from './verify-playback.mjs';

const artifacts = resolve(root, 'artifacts');
await mkdir(artifacts, { recursive: true });
const scratch = await mkdtemp(resolve(artifacts, 'live-explorer-'));
const servers = [];
const browser = await chromium.launch();
try {
  const main = await serve(root);
  servers.push(main);
  const page = await browser.newPage({ baseURL: main.url, viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('heading', { name: 'Test explorer' }).waitFor();
  const filter = page.getByRole('searchbox', { name: 'Filter cases' });
  await filter.fill('generated-permutation');
  await page.getByRole('button', { name: /generated-permutation-0/ }).waitFor();
  await filter.fill('FC004');
  await page.getByRole('button', { name: /labels-shapes/ }).click();
  await filter.clear();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('cell', { name: 'Choose' }).waitFor();
  await page.locator('#expected').getByText('FC004 · parse').waitFor();
  await page.locator('#expected').getByText('Matches expectation', { exact: true }).waitFor();
  assert.match(page.url(), /#case=labels-shapes&phase=parse$/);

  await page.locator('[data-case-id="invalid-direction"] [data-verdict="pass"]').waitFor();
  await page.getByRole('button', { name: /invalid-direction/ }).click();
  await page.getByRole('button', { name: 'Validation' }).click();
  await page.getByText('Rejected', { exact: true }).waitFor();
  await page.locator('#response p').filter({ hasText: 'ASRAI_SYNTAX' }).waitFor();
  await page.locator('#expected').getByText('Matches expectation', { exact: true }).waitFor();
  await page.locator('[data-operation="parse"] [data-verdict="none"]').waitFor();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByText('No expectation for this phase.').waitFor();
  assert.deepEqual(errors, []);

  const mobile = await browser.newPage({ baseURL: main.url, viewport: { width: 390, height: 844 }, hasTouch: true });
  await mobile.goto('/#case=labels-shapes&phase=parse');
  await mobile.getByRole('cell', { name: 'Choose' }).waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.locator('[data-case-id="nodes-services"]').click();
  await page.getByRole('button', {name:'SVG', exact:true}).click();
  await page.locator('#expected').getByText(/Showing the dark export/).waitFor();
  const policy = await json('specs/policy.json');
  const study = (await readCases(new Set(['FC052']),policy.seed)).find(f=>f.id==='nodes-services');
  const checker = createEngine(root);
  try {
    const observed = await fetch(new URL('/api/run?case=nodes-services&operation=render',main.url)).then(r=>r.json());
    const expected = await checker.runPhase(study,'render',policy);
    const results = run => run.checks.map(({operation,outcome,failures})=>({operation,outcome,failures}));
    assert.ok(observed.checks.every(c=>['pass','fail'].includes(c.outcome)));
    assert.deepEqual(results(observed),results(expected));
    const icons = (await readCases(new Set(['FC054']),policy.seed)).find(f=>f.id==='icons-off');
    const off = await fetch(new URL('/api/run?case=icons-off&operation=render',main.url)).then(r=>r.json());
    assert.ok(off.checks.length && off.checks.every(c=>c.outcome==='pass'));
    assert.deepEqual(results(off),results(await checker.runPhase(icons,'render',policy)));
    const focus = (await readCases(new Set(['FC055']),policy.seed)).find(f=>f.id==='focus-cafe');
    const preview = page.locator('[data-operation="preview"]');
    assert.ok(await preview.isHidden());
    await page.locator('[data-case-id="focus-cafe"]').click();
    await preview.click();
    await page.locator('#expected').getByText(/Showing hover on desk/).waitFor();
    const livePreview = await fetch(new URL('/api/run?case=focus-cafe&operation=preview',main.url)).then(r=>r.json());
    assert.ok(livePreview.checks.length && livePreview.checks.every(c=>['pass','fail'].includes(c.outcome)));
    assert.deepEqual(results(livePreview), results(await checker.runPhase(focus,'preview',policy)));
    const pin = (await readCases(new Set(['FC056']),policy.seed)).find(f=>f.id==='pin-cafe');
    await page.locator('[data-case-id="pin-cafe"]').click();
    await page.locator('#expected').getByText(/Showing desk pinned at 800 ms/).waitFor();
    const pinned = await fetch(new URL('/api/run?case=pin-cafe&operation=preview',main.url)).then(r=>r.json());
    assert.ok(pinned.checks.length && pinned.checks.every(c=>['pass','fail'].includes(c.outcome)));
    assert.deepEqual(results(pinned), results(await checker.runPhase(pin,'preview',policy)));
    const trace = (await readCases(new Set(['FC057']),policy.seed)).find(f=>f.id==='trace-cafe');
    await page.locator('[data-case-id="trace-cafe"]').click();
    await page.locator('#expected').getByText(/Showing both directions from desk at 800 ms/).waitFor();
    const traced = await fetch(new URL('/api/run?case=trace-cafe&operation=preview',main.url)).then(r=>r.json());
    assert.ok(traced.checks.length && traced.checks.every(c=>['pass','fail'].includes(c.outcome)));
    assert.deepEqual(results(traced), results(await checker.runPhase(trace,'preview',policy)));
    const paths = (await readCases(new Set(['FC058']),policy.seed)).find(f=>f.id==='paths-cafe');
    await page.locator('[data-case-id="paths-cafe"]').click();
    await page.locator('#expected').getByText(/Checking paths from desk to pickup.*Expect all 2 paths/).waitFor();
    const compared = await fetch(new URL('/api/run?case=paths-cafe&operation=preview',main.url)).then(r=>r.json());
    assert.ok(compared.checks.length && compared.checks.every(c=>['pass','fail'].includes(c.outcome)));
    assert.deepEqual(results(compared), results(await checker.runPhase(paths,'preview',policy)));
    const fold = (await readCases(new Set(['FC059']),policy.seed)).find(f=>f.id==='fold-cafe');
    await page.locator('[data-case-id="fold-cafe"]').click();
    await page.locator('#expected').getByText(/Fold Prep at 800 ms.*Keep both paths/).waitFor();
    const folded = await fetch(new URL('/api/run?case=fold-cafe&operation=preview',main.url)).then(r=>r.json());
    assert.ok(folded.checks.length && folded.checks.every(c=>['pass','fail'].includes(c.outcome)));
    assert.deepEqual(results(folded), results(await checker.runPhase(fold,'preview',policy)));
    await page.locator('[data-case-id="nodes-services"]').click();
    assert.ok(await preview.isHidden());
    assert.match(page.url(), /phase=validate$/);
    const routes = (await readCases(new Set(['FC053']),policy.seed)).find(f=>f.id==='routes-cafe');
    for (const phase of ['layout','render']) {
      const live = await fetch(new URL('/api/run?case=routes-cafe&operation='+phase,main.url)).then(r=>r.json());
      assert.ok(live.checks.length && live.checks.every(c=>['pass','fail'].includes(c.outcome)));
      assert.deepEqual(results(live),results(await checker.runPhase(routes,phase,policy)));
    }
  } finally { await checker.close(); }
  await verifyPlayback(page, main.url);
  assert.deepEqual(errors, []);
  await page.close();

  for (const path of ['src', 'specs', 'fixtures/flowchart', 'evaluation/lib']) await mkdir(resolve(scratch, path), { recursive: true });
  await writeFile(resolve(scratch, 'specs/policy.json'), '{}');
  await writeFile(resolve(scratch, 'fixtures/flowchart/cases.json'), '[{"id":"candidate-only","source":"fake","checks":[]}]');
  await writeFile(resolve(scratch, 'evaluation/lib/properties.mjs'), "throw new Error('unexpected candidate import');");
  await writeFile(resolve(scratch, 'src/adapter.mjs'), `
import { id, groupLabel } from './node.mjs';
let input = '';
for await (const chunk of process.stdin) input += chunk;
const { operation, source } = JSON.parse(input);
if (source.startsWith('xychart')) {
  const model = { type:'xychart', orientation:'vertical', domain:[0,10], bars:[
    {label:'Mon',value:3}, {label:'Tue',value:7}, {label:'Wed',value:5}
  ] };
  const scene = { width:240, height:140, tenY:10, zeroY:110, bars:[
    {label:'Mon',x:40,y:80,width:40,height:30},
    {label:'Tue',x:100,y:40,width:40,height:70},
    {label:'Wed',x:160,y:60,width:40,height:50}
  ] };
  console.log(JSON.stringify(operation === 'parse' ? {status:'ok',model} : {status:'ok',scene}));
  process.exit(0);
}
if (source.startsWith('graph TD; subgraph Work')) {
  const subgraphs = [{ id: 'Work', label: groupLabel, parentId: null, nodeIds: ['A', 'B'] }];
  const model = { type: 'flowchart', direction: 'TB', nodes: ['A', 'B', 'C'].map((id) => ({ id, label: id, shape: 'rect' })),
    edges: [{ source: 'A', target: 'B', label: '', directed: true }, { source: 'B', target: 'C', label: '', directed: false }], subgraphs };
  const scene = { width: 240, height: 100,
    nodes: ['A', 'B', 'C'].map((id, index) => ({ id, x: 20 + 70 * index, y: 40, width: 40, height: 40 })),
    edges: [{ source: 'A', target: 'B', points: [{ x: 60, y: 60 }, { x: 90, y: 60 }] },
      { source: 'B', target: 'C', points: [{ x: 130, y: 60 }, { x: 160, y: 60 }] }],
    subgraphs: [{ id: 'Work', x: 10, y: 10, width: 130, height: 80 }] };
  console.log(JSON.stringify(operation === 'parse' ? { status: 'ok', model } : { status: 'ok', scene }));
  process.exit(0);
}
const scene = {
  width: 240, height: 100,
  nodes: [{ id, x: 10, y: 10, width: 70, height: 40 }, { id: 'B', x: 160, y: 10, width: 70, height: 40 }],
  edges: [{ source: id, target: 'B', points: [{ x: 80, y: 30 }, { x: 160, y: 30 }] }],
};
const svg = '<svg xmlns="http://www.w3.org/2000/svg" role="img" width="240" height="100" viewBox="0 0 240 100"><title>Test-only explorer scene</title>'
  + '<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z"/></marker></defs>'
  + '<g data-node-id="' + id + '"><rect data-node-shape="true" x="10" y="10" width="70" height="40"/><text x="20" y="35" fill="white">Start</text></g>'
  + '<g data-node-id="B"><rect data-node-shape="true" x="160" y="10" width="70" height="40"/><text x="170" y="35" fill="white">Finish</text></g>'
  + '<path data-edge-source="' + id + '" data-edge-target="B" d="M80 30 L160 30" stroke="black" marker-end="url(#arrow)"/>'
  + '<text data-edge-source="' + id + '" data-edge-target="B" x="110" y="25">yes</text></svg>';
console.log(JSON.stringify(operation === 'render' ? { status: 'ok', scene, svg } : { status: 'ok', scene }));
`);
  const moduleFile = resolve(scratch, 'src/node.mjs');
  await writeFile(moduleFile, "export const id = 'A';\nexport const groupLabel = 'Work';\n");

  const example = await serve(scratch);
  servers.push(example);
  const catalog = await fetch(new URL('/api/catalog', example.url)).then((response) => response.json());
  assert.ok(catalog.cases.some(({ id }) => id === 'generated-permutation-0'));
  assert.ok(!catalog.cases.some(({ id }) => id === 'candidate-only'));
  assert.equal(catalog.cases.find(entry=>entry.id==='nodes-cafe').nodeStudy.scheme, 'light');
  assert.equal(catalog.cases.find(entry=>entry.id==='nodes-long').nodeStudy.short,
    catalog.cases.find(entry=>entry.id==='nodes-order').source);
  const live = await browser.newPage({ baseURL: example.url });
  await live.goto('/#case=xy-week&phase=parse');
  await live.getByRole('cell', {name:'Tue'}).waitFor();
  await live.locator('#expected [data-verdict="pass"]').waitFor();
  await live.getByRole('button', {name:'Layout', exact:true}).click();
  await live.getByRole('img', {name:'Bar bounds and scale'}).getByText('Wed').waitFor();
  await live.locator('#expected [data-verdict="pass"]').waitFor();
  await live.locator('[data-case-id="edge-label"]').click();
  await live.getByRole('button', {name:'Layout', exact:true}).click();
  await live.getByRole('img', { name: 'Node bounds and edge paths' }).getByText('A', { exact: true }).waitFor();
  await live.locator('#expected').getByText('Matches expectation', { exact: true }).waitFor();
  await live.getByRole('button', { name: 'SVG', exact: true }).click();
  await live.getByRole('img', { name: 'SVG rendered by Asrai' }).waitFor();
  await live.waitForFunction(() => document.querySelector('#response img')?.naturalWidth === 240);
  await live.locator('#expected [data-verdict="pass"]').first().waitFor();
  await live.getByRole('button', { name: 'Layout', exact: true }).click();

  await writeFile(moduleFile, "export const id = 'Wrong';\nexport const groupLabel = 'Work';\n");
  await live.getByRole('img', { name: 'Node bounds and edge paths' }).getByText('Wrong', { exact: true }).waitFor();
  await live.locator('#expected').getByText('Does not match expectation', { exact: true }).waitFor();
  await live.locator('[data-operation="layout"] [data-verdict="fail"]').waitFor();
  const fixture = catalog.cases.find(({ id }) => id === 'edge-label');
  const engine = createEngine(scratch);
  const direct = await engine.runPhase(fixture, 'layout', await json('specs/policy.json'));
  const api = await fetch(new URL('/api/run?case=edge-label&operation=layout', example.url)).then((response) => response.json());
  const verdicts = ({ checks }) => checks.map(({ operation, outcome, failures }) => ({ operation, outcome, failures }));
  assert.deepEqual(verdicts(api), verdicts(direct));
  await engine.close();
  await live.getByRole('button', { name: /subgraph-semicolon/ }).click();
  await live.getByRole('button', { name: 'Model', exact: true }).click();
  await live.getByRole('cell', { name: 'A, B', exact: true }).waitFor();
  await live.locator('#expected').getByText('Matches expectation', { exact: true }).waitFor();
  await live.getByRole('button', { name: 'Layout', exact: true }).click();
  await live.locator('#response rect > title').filter({ hasText: /^Work$/ }).waitFor({ state: 'attached' });
  await live.locator('#expected').getByText('Matches expectation', { exact: true }).waitFor();
  await writeFile(moduleFile, "export const id = 'Wrong';\nexport const groupLabel = 'Work queue';\n");
  await live.locator('#response svg > text').filter({ hasText: /^Work queue$/ }).waitFor();
  await live.locator('#expected').getByText('Matches expectation', { exact: true }).waitFor();
  console.log('Asrai explorer passed desktop, mobile, live updates, contract isolation and shared verdict checks.');
  await verifyFrames(browser, scratch);
} finally {
  await browser.close();
  await Promise.all(servers.map(({ stop }) => stop()));
  await rm(scratch, { recursive: true, force: true });
}
