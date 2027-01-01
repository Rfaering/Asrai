import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from '../../evaluation/lib/io.mjs';
import { validateBacklog } from '../validate.mjs';
import { generatedChecks } from '../../evaluation/lib/properties.mjs';
import { selectedIds } from '../../evaluation/run.mjs';
import { acceptedPath, authoredCases, readFrameCases } from '../../evaluation/lib/contract.mjs';
import { capabilityStage, nextCapability } from '../backlog.mjs';
import { explorerEvidence } from '../explorer-evidence.mjs';
import { reviewMetadata } from '../review.mjs';
import { capabilityIssue } from '../github.mjs';
test('backlog validates; cycles, unknown fixtures, empty criteria and unearned acceptance fail',async()=>{
  const original=await json('specs/capabilities.json'),fixtures=await authoredCases();
  const accepted = await json(acceptedPath);
  const frames = await readFrameCases();
  assert.deepEqual(validateBacklog(original,fixtures,accepted,frames),[]);
  assert.deepEqual(validateBacklog(original,[...fixtures,{ id:'exploratory', source:'flowchart TB\nA', oracle:{accepted:true}, checks:[] }],accepted,frames),[]);
  const frameInStaticFixture = structuredClone(fixtures);
  frameInStaticFixture[0].checks[0].operation = 'renderFrame';
  assert.ok(validateBacklog(original, frameInStaticFixture, accepted, frames).includes(`invalid fixture check ${fixtures[0].id}`));
  const changes = [
    b => b.capabilities[0].dependencies.push('FC013'),
    b => delete b.capabilities[0].dependencies,
    b => b.capabilities[0].referenceBehaviour.fixtures.push('missing'),
    b => b.capabilities[0].acceptanceCriteria = [],
    b => b.capabilities[0].status = 'accepted',
    b => b.capabilities[0].status = 'pending',
    b => b.capabilities[0].evidence = [],
    b => b.capabilities[0].queue = 'deferred',
    b => b.capabilities.find(c => c.id === 'FC050').queue = 'ready',
    b => b.capabilities[0].queueAfter = 'missing',
    b => b.capabilities[0].queueAfter = 'FC052',
    b => b.capabilities.find(c => c.id === 'FC052').queueAfter = 'FC045',
    b => b.capabilities.find(c => c.id === 'FC053').acceptanceCriteria = [],
  ];
  for (const change of changes) {
    const backlog = structuredClone(original);
    change(backlog);
    assert.ok(validateBacklog(backlog, fixtures, accepted, frames).length);
  }
  const testAccepted = ['FC001', 'FC002', 'FC003', 'FC004', 'FC005'];
  assert.ok(validateBacklog(original, fixtures, [...testAccepted, 'FC015'], frames).length);
  assert.ok(validateBacklog(original, fixtures, [...testAccepted, testAccepted[0]], frames).length);
  assert.ok(validateBacklog(original, fixtures, [...testAccepted, 'FC007'], frames).length);
  // Exercise both sides of the queue rule even after the feature PRs append their IDs.
  const beforeConnectors = accepted.filter(id => !['FC053', 'FC045', 'FC054', 'FC055', 'FC056', 'FC057', 'FC058', 'FC042', 'FC044', 'FC059'].includes(id));
  assert.ok(validateBacklog(original, fixtures, [...beforeConnectors, 'FC045'], frames).includes('FC045 accepted before its dependencies'));
  assert.deepEqual(validateBacklog(original, fixtures, [...beforeConnectors, 'FC053', 'FC045'], frames), []);
  assert.ok(validateBacklog(original, fixtures, [...accepted, 'FC049', 'FC050'], frames).includes('FC050 invalid queue state'));
  const forged = structuredClone(original);
  const placeholder = forged.capabilities.find(c => c.id === 'FC053');
  placeholder.specification = 'specified';
  placeholder.acceptanceCriteria = ['generated:alpha-renaming'];
  assert.equal(generatedChecks(new Set([placeholder.id])).length, 0);
  assert.ok(validateBacklog(forged, fixtures, accepted, frames).includes('FC053 unknown criterion generated:alpha-renaming'));
  const backlog={ capabilities:original.capabilities, accepted:new Set(testAccepted) };
  assert.equal(nextCapability(backlog).id, 'FC006');
  for (const [id, stage] of [['FC005','accepted'],['FC006','ready'],['FC007','blocked']]) {
    assert.equal(capabilityStage(backlog.capabilities.find((c)=>c.id===id),backlog.accepted),stage);
  }
  assert.equal(capabilityStage({ id: 'FC999', specification: 'deferred', dependencies: [] }, backlog.accepted), 'deferred');
});
test('specified animation issues retain FC titles and become ready in accepted dependency order', async () => {
  const document = await json('specs/capabilities.json');
  const fixtures = await authoredCases();
  const frames = await readFrameCases();
  const animation = document.capabilities.filter(({ milestone }) => milestone === 'flowchart-animation-v1');
  // Model the acceptance state immediately before the first animation capability.
  const accepted = new Set(document.capabilities
    .filter(({ priority }) => priority < animation[0].priority)
    .map(({ id }) => id));
  const { issues } = await json('factory/github-issues.json');
  assert.deepEqual(animation.map(({ id }) => [id, issues[id]]), [['FC016', 38], ['FC017', 39], ['FC018', 43]]);
  assert.deepEqual(animation.map(({ dependencies }) => dependencies), [['FC012'], ['FC016'], ['FC017']]);
  for (const capability of animation) {
    assert.equal(capability.specification, 'specified');
    assert.deepEqual(capability.acceptanceCriteria, capability.referenceBehaviour.fixtures.map((id) => `${id}:renderFrame`));
  }
  assert.deepEqual(animation.map((capability) => capabilityStage(capability, accepted)), ['ready', 'blocked', 'blocked']);
  assert.deepEqual(validateBacklog(document, fixtures, [...accepted], frames), []);
  const missingCriterion = structuredClone(document);
  missingCriterion.capabilities.find(({ id }) => id === 'FC017').acceptanceCriteria.pop();
  assert.ok(validateBacklog(missingCriterion, fixtures, [...accepted], frames)
    .includes('FC017 has no executable acceptance'));
  for (const capability of animation) {
    const upcoming = nextCapability({ capabilities: document.capabilities, accepted });
    assert.equal(upcoming?.id, capability.id);
    const draft = capabilityIssue(capability, fixtures, issues, accepted, frames);
    assert.match(draft.title, new RegExp(`^\\[${capability.id}\\] `));
    assert.deepEqual(draft.labels, ['kind:capability', 'priority:normal']);
    assert.ok(draft.body.includes(capability.acceptanceCriteria[0]));
    assert.match(draft.body, /Asrai animation v1/);
    assert.doesNotMatch(draft.body, /Mermaid/);
    accepted.add(capability.id);
  }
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
test('timed transitions gate sequential handoffs and their composed storyboard', async () => {
  const { capabilities } = await json('specs/capabilities.json');
  const accepted = new Set((await json(acceptedPath)).filter(id => id !== 'FC019' && id !== 'FC020'));
  const { issues } = await json('factory/github-issues.json');
  const transitions = capabilities.find(capability => capability.id === 'FC019');
  const handoffs = capabilities.find(capability => capability.id === 'FC020');
  assert.deepEqual([issues[transitions.id], issues[handoffs.id]], [70, 71]);
  assert.deepEqual(transitions.dependencies, ['FC018']);
  assert.deepEqual(handoffs.dependencies, ['FC019']);
  assert.equal(nextCapability({ capabilities, accepted }).id, 'FC019');
  assert.equal(capabilityStage(handoffs, accepted), 'blocked');
  accepted.add('FC019');
  assert.equal(nextCapability({ capabilities, accepted }).id, 'FC020');
  assert.ok(handoffs.acceptanceCriteria.includes('composed-eased-storyboard:renderFrame'));
});
test('review loop joins independent node and routed handoff capabilities', async () => {
  const { capabilities } = await json('specs/capabilities.json');
  const { issues } = await json('factory/github-issues.json');
  const ids = ['FC021', 'FC022', 'FC023', 'FC024'];
  const accepted = new Set((await json(acceptedPath)).filter(id => !ids.includes(id)));
  const work = ids.map(id => capabilities.find(item => item.id === id));
  assert.deepEqual(ids.map(id => issues[id]), [86, 87, 88, 89]);
  assert.deepEqual(work.map(item => item.dependencies), [['FC020'], ['FC021'], ['FC019'], ['FC022', 'FC023']]);
  assert.deepEqual(work.map(item => capabilityStage(item, accepted)), ['ready', 'blocked', 'ready', 'blocked']);
  for (const id of ids) {
    assert.equal(nextCapability({ capabilities, accepted }).id, id);
    accepted.add(id);
  }
  assert.ok(work.at(-1).acceptanceCriteria.includes('authored-review-loop:renderFrame'));
});
test('generated properties are deterministic, seed-sensitive and have independent expected models',()=>{
  const ids=new Set(['FC007','FC012']);
  assert.equal(generatedChecks(ids).length,36);
  assert.deepEqual(generatedChecks(ids),generatedChecks(ids));
  assert.notDeepEqual(generatedChecks(ids,1),generatedChecks(ids,2));
  assert.equal(generatedChecks(ids)[0].oracle.model.nodes.length,3);
});

test('XY has an independent milestone, issue, review and explorer evidence', async () => {
  const {capabilities} = await json('specs/capabilities.json');
  const xy = capabilities.find(c => c.id === 'XY001');
  const {issues} = await json('factory/github-issues.json');
  assert.equal(issues.XY001, 141);
  assert.deepEqual(xy.dependencies, []);
  assert.equal(capabilityStage(xy, new Set()), 'deferred');
  assert.equal(reviewMetadata('Capability: XY001').capability, 'XY001');
  const draft = capabilityIssue(xy, await authoredCases());
  assert.match(draft.body, /xychart/);
  assert.doesNotMatch(draft.body, /flowchart/);
  const proof = explorerEvidence({requestedCapability:xy.id, summary:{failed:0},
    results:[{capability:xy.id,caseId:'xy-week',operation:'render',outcome:'pass'}]});
  assert.equal(proof[0].path, 'docs/reviews/XY001/xy-week-render.png');
});
