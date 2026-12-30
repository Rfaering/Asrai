import test from 'node:test';
import assert from 'node:assert/strict';
import { readCases, readFrameCases, readBacklog } from '../lib/contract.mjs';
import { json } from '../lib/io.mjs';
import { geometryFailures } from '../lib/geometry.mjs';
import { routeFailures } from '../lib/routes.mjs';
import { selectedIds } from '../run.mjs';

test('FC053 reuses the full automatic inputs and keeps accepted motion in review', async () => {
  const backlog = await readBacklog();
  const cap = backlog.capabilities.find(c=>c.id === 'FC053');
  assert.equal((await json('factory/github-issues.json')).issues.FC053,198);
  assert.deepEqual(cap.dependencies,['FC051','FC052']);
  const ids = selectedIds(backlog,cap.id);
  const all = await readCases(ids,1729);
  const cases = all.filter(f=>f.checks.some(c=>c.capability === cap.id));
  assert.ok(cases.every(f=>f.routes));
  assert.deepEqual(cases.map(f=>f.id),cap.referenceBehaviour.fixtures);
  for (const f of cases) {
    assert.deepEqual(f.checks.map(c=>c.operation),['validate','parse','layout','render','determinism']);
    assert.ok(f.checks.every(c=>c.capability === cap.id));
  }
  for (const f of cases.slice(0,2)) {
    const control = all.find(c=>c.id===f.id.replace('routes-','nodes-'));
    assert.equal(f.source,control.source);
    assert.deepEqual(f.graph,control.graph);
    assert.deepEqual(f.nodeStudy,control.nodeStudy);
  }
  assert.deepEqual(cases.filter(f=>f.routes.lanes).map(f=>f.graph.direction),['LR','RL','TB','BT']);
  for (const id of ['issue-review-marker','bent-routed-handoff']) {
    const control = (await readFrameCases()).find(f=>f.id === id);
    assert.ok(ids.has(control.capability) && control.samples.some(s=>s.marker));
  }
});

const point = (x,y) => ({x,y});
const model = {direction:'LR',nodes:['A','B','C'].map(id=>({id,shape:'rect'})),
  edges:[{source:'A',target:'B',label:'',directed:true}]};
const box = (id,x,y) => ({id,x,y,width:60,height:40});
const scene = {width:340,height:200,nodes:[box('A',10,10),box('B',270,130),box('C',110,140)],
  edges:[{source:'A',target:'B',points:[]}]};

test('a smooth turn passes but a chord, a bevel, an elbow or an obstructed route fails', () => {
  const check = (points,s=scene) => {
    const graph = {...s,edges:[{...s.edges[0],points}]};
    return [...geometryFailures(graph,model),...routeFailures(graph,model,{turn:[['A','B']]})];
  };
  const bend = Array.from({length:41},(_,i) => {
    const t=i/40;
    return point(70+200*t,30+120*t*t*(3-2*t));
  });
  assert.deepEqual(check(bend),[]);
  assert.match(check([bend[0],bend.at(-1)]).join(),/tangent/);
  for (const inset of [0,2]) {
    const elbow = [point(168,30),...(inset?[point(170,32)]:[point(170,30)]),point(170,150)];
    assert.match(check([bend[0],...elbow,bend.at(-1)]).join(),/abrupt/);
  }
  const blocked = structuredClone(scene);
  blocked.nodes[2]=box('C',140,70);
  assert.match(check(bend,blocked).join(),/cuts through C/);
  assert.match(check([...bend,bend.at(-1)]).join(),/zero step/);
  const shallow = structuredClone(scene);
  shallow.width = 480;
  shallow.nodes[1] = box('B',400,50);
  for (const mid of [[],[point(235,50)]]) {
    assert.match(check([point(70,30),...mid,point(400,70)],shallow).join(),/lane change/);
  }
});

test('three distinct lanes meet a diamond and a circle, including the return arrow', () => {
  const graph = {direction:'LR',nodes:[{id:'D',shape:'diamond'},{id:'C',shape:'circle'}],
    edges:[{source:'D',target:'C'},{source:'D',target:'C'},{source:'C',target:'D'}]};
  const check = offsets => {
    const s = {width:300,height:120,nodes:[{id:'D',x:10,y:10,width:100,height:100},
      {id:'C',x:190,y:10,width:100,height:100}],edges:graph.edges.map((e,i)=>{
      const d = offsets[i], y = 60+d;
      const points = [point(110-Math.abs(d),y),point(240-Math.sqrt(2500-d*d),y)];
      return {...e,points:i===2?points.reverse():points};
    })};
    return [...geometryFailures(s,graph),...routeFailures(s,graph,{lanes:true})];
  };
  assert.deepEqual(check([-15,0,15]),[]);
  assert.match(check([-15,0,0]).join(),/ports too close/);
  assert.match(check([0,12,24]).join(),/both sides/);
});
