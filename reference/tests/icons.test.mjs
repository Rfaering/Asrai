import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowser, inspectSvg } from '../browser.mjs';
import { drawingFlowFailures } from '../../evaluation/lib/flow.mjs';
import { iconPaths } from '../../evaluation/lib/icons.mjs';

// A small authored drawing, independent of the product renderer.
function sample(name, dark = false) {
  const tile = dark ? '#2a4b42' : '#dcf1e6';
  const ink = dark ? '#d6f9e4' : '#185340';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="172" height="94" viewBox="0 0 172 94"
    role="img" font-family="sans-serif" font-size="16" font-weight="600" fill="${dark ? '#f2f7ef' : '#17271f'}">
    <title>Steps</title>
    <rect width="172" height="94" fill="${dark ? '#10201c' : '#f4f6ed'}"/>
    <g data-node-id="b">
      <rect data-node-shape="true" x="16" y="16" width="140" height="62" rx="16"
        fill="#758785" stroke="${dark ? '#52695f' : '#a8baae'}"/>
      <g role="presentation" transform="translate(28 30)">
        <rect width="34" height="34" rx="9" fill="${tile}"/>
        <path d="${iconPaths[name]}" fill="none" stroke="${ink}" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <text x="108" y="47" text-anchor="middle" dominant-baseline="central">Mix</text>
    </g></svg>`;
}

test('icon identity, visibility, separation, decoration and paint use the actual SVG', async t => {
  const browser = await createBrowser();
  t.after(() => browser.close());
  async function check(svg, icon, scheme='light') {
    const study = {icons:true,scheme};
    const model = {nodes:[{id:'b',shape:'rect',fill:'#758785',icon}],edges:[]};
    const result = await inspectSvg(browser,svg,{inspectFlow:true,nodeStudy:study});
    return result.failures.length ? result.failures : drawingFlowFailures(model,result.flow,undefined,study);
  }
  for (const name of ['coffee','chef','database']) {
    assert.deepEqual(await check(sample(name),name),[]);
    assert.deepEqual(await check(sample(name,true),name,'dark'),[]);
  }
  const svg = sample('coffee');
  assert.match((await check(svg,undefined)).join(),/unexpected tile/);
  assert.match((await check(svg,'chef')).join(),/incorrect icon/);
  for (const [from,to,reason] of [
    [iconPaths.coffee,'M7 14 H22',/incorrect icon/],
    ['role="img"', 'role="img" aria-label="cup"',/accessible/],
    ['role="presentation"','aria-label="Coffee"',/incorrect icon|accessible/],
    ['<path ', '<path opacity="0" ',/incorrect icon/],
    ['#185340','#dcf1e6',/contrast/],
    ['#758785','#ffffff',/fill expected/],
    ['width="34"', 'width="33"',/incorrect icon/],
    ['28 30','65 30',/placement/],
    ['28 30','28 24',/placement/],
    ['x="108"', 'x="86"',/centering/],
    ['<path ', '<path transform="scale(.5)" ',/incorrect icon/],
    ['<path ', '<path stroke-dasharray="1 100" ',/incorrect icon/],
    ['<path ', '<image href="https://example.invalid/icon.svg"/><path ',/unsafe/],
    ['<path ', '<script/><path ',/unsafe/],
  ]) assert.match((await check(svg.replace(from,to),'coffee')).join(),reason,from);
});
