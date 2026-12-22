import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { plannedEvidence } from '../explorer-evidence.mjs';
import { checkLinks, replaceLinks } from '../evidence-links.mjs';

const reviewed = '4e7a002a57123a0fbb9fa2c4b9a47aa1c9042c61';
const head = 'b4df09a5fbe5c1cda3c79544d328af7ac29a997f';
const dotted = await plannedEvidence('FC025', []);
const embeds = sha => dotted.map(({ path }) =>
  '![Explorer](https://raw.githubusercontent.com/Rfaering/Asrai/' + sha + '/' + path + ')').join('\r\n\r\n');
const other = 'Prior head ' + reviewed + '\r\n![Other](https://example.org/' + reviewed + ')\r\n';

test('#149 reports all thirteen stale URLs and refreshes only the reviewed embeds', () => {
  assert.equal(dotted.length, 13);
  const stale = other + embeds(reviewed);
  assert.throws(() => checkLinks(stale, head, dotted), error => {
    assert.ok(error.message.includes(head));
    assert.equal(error.message.split(reviewed).length - 1, 13);
    for (const { path } of dotted) assert.ok(error.message.includes(path));
    return true;
  });
  const corrected = replaceLinks(stale, reviewed, head, dotted);
  assert.equal(corrected, other + embeds(head));
  assert.equal(checkLinks(corrected, head, dotted).length, 13);
});

test('missing, mixed, duplicate, hidden or unreviewed URLs cannot be refreshed', () => {
  const links = embeds(reviewed);
  for (const body of [links.replace(reviewed, head), links.replace(reviewed, 'main'),
    links.replace('Asrai', 'Other'), links.replace('![', '['), links + '\n' + links,
    '<!--' + links + '-->', '~~~\n' + links + '\n~~~']) {
    assert.throws(() => replaceLinks(body, reviewed, head, dotted), /PR head/);
  }
  assert.throws(() => checkLinks(embeds(head) + '\n' + links, head, dotted), /duplicate/);
});

test('trusted plans include generated cases, frame diagnostics and XY phases', async () => {
  for (const [id, name] of [['FC007', 'generated-permutation-0-parse'], ['FC024', 'frame-unknown-route-accent-0ms-renderFrame'],
    ['XY001', 'xy-week-render']]) {
    assert.ok((await plannedEvidence(id, [])).some(({ path }) => path.endsWith('/' + name + '.png')));
  }
});

test('only explicit failed evidence blocks Foundation and oracle, acceptance needs successful review', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/factory.yml', import.meta.url), 'utf8');
  assert.match(workflow, /evidence: .*steps.context.outputs.evidence/);
  for (const job of ['foundation', 'oracle']) {
    const condition = workflow.split('  ' + job + ':\n')[1].split('    name:')[0];
    assert.match(condition, /needs: review-context/);
    assert.ok(condition.includes("!cancelled() && !(needs.review-context.result == 'failure' && needs.review-context.outputs.evidence == 'blocked')"));
  }
  assert.match(workflow, /independent-acceptance:\n    name: Independent acceptance\n    needs: review-context\n    if: github.event_name == 'pull_request'/);
});
