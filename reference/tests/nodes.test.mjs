import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowser, inspectSvg } from '../browser.mjs';
import { drawingFlowFailures } from '../../evaluation/lib/flow.mjs';

test('inspect actual node text at both scales and distinguish the decision contour', async t => {
  const browser = await createBrowser();
  t.after(() => browser.close());
  const study = {scheme:'light'};
  const model = {nodes:[{id:'desk', shape:'rect'}, {id:'choice', shape:'diamond'}], edges:[]};
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="370" height="120" viewBox="0 0 370 120"
      role="img" font-family="sans-serif" font-size="16" font-weight="600" fill="#17271F">
    <title>Order</title><rect width="370" height="120" fill="#F4F6ED"/>
    <g data-node-id="desk">
      <rect data-node-shape="true" x="10" y="29" width="160" height="62" rx="16" fill="white" stroke="#A8BAAE"/>
      <text x="90" y="60" text-anchor="middle" dominant-baseline="central">Order desk</text>
    </g>
    <g data-node-id="choice">
      <polygon data-node-shape="true" points="280,10 360,60 280,110 200,60" fill="white" stroke="#A8BAAE"/>
      <text x="280" y="60" text-anchor="middle" dominant-baseline="central">Ready?</text>
    </g></svg>`;
  async function check(source) {
    const result = await inspectSvg(browser,source,{inspectFlow:true,nodeStudy:study});
    return result.failures.length ? result.failures : drawingFlowFailures(model,result.flow,undefined,study);
  }
  assert.deepEqual(await check(svg),[]);
  for (const [from,to,reason] of [
    ['x="90"','x="160"',/outside node/],
    ['x="90"','x="100"',/centering/],
    ['font-size="16"','font-size="8"',/type/],
    ['font-weight="600"','font-weight="400"',/outline or text/],
    ['points="280,10 360,60 280,110 200,60"','points="200,10 360,10 360,110 200,110"',/outline or text/],
    ['Ready?', 'Ready for coffee?', /inner contour/],
    ['#17271F','#FFFFFF',/text expected/],
    ['#F4F6ED','#10201C',/canvas/],
    ['rx="16"', 'rx="0"', /outline/],
    ['rx="16"', 'rx="16" ry="0"', /outline/],
    ['x="90"', 'x="90" stroke="white" stroke-width="10"', /unscaled label/],
    ['<svg ', '<svg transform="scale(.1)" ', /export/],
    ['<title>Order', '<title>', /accessible/],
    ['<title>', '<script/><title>', /./],
  ]) assert.match((await check(svg.replace(from,to))).join(),reason,from);
});
