import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { createBrowser, observe } from './browser.mjs';
import { json, root, writeJson } from '../evaluation/lib/io.mjs';
import { authoredCases } from '../evaluation/lib/contract.mjs';
import { normalizeModel } from '../evaluation/lib/compare.mjs';
import { operationFor } from '../evaluation/lib/operations.mjs';
import { paletteFailures } from '../evaluation/lib/palette.mjs';
import { isDeepStrictEqual } from 'node:util';
import { referenceFlowFailures } from './flow.mjs';
const mode=process.argv[2];
if (!['capture','verify'].includes(mode)) throw new Error('Usage: node reference/cli.mjs capture|verify');
const cases=await authoredCases();
const config=await json('reference/config.json');
const browser=await createBrowser();
let failures=0;
const observations=[];
try {
  for (const fixture of cases) {
    const render=fixture.checks.some(c=>['layout','render'].includes(operationFor(c.operation)));
    const observed=await observe(browser,fixture.source,config,{render,recordPalette:!!fixture.oracle.palette,recordFlow:!!fixture.graph});
    const errors=[];
    const expectation=fixture.oracle;
    if (observed.accepted!==expectation.accepted) errors.push('reference acceptance differs from specification');
    if (expectation.model && !isDeepStrictEqual(normalizeModel(observed.model),normalizeModel(expectation.model))) errors.push('reference semantics differ from specification');
    if (fixture.graph && observed.accepted) errors.push(...referenceFlowFailures(fixture,observed));
    if (!fixture.graph && expectation.model?.type === 'flowchart' && render && observed.accepted && (!observed.svg || observed.visual.nodeCount!==expectation.model.nodes.length)) errors.push('reference render node coverage differs');
    if (render && observed.accepted && expectation.model?.subgraphs) {
      const rendered=observed.visual?.subgraphs ?? [];
      const groups=expectation.model.subgraphs;
      if (rendered.length!==groups.length || groups.some(({id,label})=>!rendered.some(group=>group.id===id && group.label===label && group.hasBounds))) {
        errors.push('reference render subgraph coverage or labels differ');
      }
    }
    if (expectation.palette) errors.push(...paletteFailures(expectation.palette, observed.visual?.palette));
    const {svg,...summary}=observed;
    observations.push({id:fixture.id,...summary,failures:errors});
    failures+=errors.length;
    console.log(`${errors.length?'FAIL':'PASS'} ${fixture.id}${errors.length?': '+errors.join(', '):''}`);
  }
} finally { await browser.close(); }
const digest=async path=>createHash('sha256').update(await readFile(resolve(root,path))).digest('hex');
const report={schemaVersion:1,mermaid:'11.17.2',playwright:'1.65.1',chromium:browser.version,node:process.version,platform:process.platform,configSha256:await digest('reference/config.json'),lockSha256:await digest('reference/package-lock.json'),fixturesSha256:await digest('fixtures/flowchart/cases.json'),xyFixturesSha256:await digest('fixtures/xy/cases.json'),adapterSha256:await digest('reference/browser.mjs'),cliSha256:await digest('reference/cli.mjs'),flowSha256:await digest('reference/flow.mjs'),failures,observations};
await writeJson('artifacts/reference/report.json',report);
if (mode==='capture') await writeJson('reference/observations.json',report);
process.exitCode=failures?1:0;
