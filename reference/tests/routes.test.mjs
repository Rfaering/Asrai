import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowser, inspectSvg } from '../browser.mjs';
import { drawingFlowFailures } from '../../evaluation/lib/flow.mjs';
import { foldMarkerFailures } from '../../evaluation/lib/fold.mjs';
import { drawnRouteFailures } from '../../evaluation/lib/routes.mjs';

test('inspect the painted port, tip, intervening route and edge text in pinned Chromium', async t => {
  const browser = await createBrowser();
  t.after(()=>browser.close());
  const study = {scheme:'light'};
  const model = {nodes:[{id:'A',shape:'rect'},{id:'B',shape:'rect'}],
    edges:[{source:'A',target:'B',label:'Yes',directed:true}]};
  const scene = {width:380,height:120,nodes:[{id:'A',x:10,y:29,width:100,height:62},
    {id:'B',x:270,y:29,width:100,height:62}],edges:[{points:[{x:110,y:60},{x:270,y:60}]}]};
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="120" viewBox="0 0 380 120"
      role="img" font-family="sans-serif" font-size="16" font-weight="600" fill="#17271F">
    <title>Ports</title>
    <defs>
      <marker id="tip" markerWidth="10" markerHeight="8" markerUnits="userSpaceOnUse" viewBox="0 0 10 8" refX="10" refY="4" orient="auto">
        <path d="M0 0 L10 4 L0 8 Z" fill="#798D82"/>
      </marker>
      <marker id="port" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" viewBox="0 0 6 6" refX="3" refY="3" orient="auto-start-reverse">
        <circle cx="3" cy="3" r="2.5" fill="#798D82"/>
      </marker>
    </defs>
    <rect width="380" height="120" fill="#F4F6ED"/>
    <path data-edge-source="A" data-edge-target="B" d="M110 60 L270 60" fill="none" stroke="#798D82"
      stroke-width="1.5" marker-start="url(#port)" marker-end="url(#tip)"/>
    <text data-edge-source="A" data-edge-target="B" x="170" y="46" fill="#172b44">Yes</text>
    ${scene.nodes.map(n => `<g data-node-id="${n.id}">
      <rect data-node-shape="true" x="${n.x}" y="29" width="100" height="62" rx="16" fill="white" stroke="#A8BAAE"/>
      <text x="${n.x+50}" y="60" text-anchor="middle" dominant-baseline="central">${n.id}</text>
    </g>`).join('')}
  </svg>`;
  async function check(source) {
    const result = await inspectSvg(browser,source,{inspectFlow:true,nodeStudy:study,routes:true});
    return result.failures.length ? result.failures : [...drawingFlowFailures(model,result.flow,undefined,study),
      ...drawnRouteFailures(scene,model,result.flow,study.scheme)];
  }
  const folded = async text => foldMarkerFailures((await inspectSvg(browser, text,
    { inspectFlow: true, nodeStudy: study, routes: true })).flow);
  assert.deepEqual(await folded(svg), []);
  assert.match((await folded(svg.replace('marker-start="url(#port)"', ''))).join(), /source port/);
  assert.match((await folded(svg.replace('refX="10"', 'refX="4"'))).join(), /arrowhead/);
  assert.deepEqual(await check(svg),[]);
  assert.deepEqual(await check(svg.replace('L270 60','L120 60 Q150 60 180 60 C190 60 210 60 250 60 L270 60')),[]);
  for (const [from,to,reason] of [
    ['refX="10"','refX="4"',/arrowhead/],
    ['orient="auto"','orient="90"',/tips differ/],
    ['markerWidth="10"','markerWidth="20"',/arrowhead/],
    ['userSpaceOnUse','strokeWidth',/arrowhead/],
    ['r="2.5"','r="1"',/source port/],
    ['marker-start="url(#port)"','',/source port/],
    ['L270 60','L270.2 60 L270 60',/arrowhead/],
    ['L270 60','L270.0008 60 L270 60',/arrowhead/],
    ['L270 60','L269.999 60.001 L270 60',/arrowhead/],
    ['L270 60','L120 60 Q190 0 260 60 L270 60',/differs from scene/],
    ['L270 60','L160 60 M200 60 L270 60',/continuous/],
    ['L270 60','L260 60',/detached/],
    ['y="46"','y="62"',/obscures/],
    ['y="46"','y="109"',/too far/],
    ['#172b44','#F4F6ED',/hidden/],
    ['x="170"','x="40"',/overlaps a node/],
  ]) assert.match((await check(svg.replace(from,to))).join(),reason,from);
});
