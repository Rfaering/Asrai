import test from 'node:test';
import assert from 'node:assert/strict';
import { websiteImpact } from '../website-impact.mjs';
import { planWebsite } from '../website-closeout.mjs';

const section = fields => '## Website impact\n\n' + fields + '\n';
const extend = section('Decision: Extend a guide\nGuide: Animation\nTry: Return the parcel to the shop.');
const add = section('Decision: Add an example\nStory: Return to sender\nSkill: Reverse a route\nGap: All current trips are one-way.');
const covered = section('Decision: Already covered\nExample: https://example.org/animation#parcel\nReason: The parcel already demonstrates the return lane.');
const internal = section('Decision: Internal only\nReason: Report formatting leaves authoring and rendering unchanged.');
const feature = { issue: 86, kind: 'implementation' };
const plan = { ...feature, body: extend, issues: [] };
const follow = 'Follow-up: #101\n';

test('one visible decision with decision-specific fields survives issue to PR handoff', () => {
  for (const body of [extend, add]) {
    assert.ok(websiteImpact(body, { ...feature, planning: true }));
    assert.throws(() => websiteImpact(body, feature), /Follow-up/);
    const pr = (body + follow + '\n## Evidence\n\nPreview').replaceAll('\n', '\r\n');
    assert.equal(websiteImpact(pr, feature)['Follow-up'], '#101');
  }
  for (const body of [covered, internal]) {
    assert.ok(websiteImpact(body, feature));
    assert.equal(planWebsite({ ...feature, body }).action, 'none');
  }
});

test('reject hidden, missing, duplicate, contradictory and placeholder fields and invalid references', () => {
  for (const body of ['', '<!--' + internal + '-->', '~~~\n' + internal + '~~~', '```md\n' + internal + '```',
    internal + internal, internal + follow, covered + 'Try: Other', internal + 'Decision: Already covered',
    section('Decision: Internal only'), section('Decision: Internal only\nReason: TBD'),
    covered.replace('https:', 'javascript:'), add.replace('Skill:', 'Other:') + follow,
    add.replace(/Gap: .*/, '') + follow, extend.replace(/Try: .*/, '') + follow,
    extend + 'Follow-up: #86', add + 'Follow-up: #0', extend + 'Follow-up: later', section('Origin: #1')]) {
    assert.throws(() => websiteImpact(body, feature), Error, body);
  }
  assert.deepEqual(websiteImpact('<!--' + extend + '-->\n' + internal, feature), websiteImpact(internal, feature));
});

test('a website delivery points back without asking for another example', () => {
  const delivery = { issue: 101, kind: 'website', body: section('Origin: #86') };
  assert.deepEqual(planWebsite(delivery), { action: 'update origin', issue: 86 });
  assert.throws(() => planWebsite({ ...delivery, body: section('Origin: #101') }));
  assert.throws(() => planWebsite({ ...delivery, body: delivery.body + follow }));
  assert.throws(() => planWebsite({ ...delivery, body: add + 'Origin: #86' }));
});

test('search before creating, reuse a marked issue across retries and preserve closed delivery history', () => {
  assert.throws(() => planWebsite({ ...plan, issues: undefined }), /Search/);
  const first = planWebsite(plan);
  assert.equal(first.action, 'create');
  assert.equal(first.status, 'blocked');
  assert.match(first.blockers.join(' '), /pin update/);
  assert.equal(planWebsite({ ...plan, body: add }).record.Skill, 'Reverse a route');
  const issue = { number: 101, body: first.marker, state: 'open' };
  const again = planWebsite({ ...plan, issues: [issue] });
  assert.equal(again.action, 'reuse');
  assert.equal(again.issue, 101);
  const linked = { ...plan, body: extend + follow };
  assert.equal(planWebsite({ ...linked, issues: [{ ...issue, body: '' }] }).action, 'reuse');
  assert.equal(planWebsite({ ...linked, issues: [{ ...issue, state: 'closed' }] }).action, 'reuse');
  assert.throws(() => planWebsite(linked), /missing/);
  const other = { ...issue, number: 102 };
  assert.throws(() => planWebsite({ ...linked, issues: [other] }), /conflicting/);
  assert.throws(() => planWebsite({ ...plan, issues: [issue, other] }), /conflicting/);
});

test('recover a delivery by visible origin alone and stop conflicting or recursive links', () => {
  const marker = planWebsite(plan).marker;
  const other = marker.replace('#86', '#87');
  const origin = section('Origin: #86');
  const candidate = body => [{ number: 101, body }];
  const linked = { ...plan, body: extend + follow };
  assert.equal(planWebsite({ ...plan, issues: candidate(origin) }).issue, 101);
  assert.equal(planWebsite({ ...plan, issues: candidate(marker + '\n' + origin) }).action, 'reuse');
  for (const body of [other, other + '\n' + origin, other + '\n' + section('Origin: #87'),
    section('Origin: #87'), marker + '\n' + other, marker + '\n' + extend]) {
    assert.throws(() => planWebsite({ ...linked, issues: candidate(body) }), /conflicting/);
  }
  const delivery = { issue: 101, kind: 'website', issues: [] };
  for (const body of [marker + '\n' + extend, marker + '\n' + add, other + '\n' + origin]) {
    assert.throws(() => planWebsite({ ...delivery, body }), /conflicting/);
  }
  assert.deepEqual(planWebsite({ ...delivery, body: marker + '\n' + origin }), { action: 'update origin', issue: 86 });
});

const engine = '1'.repeat(40);
const sourceTree = '2'.repeat(40);
const revision = '3'.repeat(40);
const report = 'https://example.org/acceptance';
const site = { pin: { commit: engine, report }, sourceTree, review: { report, sourceTree, passed: true },
  supportsExample: true, guideReady: true };
const build = { revision, engine, passed: true, evidence: 'https://example.org/build' };
const deployment = { revision, engine, status: 'success', authorized: true };
const live = { revision, engine, passed: true, url: 'https://example.org/animation#parcel' };
const status = changes => planWebsite({ ...plan, site: { ...site, ...changes } }).status;

test('require a reviewed compatible pin and available guide before preview', () => {
  for (const changes of [{ pin: null }, { guideReady: false }, { supportsExample: false },
    { review: undefined }, { sourceTree: revision }, { review: { ...site.review, passed: false } },
    { review: { ...site.review, report: 'https://example.org/other' } }]) {
    assert.equal(status({ build, ...changes }), 'blocked');
  }
  assert.equal(status({}), 'ready');
  assert.equal(status({ build: { ...build, engine: revision } }), 'ready');
  assert.equal(status({ build: { ...build, passed: false } }), 'ready');
  assert.equal(status({ build }), 'preview verified');
});

test('neither a merge nor a failed, stale or unchecked deployment proves the guide is live', () => {
  const released = { build, merged: true, deployment, live };
  for (const changes of [{ deployment: undefined }, { deployment: { ...deployment, status: 'failure' } },
    { deployment: { ...deployment, authorized: false } }, { deployment: { ...deployment, authorized: undefined } },
    { deployment: { ...deployment, revision: sourceTree } }, { live: undefined }, { live: { ...live, passed: false } },
    { live: { ...live, engine: revision } }, { live: { ...live, revision: engine } }, { live: { ...live, url: '' } }]) {
    assert.equal(status({ ...released, ...changes }), 'pending deployment');
  }
  assert.equal(status({ ...released, merged: false }), 'preview verified');
  assert.equal(status(released), 'live');
});
