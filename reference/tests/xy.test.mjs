import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createEngine } from '../../evaluation/engine.mjs';
import { json } from '../../evaluation/lib/io.mjs';

// Fixed responses from a test double. No chart implementation or reference geometry.
const scene = {width:340, height:260, zeroY:220, tenY:20, bars:[
  {label:'Mon', x:60, y:160, width:40, height:60},
  {label:'Tue', x:160, y:80, width:40, height:140},
  {label:'Wed', x:260, y:120, width:40, height:100},
]};
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="260" viewBox="0 0 340 260" role="img">
  <title>Mon: 3, Tue: 7, Wed: 5</title>
  <line x1="40" x2="320" y1="20" y2="20" stroke="black"/>
  <line x1="40" x2="320" y1="220" y2="220" stroke="black"/>
  <text x="12" y="25">10</text><text x="12" y="225">0</text>
  <rect x="60" y="160" width="40" height="60"/>
  <rect x="160" y="80" width="40" height="140"/>
  <rect x="260" y="120" width="40" height="100"/>
  <text x="80" y="244" text-anchor="middle">Mon</text>
  <text x="180" y="244" text-anchor="middle">Tue</text>
  <text x="280" y="244" text-anchor="middle">Wed</text>
</svg>`;

test('XY render checks measure the visible drawing independently of a correct scene', async t => {
  const dir = await mkdtemp(resolve(tmpdir(), 'xy-test-'));
  const src = resolve(dir,'src');
  await mkdir(src);
  const engine = createEngine(dir);
  t.after(async () => { await engine.close(); await rm(dir, {recursive:true, force:true}); });
  const [fixture] = await json('fixtures/xy/cases.json');
  const policy = await json('specs/policy.json');
  for (const [drawing, error] of [
    [svg, null],
    [svg.replace('>Tue<','>Mon<').replace('>Mon<','>Tue<'), /category differs/],
    [svg.replace('height="60"', 'height="68"'), /zero baseline/],
    [svg.replace('y="80" width="40" height="140"', 'y="20" width="40" height="200"'), /wrong bar height/],
    [svg.replace('x="60"', 'x="60" fill="transparent"'), /invisible/],
    [svg.replace('x="60"', 'x="60" onclick="bad()"'), /unsafe/],
    [svg.replace('x="80" y="244"', 'x="80 80 80" y="244"'), /one position/],
    [svg.replace('>10<','>7<'), /scale/],
    [svg.replace('Tue: 7','Tue: 3'), /accessible/],
    [svg.replace('x="60"', 'x="55"').replace('width="40"', 'width="50"'), /declared scene/],
  ]) {
    const response = {status:'ok', scene, svg:drawing};
    await writeFile(resolve(src,'adapter.mjs'), 'console.log(' + JSON.stringify(JSON.stringify(response)) + ');');
    const {checks} = await engine.runPhase(fixture,'render',policy);
    assert.equal(checks.length, 2);
    for (const check of checks) {
      assert.equal(check.outcome, error ? 'fail' : 'pass', JSON.stringify(check));
      if (error) assert.match(check.failures.join(), error);
    }
  }
});
