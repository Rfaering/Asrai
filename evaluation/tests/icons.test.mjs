import test from 'node:test';
import assert from 'node:assert/strict';
import { readCases, readBacklog } from '../lib/contract.mjs';
import { json } from '../lib/io.mjs';
import { compareResponse } from '../lib/compare.mjs';
import { iconSpacingFailures } from '../lib/icons.mjs';

const cases = await readCases(new Set(['FC053','FC054']),1729);
const fixture = id => cases.find(f=>f.id === id);

test('FC054 decorates the two entire routing examples without editing the graph', async () => {
  const cap = (await readBacklog()).capabilities.find(c=>c.id === 'FC054');
  assert.equal((await json('factory/github-issues.json')).issues.FC054,199);
  assert.deepEqual(cap.dependencies,['FC053','FC045']);
  const icons = cases.filter(f=>f.checks.some(c=>c.capability === cap.id));
  assert.deepEqual(icons.map(f=>f.id),cap.referenceBehaviour.fixtures);
  for (const f of icons.filter(f=>f.graph)) {
    assert.equal(f.nodeStudy.icons.plain,f.source.split('\n').filter(line=>!line.startsWith('icon ')).join('\n'));
    assert.deepEqual(f.checks.map(c=>c.operation),['validate','parse','layout','render','determinism']);
  }
  for (const [id,targets] of [['cafe',{bar:'coffee',food:'chef'}],['services',{db:'database'}]]) {
    const f = fixture('icons-'+id), control = fixture('routes-'+id);
    assert.equal(f.nodeStudy.icons.plain,control.source);
    assert.deepEqual(f.routes,control.routes);
    const graph = structuredClone(control.graph);
    for (const [key,name] of Object.entries(targets)) graph.nodes.find(n=>n.id===key).icon=name;
    assert.deepEqual(f.graph,graph);
  }
});

test('parse preserves assignment by ID and the existing author fill', () => {
  for (const id of ['icons-repeat','icons-fill']) {
    const f = fixture(id);
    const parse = model => compareResponse({status:'ok',model}, f.checks.find(c=>c.operation==='parse'));
    const graph = structuredClone(f.graph);
    assert.deepEqual(parse(graph),[]);
    if (id === 'icons-repeat') {
      assert.equal(graph.nodes[1].icon,'chef');
      graph.nodes[0].icon = graph.nodes[1].icon;
      delete graph.nodes[1].icon;
    } else {
      assert.equal(graph.nodes[0].fill,'#758785');
      delete graph.nodes[0].fill;
    }
    assert.ok(parse(graph).length);
  }
});

test('width comparisons reject a missing tile allowance and a permanent gap on both exports', () => {
  const {graph,nodeStudy} = fixture('icons-repeat');
  const box = (id,width) => ({id,width,height:62});
  const plain = {nodes:[box('icon',96),box('b',96),box('c',550)]};
  const shown = {nodes:[box('icon',96),box('b',140),box('c',594)]};
  const check = () => iconSpacingFailures(shown,graph,plain,nodeStudy.icons.widths);
  assert.deepEqual(check(),[]);
  shown.nodes[2].width = 550;
  assert.deepEqual(check(),['icon space: c']);
  shown.nodes[2].width = 594;
  shown.nodes[0].width = plain.nodes[0].width = 140;
  assert.deepEqual(check(),['empty icon slot: icon']);
});

test('generic rejection cannot stand in for a useful icon diagnostic', () => {
  for (const [id,token,column] of [['unknown','whisk',10],['missing','absentDesk',6]]) {
    const check = fixture('icons-'+id).checks[0];
    const validate = (message,col=column) => compareResponse({status:'ok',accepted:false,
      diagnostics:[{code:'ASRAI_UNSUPPORTED',line:3,column:col,severity:'error',message}]},check);
    assert.deepEqual(validate('Unknown '+token),[]);
    assert.ok(validate('Unsupported input').length);
    assert.ok(validate('The target is missing').length);
    assert.ok(validate(token,1).length);
  }
});
