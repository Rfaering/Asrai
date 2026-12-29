import test from 'node:test';
import assert from 'node:assert/strict';
import { geometryFailures } from '../lib/geometry.mjs';
const model={nodes:[{id:'A'},{id:'B'}],edges:[{source:'A',target:'B'}]};
const scene={width:100,height:40,nodes:[{id:'A',x:0,y:0,width:20,height:20},{id:'B',x:50,y:0,width:20,height:20}],edges:[{source:'A',target:'B',points:[{x:20,y:10},{x:50,y:10}]}]};
test('valid scene passes independent geometric checks',()=>assert.deepEqual(geometryFailures(scene,model),[]));

test('ports touch the outer silhouette on either end, including recesses and curved sides', () => {
  // Explicit local points on a 100 × 60 outline (60 × 60 for the circle).
  for (const [shape, valid, invalid] of [
    ['diamond', [25,15], [0,15]],
    ['hexagon', [8,15], [0,15]],
    ['rounded', [4,2], [0,0]],
    ['circle', [6,12], [0,12]],
    ['stadium', [6,12], [0,12]],
    ['cylinder', [20,1.5], [20,13.5]],
    ['cylinder', [10,57], [10,60]],
    ['doc', [25,48], [25,60]],
    ['doc', [75,60], [75,54]],
    ['subroutine', [0,30], [8,30]],
    ['rect', [0,0], [5,5]],
  ]) {
    const graph = { nodes: [{ id:'A', shape }, { id:'B', shape }], edges: model.edges };
    const drawing = {
      width: 300, height: 100,
      nodes: graph.nodes.map(({id}, i) => ({ id, x:10+150*i, y:10, width:shape === 'circle' ? 60 : 100, height:60 })),
      edges: [{ source:'A', target:'B', points:[] }],
    };
    const check = (a,b) => {
      drawing.edges[0].points = [a,b].map(([x,y], i) => ({x:x+10+150*i,y:y+10}));
      return geometryFailures(drawing, graph);
    };
    assert.deepEqual(check(valid,valid), [], shape);
    assert.match(check(invalid,valid).join(), /detached.*A/, shape);
    assert.match(check(valid,invalid).join(), /detached.*B/, shape);
  }
});
test('rejects overlap, NaN, off-canvas, missing nodes/edges, detached paths',()=>{
  const changes=[s=>s.nodes[1].x=10,s=>s.nodes[0].width=NaN,s=>s.nodes[1].x=99,s=>s.nodes.pop(),s=>s.edges=[],s=>s.edges[0]=null,s=>s.edges[0].points[0]={x:35,y:30},s=>s.nodes.push({...s.nodes[0]}),s=>s.edges[0].points.splice(1,0,{x:500,y:10})];
  for(const change of changes){const s=structuredClone(scene);change(s);assert.ok(geometryFailures(s,model).length);}
});

test('subgraph rectangles enclose their members and stay clear of unrelated groups and nodes', () => {
  const expected = { ...model, subgraphs: [
    { id: 'Outer', parentId: null, nodeIds: [] },
    { id: 'Inner', parentId: 'Outer', nodeIds: ['A'] },
    { id: 'Other', parentId: null, nodeIds: ['B'] },
  ] };
  const grouped = { ...scene, subgraphs: [
    { id: 'Outer', x: 0, y: 0, width: 35, height: 35 },
    { id: 'Inner', x: 0, y: 0, width: 24, height: 24 },
    { id: 'Other', x: 45, y: 0, width: 35, height: 35 },
  ] };
  assert.deepEqual(geometryFailures(grouped, expected), []);
  for (const change of [
    (s) => s.subgraphs.pop(),
    (s) => s.subgraphs.push(s.subgraphs[0]),
    (s) => s.subgraphs[1].height = 10,
    (s) => s.subgraphs[0].width = 22,
    (s) => s.subgraphs[2].x = 30,
    (s) => s.subgraphs[2].width = Infinity,
    (s) => s.subgraphs[0].width = 101,
  ]) {
    const invalid = structuredClone(grouped);
    change(invalid);
    assert.ok(geometryFailures(invalid, expected).length);
  }
  const ungrouped = { ...model, subgraphs: expected.subgraphs.slice(0, 2) };
  const enclosingUnrelatedNode = { ...grouped, subgraphs: [{ ...grouped.subgraphs[0], width: 72 }, grouped.subgraphs[1]] };
  assert.deepEqual(geometryFailures(enclosingUnrelatedNode, ungrouped), ['unrelated subgraph or node overlap']);
});
