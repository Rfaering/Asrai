import { mkdir, mkdtemp, copyFile, lstat, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { options, json, root } from '../../../evaluation/lib/io.mjs';
import { candidateDigest } from '../../../evaluation/lib/process.mjs';
import { readBacklog } from '../../../evaluation/lib/contract.mjs';
import { contractDigest, verifyAcceptance } from '../../../evaluation/lib/integrity.mjs';
import { explorerEvidence } from '../../../factory/explorer-evidence.mjs';
import { serve } from './serve.mjs';

const opts = options(process.argv.slice(2));
if (!opts.candidate || !opts.report || Object.keys(opts).length !== 2) {
  throw new Error('Required: --candidate <checkout> --report <report.json>');
}
const candidate = resolve(opts.candidate);
if (await realpath(candidate) === await realpath(root)) {
  throw new Error('Capture from a trusted checkout separate from the candidate product.');
}
const report = await json(resolve(opts.report));
const cases = explorerEvidence(report);
const directory = report.suite === 'animation' ? 'animation' : report.requestedCapability;
const checkGroup = directory === 'animation' ? 'Animation' : directory;
async function verifyInputs() {
  const [manifest, backlog, source] = await Promise.all([verifyAcceptance(), readBacklog(), candidateDigest(candidate)]);
  if (contractDigest(manifest, backlog.accepted) !== report.contractSha256) {
    throw new Error('Run capture from the trusted contract checkout that produced the report.');
  }
  if (source !== report.candidateTreeSha256) {
    throw new Error('Candidate source differs from the evaluated source. Rerun evaluation.');
  }
}
await verifyInputs();
const labels = new Map();
const scratch = await mkdtemp(resolve(tmpdir(), 'asrai-explorer-capture-'));
let server, browser;
try {
  const { chromium } = await import('../../../reference/node_modules/playwright/index.mjs');
  server = await serve(candidate);
  browser = await chromium.launch();
  const page = await browser.newPage({ baseURL: server.url, viewport: { width: 1366, height: 900 } });
  for (const { caseId, phase, path, operations } of cases) {
    const fragment = new URLSearchParams({ case: caseId, phase });
    await page.goto(`/?${fragment}#${fragment}`);
    await page.getByRole('heading', { name: caseId, exact: true }).waitFor();
    const filter = page.getByRole('searchbox', { name: 'Filter cases' });
    await filter.fill(phase === 'renderFrame' ? 'Animation' : checkGroup);
    await filter.blur();
    const selectedPhase = page.locator(`button[data-operation="${phase}"][aria-pressed="true"]`);
    await selectedPhase.waitFor();
    labels.set(phase, (await selectedPhase.innerText()).trim());
    for (const operation of operations) {
      const group = page.locator('#expected .expectation-group');
      const check = phase === 'renderFrame' ? group : group.filter({
        has: page.getByRole('heading', { name: `${checkGroup} · ${operation}`, exact: true }),
      });
      await check.getByText('Matches expectation', { exact: true }).waitFor();
    }
    const status = page.locator('#run-status');
    await status.filter({ hasText: /^(Accepted|Rejected|Completed)$/ }).waitFor();
    const diagram = page.locator('#response img');
    const rejected = await status.textContent() === 'Rejected';
    if (!rejected && (phase === 'renderFrame' || await diagram.count())) {
      await page.waitForFunction(() => document.querySelector('#response img')?.naturalWidth > 0);
    }
    await page.screenshot({ path: resolve(scratch, path), fullPage: true, animations: 'disabled' });
  }
  await verifyInputs();
  let targetDir = candidate;
  for (const part of ['docs', 'reviews', directory]) {
    targetDir = resolve(targetDir, part);
    await mkdir(targetDir).catch((error) => { if (error.code !== 'EEXIST') throw error; });
    if (!(await lstat(targetDir)).isDirectory()) throw new Error(`Expected a regular screenshot directory: ${targetDir}`);
  }
  for (const { path } of cases) {
    const target = resolve(candidate, path);
    const current = await lstat(target).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (current && !current.isFile()) throw new Error(`Expected a regular screenshot file: ${target}`);
    await copyFile(resolve(scratch, path), target);
  }
} finally {
  try { await browser?.close(); }
  finally {
    try { await server?.stop(); }
    finally { await rm(scratch, { recursive: true, force: true }); }
  }
}

const project = (await json(resolve(root, 'factory/github-issues.json'))).repository;
const results = cases.flatMap(({ caseId, phase, operations }) => operations.map((operation) =>
  `| \`${caseId}\` | ${labels.get(phase)} | \`${operation}\` | Pass |`));
console.log(`## Related tests

${results.length} explorer checks captured. The trusted evaluation passed ${report.summary.passed}/${report.summary.total} checks including accepted regressions.

| Case | Explorer phase | Check | Result |
| --- | --- | --- | --- |
${results.join('\n')}

## Evidence

${cases.map(({ caseId, phase, path }) => `![Asrai test explorer · ${caseId} · ${labels.get(phase)}](https://raw.githubusercontent.com/${project}/@EVIDENCE_COMMIT@/${path})`).join('\n\n')}`);
