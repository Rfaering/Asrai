import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, copyFile, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { options, json, root } from '../../../evaluation/lib/io.mjs';
import { digestTree } from '../../../evaluation/run.mjs';
import { evidenceBinding, explorerEvidence } from '../../../factory/explorer-evidence.mjs';
import { verifyAcceptance } from '../../../factory/integrity.mjs';
import { serve } from './serve.mjs';

const opts = options(process.argv.slice(2));
if (!opts.candidate || !opts.report || Object.keys(opts).length !== 2) {
  throw new Error('Required: --candidate <checkout> --report <report.json>');
}
const candidate = resolve(opts.candidate);
const report = await json(resolve(opts.report));
const capability = report.requestedCapability;
const cases = explorerEvidence(report);
const acceptance = await verifyAcceptance();
if (createHash('sha256').update(JSON.stringify(acceptance)).digest('hex') !== report.acceptanceSha256) {
  throw new Error('Run capture from the same acceptance baseline that produced the report.');
}
const sourceDir = resolve(candidate, 'src');
async function verifySource() {
  if (await digestTree(sourceDir) !== report.candidateTreeSha256) {
    throw new Error('Candidate source differs from the evaluated source. Rerun evaluation.');
  }
}
await verifySource();
const artifacts = resolve(candidate, 'artifacts');
await mkdir(artifacts, { recursive: true });
const scratch = await mkdtemp(resolve(artifacts, 'explorer-capture-'));
let server, browser;
try {
  const { chromium } = await import('../../../reference/node_modules/playwright/index.mjs');
  server = await serve(candidate);
  browser = await chromium.launch();
  const page = await browser.newPage({ baseURL: server.url, viewport: { width: 1366, height: 900 } });
  for (const { caseId, phase, label, path, operations } of cases) {
    const fragment = new URLSearchParams({ case: caseId, phase });
    await page.goto(`/?${fragment}#${fragment}`);
    await page.getByRole('heading', { name: caseId, exact: true }).waitFor();
    const filter = page.getByRole('searchbox', { name: 'Filter cases' });
    await filter.fill(capability);
    await filter.blur();
    await page.getByRole('button', { name: label, exact: true, pressed: true }).waitFor();
    for (const operation of operations) {
      const check = page.locator('#expected .expectation-group').filter({
        has: page.getByRole('heading', { name: `${capability} · ${operation}`, exact: true }),
      });
      await check.getByText('Matches expectation', { exact: true }).waitFor();
    }
    const status = page.locator('#run-status');
    await status.filter({ hasText: /^(Accepted|Rejected|Completed)$/ }).waitFor();
    const diagram = page.locator('#response img');
    if (await diagram.count()) await page.waitForFunction(() => document.querySelector('#response img')?.naturalWidth > 0);
    await page.screenshot({ path: resolve(scratch, path), fullPage: true, animations: 'disabled' });
  }
  await verifySource();
  for (const { path } of cases) {
    const target = resolve(candidate, path);
    await mkdir(dirname(target), { recursive: true });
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
const results = cases.flatMap(({ caseId, label, operations }) => operations.map((operation) =>
  `| \`${caseId}\` | ${label} | \`${operation}\` | Pass |`));
console.log(`## Related tests

${results.length} feature checks passed. The trusted evaluation passed ${report.summary.passed}/${report.summary.total} checks including dependency and accepted regressions.

| Case | Explorer phase | Check | Result |
| --- | --- | --- | --- |
${results.join('\n')}

## Evidence

${evidenceBinding(report)}
${cases.map(({ caseId, label, path }) => `![Asrai test explorer · ${caseId} · ${label}](https://raw.githubusercontent.com/${project}/@EVIDENCE_COMMIT@/${path})`).join('\n\n')}`);
