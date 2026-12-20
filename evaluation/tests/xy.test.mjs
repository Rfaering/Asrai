import test from 'node:test';
import assert from 'node:assert/strict';
import { compareResponse } from '../lib/compare.mjs';
import { xyGeometryFailures } from '../lib/xy.mjs';
import { json } from '../lib/io.mjs';

test('XY order, heights and shared baseline are semantic', async () => {
  const [fixture, reordered, edit, missing] = await json('fixtures/xy/cases.json');
  const model = fixture.oracle.model;
  const parse = fixture.checks.find(c => c.operation === 'parse');
  const response = {status:'ok', model};
  assert.deepEqual(compareResponse(response, parse), []);
  for (const other of [reordered, edit]) {
    assert.ok(compareResponse({...response, model:other.oracle.model}, parse).length);
  }
  assert.ok(compareResponse({status:'ok', accepted:true, diagramType:'flowchart', diagnostics:[]}, fixture.checks[0]).length);
  assert.ok(compareResponse({status:'ok', accepted:false, diagnostics:[]}, missing.checks[0]).length);
  const scene = {width:200, height:140, tenY:10, zeroY:110, bars:[
    {label:'Mon', x:30, y:80, width:20, height:30},
    {label:'Tue', x:70, y:40, width:20, height:70},
    {label:'Wed', x:110, y:60, width:20, height:50},
  ]};
  assert.deepEqual(xyGeometryFailures(scene, model), []);
  for (const change of [{y:48,height:62}, {height:78}, {x:42}, {width:200}, {y:NaN}, {label:'Mon'}]) {
    const wrong = structuredClone(scene);
    Object.assign(wrong.bars[1], change);
    assert.ok(xyGeometryFailures(wrong, model).length);
  }
});
