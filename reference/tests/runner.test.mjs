import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createEngine } from '../../evaluation/engine.mjs';
import { json } from '../../evaluation/lib/io.mjs';
const directory=await mkdtemp(resolve(tmpdir(),'asrai-render-evaluator-'));
const sourceDirectory=resolve(directory,'src');await mkdir(sourceDirectory);
const fixtures=await json('fixtures/flowchart/cases.json');
const scene={width:240,height:100,nodes:[{id:'A',x:10,y:10,width:70,height:40},{id:'B',x:160,y:10,width:70,height:40}],edges:[{source:'A',target:'B',points:[{x:80,y:30},{x:160,y:30}]}]};
const svg='<svg xmlns="http://www.w3.org/2000/svg" role="img" width="240" height="100" viewBox="0 0 240 100"><title>Test-only evaluator mock</title><defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z"/></marker></defs><g data-node-id="A"><rect data-node-shape="true" x="10" y="10" width="70" height="40"/><text x="20" y="35" fill="white" font-family="Arial" font-size="12">Start</text></g><g data-node-id="B"><rect data-node-shape="true" x="160" y="10" width="70" height="40"/><text x="170" y="35" fill="white" font-family="Arial" font-size="12">Finish</text></g><path data-edge-source="A" data-edge-target="B" d="M80 30 L160 30" stroke="black" marker-end="url(#arrow)"/><text data-edge-source="A" data-edge-target="B" x="110" y="25">yes</text></svg>';
const scenes={
  'layout-lr':scene,
  'layout-rl':{...scene,nodes:[{...scene.nodes[0],x:160},{...scene.nodes[1],x:10}],edges:[{source:'A',target:'B',points:[{x:160,y:30},{x:80,y:30}]}]},
  'layout-tb':{width:100,height:140,nodes:[{id:'A',x:10,y:10,width:70,height:40},{id:'B',x:10,y:90,width:70,height:40}],edges:[{source:'A',target:'B',points:[{x:45,y:50},{x:45,y:90}]}]},
  'layout-bt':{width:100,height:140,nodes:[{id:'A',x:10,y:90,width:70,height:40},{id:'B',x:10,y:10,width:70,height:40}],edges:[{source:'A',target:'B',points:[{x:45,y:90},{x:45,y:50}]}]},
};
async function mock(svgValue, overrides = {}) {
  const responses={};
  for(const f of fixtures) {
    const byOperation={validate:{status:'ok',accepted:f.oracle.accepted,diagramType:'flowchart',diagnostics:f.oracle.accepted?[]:[{code:'MOCK_ERROR',severity:'error',line:1,column:1,message:'test only'}]},parse:{status:'ok',model:f.oracle.model}};
    if(f.id==='edge-label'){byOperation.layout={status:'ok',scene};byOperation.render={status:'ok',scene,svg:svgValue};}
    else if(scenes[f.id])byOperation.layout={status:'ok',scene:scenes[f.id]};
    Object.assign(byOperation, overrides[f.id]);
    responses[f.source]=byOperation;
  }
  await writeFile(resolve(sourceDirectory,'responses.json'),JSON.stringify(responses));
  const path=resolve(sourceDirectory,'adapter.mjs');
  await writeFile(path,"import {readFile} from 'node:fs/promises';let input='';for await(const c of process.stdin)input+=c;const r=JSON.parse(input),responses=JSON.parse(await readFile(new URL('./responses.json',import.meta.url),'utf8'));console.log(JSON.stringify(responses[r.source]?.[r.operation]??{status:'unimplemented'}));");
}
test('shared engine accepts measured SVG and rejects false SVG independently of the declared scene',async(t)=>{
  // Fixture response table is a test double, never diagram implementation or product evidence.
  const engine=createEngine(directory);
  t.after(async()=>{await engine.close();await rm(directory,{recursive:true,force:true});});
  const policy=await json('specs/policy.json');
  const edge=fixtures.find(({id})=>id==='edge-label');
  const fixture={...edge,checks:edge.checks.filter(({capability})=>capability==='FC010')};
  await mock(svg);
  const pass=await engine.runPhase(fixture,'render',policy);
  assert.equal(pass.checks[0].outcome,'pass',JSON.stringify(pass.checks));
  const grouped={...fixture,checks:[
    fixture.checks[0],
    ...[['FC011','security'],['FC012','determinism'],['FC013','benchmark']].map(([capability,operation])=>
      ({...fixture.checks[0],capability,operation})),
  ]};
  const phases=await engine.runCase(grouped,policy);
  assert.deepEqual(Object.keys(phases),['render']);
  assert.ok(phases.render.checks.every(({outcome})=>outcome==='pass'),JSON.stringify(phases.render.checks));
  assert.equal(new Set(phases.render.checks.map(({metrics})=>metrics.elapsedMs)).size,1);
  assert.equal(phases.render.checks.at(-1).metrics.benchmark.samplesMs.length,policy.benchmark.samples);
  for(const [name,changed]of [['blank','<svg xmlns="http://www.w3.org/2000/svg"/>'],['missing-node',svg.replace('data-node-id="A"','data-node-id="wrong"')],['scene-lie',svg.replace('x="10" y="10" width="70"','x="12" y="10" width="70"')],['invisible-label',svg.replace('fill="white"','fill="none"')],['missing-arrow',svg.replace('marker-end="url(#arrow)"','')],['missing-edge-label',svg.replace('>yes</text>','>wrong</text>')]]) {
    await mock(changed);
    const report=await engine.runPhase(fixture,'render',policy);
    assert.equal(report.checks[0].outcome,'fail',name);
  }
  for(const layout of fixtures.filter(({id})=>Object.hasOwn(scenes,id))) {
    const result=await engine.runPhase(layout,'layout',policy);
    assert.ok(result.checks.every(({outcome})=>outcome==='pass'),JSON.stringify(result.checks));
  }

  const themeInput = fixtures.find(({ id }) => id === 'theme-full');
  const paletteCase = {
    ...themeInput,
    checks: [{
      capability: 'FC015',
      operation: 'render',
      expected: { ...fixture.checks[0].expected, palette: { nodeText: '#143D37' }, baselineSource: fixture.source },
    }],
  };
  const recolored = svg.replaceAll('fill="white"', 'fill="#143d37"');
  const paletteResult = async (coloredSvg, coloredScene = scene) => {
    await mock(svg, { [themeInput.id]: { render: { status: 'ok', scene: coloredScene, svg: coloredSvg } } });
    const report = await engine.runPhase(paletteCase, 'render', policy);
    return report.checks[0];
  };
  const palettePass = await paletteResult(recolored);
  assert.equal(palettePass.outcome, 'pass', JSON.stringify(palettePass.failures));
  const resized = await paletteResult(recolored.replaceAll('240', '260'), { ...scene, width: 260 });
  assert.deepEqual(resized.failures, ['palette changed geometry']);
  const retitled = await paletteResult(recolored.replace('Test-only evaluator mock', 'Different accessible title'));
  assert.deepEqual(retitled.failures, ['palette changed accessible text']);

  const subgraphFixture = fixtures.find(({ id }) => id === 'subgraph-semicolon');
  const groupScene = {
    width: 240, height: 100,
    nodes: ['A', 'B', 'C'].map((id, index) => ({ id, x: 20 + 70 * index, y: 40, width: 40, height: 40 })),
    edges: [
      { source: 'A', target: 'B', points: [{ x: 60, y: 60 }, { x: 90, y: 60 }] },
      { source: 'B', target: 'C', points: [{ x: 130, y: 60 }, { x: 160, y: 60 }] },
    ],
    subgraphs: [{ id: 'Work', x: 10, y: 10, width: 130, height: 80 }],
  };
  const frame = '<g data-subgraph-id="Work"><rect data-subgraph-shape="true" x="10" y="10" width="130" height="80" fill="none" stroke="black"/><text x="20" y="30">Work</text></g>';
  const groupSvg = svg.split('<g data-node-id=')[0] + frame + groupScene.nodes.map(({ id, x }) =>
    `<g data-node-id="${id}"><rect data-node-shape="true" x="${x}" y="40" width="40" height="40"/><text x="${x + 10}" y="65" fill="white">${id}</text></g>`).join('')
    + '<path data-edge-source="A" data-edge-target="B" d="M60 60 L90 60" stroke="black" marker-end="url(#arrow)"/>'
    + '<path data-edge-source="B" data-edge-target="C" d="M130 60 L160 60" stroke="black"/></svg>';
  const groupResult = async (svg, scene = groupScene) => {
    await mock(undefined, { [subgraphFixture.id]: { render: { status: 'ok', scene, svg } } });
    const report = await engine.runPhase(subgraphFixture, 'render', policy);
    return report.checks[0];
  };
  const rendered = await groupResult(groupSvg);
  assert.equal(rendered.outcome, 'pass', JSON.stringify(rendered.failures));
  for (const [changed, failure] of [
    [groupSvg.replace(frame, ''), 'scene subgraph coverage differs'],
    [groupSvg.replace('width="130"', 'width="125"'), 'SVG subgraph geometry differs from scene'],
    [groupSvg.replace('width="130"', 'width="110"'), 'subgraph does not contain its members'],
    [groupSvg.replace('stroke="black"', 'stroke="transparent"'), 'SVG subgraph border is invisible'],
    [groupSvg.replace('>Work</text>', '>Wrong</text>'), 'missing SVG subgraph label Work'],
    [groupSvg.replace('y="30">Work', 'y="98">Work'), 'SVG subgraph label outside its boundary'],
  ]) {
    const rendered = await groupResult(changed);
    assert.equal(rendered.outcome, 'fail');
    assert.ok(rendered.failures.includes(failure), JSON.stringify(rendered.failures));
  }
});
