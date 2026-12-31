import test from 'node:test';
import assert from 'node:assert/strict';
import { readCases, readBacklog } from '../lib/contract.mjs';
import { nodeSpacingFailures } from '../lib/flow.mjs';
import { compareResponse } from '../lib/compare.mjs';
import { json } from '../lib/io.mjs';

test('FC052 preserves both complete graphs, a single label edit and an authored palette control', async () => {
  const {capabilities} = await readBacklog();
  const cap = capabilities.find(c=>c.id === 'FC052');
  assert.equal((await json('factory/github-issues.json')).issues.FC052,197);
  assert.deepEqual(cap.dependencies,['FC010','FC015','FC028','FC051']);
  const cases = (await readCases(new Set([cap.id]),1729)).filter(f=>f.checks.some(c=>c.capability===cap.id));
  assert.deepEqual(cases.map(f=>f.id),cap.referenceBehaviour.fixtures);
  for (const f of cases) {
    assert.ok(f.nodeStudy);
    assert.deepEqual(f.checks.map(c=>c.operation),['validate','parse','layout','render','determinism']);
    assert.ok(f.checks.find(c=>c.operation==='render').expected.inspectFlow);
  }
  const [cafe,services,order,long,author] = cases;
  assert.deepEqual([cafe,services].map(f=>[f.graph.nodes.length,f.graph.edges.length,f.nodeStudy.scheme]),
    [[20,20,'light'],[15,17,'dark']]);
  assert.equal(long.nodeStudy.short,order.source);
  assert.equal(long.source, order.source.replace('[Order desk]', '["'+long.graph.nodes[1].label+'"]'));
  assert.equal(author.nodeStudy.plain,order.source);
  assert.deepEqual(author.graph,order.graph);
  const merged = structuredClone(order.graph);
  merged.nodes = merged.nodes.filter(n=>n.id !== 'other');
  merged.edges.at(-1).source = 'app';
  assert.ok(compareResponse({status:'ok',model:merged},order.checks[1]).length);
});

test('the longer label grows its box and leaves a real gap to the next node', () => {
  const model = {nodes:[{id:'desk',shape:'rect'},{id:'next',shape:'rect'}],edges:[{source:'desk',target:'next'}]};
  const scene = (width,gap=20) => ({nodes:[
    {id:'desk',x:10,y:10,width,height:62}, {id:'next',x:10+width+gap,y:10,width:100,height:62}]});
  const short = scene(140);
  assert.deepEqual(nodeSpacingFailures(scene(480),model,short),[]);
  assert.match(nodeSpacingFailures(scene(140),model,short).join(),/widen/);
  assert.match(nodeSpacingFailures(scene(480,19),model,short).join(),/separation/);
  assert.match(nodeSpacingFailures(scene(480,-610),model,short).join(),/left-to-right/);
});

test('a reciprocal pair keeps the first arrow’s ordering and minimum gap', () => {
  const model = {
    nodes: [{id:'a',shape:'rect'}, {id:'b',shape:'rect'}],
    edges: [{source:'a',target:'b'}, {source:'b',target:'a'}],
  };
  const scene = (x, y = 0) => ({nodes:[
    {id:'a',x:0,y:0,width:96,height:62}, {id:'b',x,y,width:96,height:62},
  ]});
  assert.deepEqual(nodeSpacingFailures(scene(116),model), []);
  assert.match(nodeSpacingFailures(scene(115,100),model).join(), /left-to-right/);
  assert.match(nodeSpacingFailures(scene(-116),model).join(), /left-to-right/);
  model.edges.reverse();
  assert.deepEqual(nodeSpacingFailures(scene(-116),model), []);
});
