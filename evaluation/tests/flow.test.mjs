import test from 'node:test';
import assert from 'node:assert/strict';
import { readBacklog, readCases, readFrameCases } from '../lib/contract.mjs';
import { compareResponse } from '../lib/compare.mjs';
import { geometryFailures } from '../lib/geometry.mjs';
import { layoutFlowFailures } from '../lib/flow.mjs';
import { capabilityStage, nextCapability } from '../../factory/backlog.mjs';
import { json } from '../lib/io.mjs';
import { validateBacklog } from '../../factory/validate.mjs';

const { capabilities } = await readBacklog();
const work = capabilities.filter(c => c.milestone === 'flowchart-extensions-v1');
const before = new Set(capabilities.filter(c => c.priority <= 24).map(c => c.id));
const cases = await readCases(new Set(work.map(c => c.id)), 1729);

test('all 26 extensions retain their executable checks, including work outside the active queue', async () => {
  const accepted = new Set(before);
  const links = (await json('factory/github-issues.json')).issues;
  assert.equal(work.length,26);
  assert.deepEqual(work.filter(c => capabilityStage(c,accepted) === 'blocked').map(c=>c.id),
    ['FC034','FC035','FC042','FC044','FC045']);
  for (const [index,c] of work.entries()) {
    if (index < 15) {
      assert.equal(nextCapability({capabilities:work,accepted}).id,c.id);
      accepted.add(c.id);
    }
    assert.equal(links[c.id],114+index);
    const fixtures = cases.filter(f => f.checks.some(check => check.capability === c.id));
    const valid = fixtures.filter(f => f.graph);
    assert.ok(valid.length >= 2);
    for (const {checks,graph} of valid) {
      const check = checks.find(k=>k.operation === 'parse');
      assert.deepEqual(compareResponse({status:'ok',model:graph},check),[]);
      const wrong = structuredClone(graph);
      if (wrong.edges.length > 1) wrong.edges.reverse();
      else if (wrong.edges.length) wrong.edges.length = 0;
      else wrong.nodes[0].label += '!';
      assert.ok(compareResponse({status:'ok',model:wrong},check).length);
    }
    const rejection = fixtures.find(f=>!f.graph).checks[0];
    assert.ok(compareResponse({status:'ok',accepted:true,diagramType:'flowchart',diagnostics:[]},rejection).length);
  }
  assert.equal(nextCapability({capabilities:work,accepted}), undefined);
});

test('FC051 follows FC038 without disturbing the extension order', async () => {
  const accepted = new Set(capabilities.filter(c => c.priority < 38).map(c => c.id));
  assert.equal((await json('factory/github-issues.json')).issues.FC051, 184);
  for (const id of ['FC038','FC051','FC039']) {
    assert.equal(nextCapability({capabilities,accepted}).id, id);
    accepted.add(id);
  }
});

test('diamond offsets cannot be replaced with coincident centered edges', () => {
  const { expected } = cases.find(f => f.id === 'diamond-parallel').checks.find(k => k.operation === 'layout');
  const scene = { width:272, height:80, nodes:[
    {id:'A', x:16, y:16, width:96, height:48}, {id:'B', x:160, y:16, width:96, height:48}],
    edges:[34,46].map(y => ({source:'A',target:'B',points:[{x:112,y},{x:172,y}]})) };
  assert.deepEqual(geometryFailures(scene, expected.model), []);
  assert.deepEqual(layoutFlowFailures(scene, expected), []);
  scene.edges[1].points[1].x = 160;
  assert.match(geometryFailures(scene, expected.model).join(), /detached.*B/);
  for (const edge of scene.edges) edge.points = [{x:112,y:40},{x:160,y:40}];
  assert.deepEqual(geometryFailures(scene, expected.model), []);
  assert.match(layoutFlowFailures(scene, expected).join(), /diamond ports/);
});

test('each FC014 rejection stays live until its own exact successor is evaluated',async () => {
  for (const [id,cap] of [['subgraph-endpoint','FC042'],['subgraph-direction','FC043']]) {
    const current = (await readCases(before,1729)).find(f=>f.id===id);
    assert.equal(current.checks[0].expected.diagnosticCode,'ASRAI_UNSUPPORTED');
    for (const selected of ['FC042','FC043']) {
      const queue = await readCases(new Set([...before, selected]),1729);
      assert.equal(queue.some(f=>f.id===id),selected!==cap);
      const successor = queue.find(f=>f.supersedes===id);
      assert.equal(successor.source,current.source);
      assert.equal(successor.checks[0].capability,cap);
      assert.equal(successor.checks[0].expected.accepted,true);
    }
    const raw = await json('fixtures/flowchart/cases.json');
    raw.find(f=>f.supersedes===id).source += 'X';
    assert.ok(validateBacklog({schemaVersion:1,capabilities},raw,[...before],await readFrameCases())
      .some(error=>error.includes('Invalid subgraph transition')));
  }
});

test('reject the invalid direction at its declaration and catch box-corner circle attachment',()=>{
  const [check] = cases.find(f=>f.id==='group-direction-invalid').checks;
  const response = line => ({status:'ok',accepted:false,
    diagnostics:[{code:'ASRAI_SYNTAX',severity:'error',message:'bad direction',line,column:11}]});
  assert.deepEqual(compareResponse(response(3),check),[]);
  assert.ok(compareResponse(response(5),check).length);
  const control = cases.find(f=>f.id==='circle-attached').checks.find(c=>c.operation==='render');
  const scene = {width:180,height:80,nodes:[
    {id:'X',x:10,y:10,width:60,height:60},{id:'Y',x:100,y:10,width:60,height:60}],
    edges:[{source:'X',target:'Y',points:[{x:70,y:40},{x:100,y:40}]}]};
  assert.deepEqual(layoutFlowFailures(scene,control.expected),[]);
  scene.edges[0].points[0].y=10;
  assert.ok(layoutFlowFailures(scene,control.expected).length);
});

test('group attachment requires the actual frame, not the inner member',()=>{
  const model = cases.find(f=>f.id==='group-edge').graph;
  const scene = {width:300,height:200, nodes:[
    {id:'A',x:20,y:20,width:20,height:20},{id:'B',x:20,y:120,width:20,height:20}],
    subgraphs:[{id:'Box',x:10,y:10,width:60,height:60}],
    edges:[{source:'Box',target:'B',points:[{x:30,y:70},{x:30,y:120}]}]};
  assert.deepEqual(geometryFailures(scene,model),[]);
  scene.edges[0].points[0].y=40;
  assert.ok(geometryFailures(scene,model).length);
});

test('minimum span, local direction, hidden constraint and collapse have distinct projections',()=>{
  const scene = {width:200,height:100,nodes:[
    {id:'A',x:10,y:10,width:30,height:30},{id:'B',x:100,y:10,width:30,height:30}],
    edges:[{source:'A',target:'B',points:[{x:40,y:25},{x:100,y:25}]}]};
  const layout = id=>cases.find(f=>f.id===id).checks.find(c=>c.operation==='layout').expected;
  const long = layout('long-span');
  assert.ok(layoutFlowFailures(scene,long,scene).length);
  const longer = structuredClone(scene);
  longer.nodes[1].x+=24;
  assert.deepEqual(layoutFlowFailures(longer,long,scene),[]);
  for (const id of ['invisible','group-direction']) {
    assert.deepEqual(layoutFlowFailures(scene,layout(id)),[]);
    assert.ok(layoutFlowFailures(scene,{...layout(id),leftOf:['B','A']}).length);
  }
  assert.ok(geometryFailures(scene,layout('invisible').model).length);
  assert.ok(geometryFailures(scene,layout('collapse').model).length);
  assert.deepEqual(layout('collapse').model.nodes,[{id:'Box',shape:'rect',label:'Work'}]);
});
