import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from '../../evaluation/lib/io.mjs';
import { validateBacklog } from '../validate.mjs';
import { generatedChecks } from '../../evaluation/lib/properties.mjs';
import { selectedIds } from '../../evaluation/run.mjs';
import { acceptedPath } from '../../evaluation/lib/contract.mjs';
import { capabilityStage, nextCapability } from '../backlog.mjs';
test('backlog validates; cycles, unknown fixtures, empty criteria and unearned acceptance fail',async()=>{
  const original=await json('specs/capabilities.json'),fixtures=await json('fixtures/flowchart/cases.json');
  const accepted = await json(acceptedPath);
  assert.deepEqual(validateBacklog(original,fixtures,accepted),[]);
  assert.deepEqual(validateBacklog(original,[...fixtures,{ id:'exploratory', source:'flowchart TB\nA', oracle:{accepted:true}, checks:[] }],accepted),[]);
  const frameInStaticFixture = structuredClone(fixtures);
  frameInStaticFixture[0].checks[0].operation = 'renderFrame';
  assert.ok(validateBacklog(original, frameInStaticFixture, accepted).includes(`invalid fixture check ${fixtures[0].id}`));
  const changes = [
    b => b.capabilities[0].dependencies.push('FC013'),
    b => b.capabilities[0].referenceBehaviour.fixtures.push('missing'),
    b => b.capabilities[0].acceptanceCriteria = [],
    b => b.capabilities[0].status = 'accepted',
    b => b.capabilities[0].status = 'pending',
    b => b.capabilities[0].evidence = [],
  ];
  for (const change of changes) {
    const backlog = structuredClone(original);
    change(backlog);
    assert.ok(validateBacklog(backlog, fixtures, accepted).length);
  }
  const testAccepted = ['FC001', 'FC002', 'FC003', 'FC004', 'FC005'];
  assert.ok(validateBacklog(original, fixtures, [...testAccepted, 'FC015']).length);
  assert.ok(validateBacklog(original, fixtures, [...testAccepted, testAccepted[0]]).length);
  assert.ok(validateBacklog(original, fixtures, [...testAccepted, 'FC007']).length);
  const backlog={ capabilities:original.capabilities, accepted:new Set(testAccepted) };
  assert.equal(nextCapability(backlog).id, 'FC006');
  for (const [id, stage] of [['FC005','accepted'],['FC006','ready'],['FC007','blocked']]) {
    assert.equal(capabilityStage(backlog.capabilities.find((c)=>c.id===id),backlog.accepted),stage);
  }
  assert.equal(capabilityStage({ id: 'FC999', specification: 'deferred', dependencies: [] }, backlog.accepted), 'deferred');
});
test('capability selection includes dependencies and all accepted regressions',()=>{
  const caps=[
    {id:'FC001',specification:'specified',dependencies:[]},
    {id:'FC002',specification:'specified',dependencies:['FC001']},
    {id:'FC003',specification:'specified',dependencies:['FC001']},
    {id:'FC004',specification:'specified',dependencies:['FC002']},
    {id:'FC005',specification:'specified',dependencies:['FC004']},
    {id:'FC014',specification:'deferred',dependencies:['FC005']},
  ];
  const backlog={capabilities:caps,accepted:new Set(['FC001','FC003'])};
  assert.deepEqual(selectedIds(backlog,'FC001'),new Set(['FC001','FC003']));
  assert.deepEqual(selectedIds(backlog,'FC005'),new Set(['FC001','FC002','FC003','FC004','FC005']));
  assert.throws(()=>selectedIds(backlog,'missing'));
  assert.throws(()=>selectedIds(backlog,'FC014'));
});
test('generated properties are deterministic, seed-sensitive and have independent expected models',()=>{
  const ids=new Set(['FC007','FC012']);
  assert.equal(generatedChecks(ids).length,36);
  assert.deepEqual(generatedChecks(ids),generatedChecks(ids));
  assert.notDeepEqual(generatedChecks(ids,1),generatedChecks(ids,2));
  assert.equal(generatedChecks(ids)[0].oracle.model.nodes.length,3);
});
