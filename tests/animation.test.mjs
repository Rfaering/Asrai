import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const frame = (source, timestampMs) => execute({ protocolVersion: 1, operation: 'renderFrame', source, timestampMs });

test('samples an inclusive activation boundary without changing the graph or remembering earlier requests', async () => {
  const graph = '  open("Open & ready") -->|next| review{In review}';
  const source = `\r\n\tanimated-flowchart\tTD  \r\n${graph}\r\n\r\n animation\t{\r\n\tat\t2000ms\tactivate\treview  \r\n }\r\n`;
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart TD\n${graph}` });

  const atBoundary = await frame(source, 2000);
  assert.deepEqual(await frame(source, 1999), baseline);
  assert.deepEqual(await frame(source, 2000), atBoundary);
  assert.deepEqual(await frame(source, 2500), atBoundary);
  assert.deepEqual(atBoundary.scene, baseline.scene);

  const review = /(<g data-node-id="review"><polygon data-node-shape="true" )fill="[^"]+" stroke="[^"]+"/;
  assert.notEqual(atBoundary.svg.match(review)?.[0], baseline.svg.match(review)?.[0]);
  assert.equal(atBoundary.svg.replace(review, '$1'), baseline.svg.replace(review, '$1'));
});

test('samples independent states using time first and later source lines for ties', async () => {
  const graph = 'Intake(Start) --> Review{Decide} --> Finish[Done]';
  const source = `animated-flowchart RL
${graph}
animation {
  at 9007199254740991ms activate Review
  at 0ms activate Intake
  at 100ms activate Review
  at 100ms complete Review
  at 100ms complete Intake
  at 200ms complete Finish
}`;
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart RL\n${graph}` });
  const completionMarks = /<text data-completion-node-id="([^"]+)" [^>]+>✓<\/text>(?=<\/g>)/g;
  const markedNodes = svg => Array.from(svg.matchAll(completionMarks), ([, id]) => id);

  const before = await frame(source, 99);
  assert.notEqual(before.svg, baseline.svg);
  assert.deepEqual(markedNodes(before.svg), []);

  const completed = await frame(source, 100);
  assert.deepEqual(completed.scene, baseline.scene);
  assert.deepEqual(markedNodes(completed.svg), ['Intake', 'Review']);
  assert.equal(completed.svg.replace(completionMarks, ''), baseline.svg);

  const allComplete = await frame(source, 200);
  assert.deepEqual(markedNodes(allComplete.svg), ['Intake', 'Review', 'Finish']);
  assert.deepEqual(await frame(source, Number.MAX_SAFE_INTEGER - 1), allComplete);

  const reopened = await frame(source, Number.MAX_SAFE_INTEGER);
  assert.deepEqual(markedNodes(reopened.svg), ['Intake', 'Finish']);
  assert.notEqual(reopened.svg.replace(completionMarks, ''), baseline.svg);
  assert.deepEqual(await frame(source, 100), completed);
});

test('returns source locations for invalid animation documents and rejects invalid sample timestamps', async () => {
  const graph = '\r\nanimated-flowchart LR\r\n  A --> B\r\n';
  const cases = [
    [`${graph}animation {\r\n  at 10ms complete b\r\n}`, 5, 20],
    [`${graph}animation {\r\n\tat 9007199254740992ms activate B\r\n}`, 5, 5],
    [`${graph}animation {\r\n  at 10 ms activate B\r\n}`, 5, 3],
    [`${graph}animation {\r\n}`, 5, 1],
    [`${graph}animation {\r\n  at 10ms activate B`, 5, 21],
    [`${graph}animation {\r\n  at 10ms activate B\r\n}\r\n  C`, 7, 3],
    ['\nanimated-flowchart LR\n  A -->\nanimation {\n  at 0ms activate A\n}', 3, 5],
  ];
  for (const [source, line, column] of cases) {
    const response = await frame(source, 0);
    assert.equal(response.status, 'ok', source);
    assert.equal(response.accepted, false, source);
    assert.equal(response.scene, undefined, source);
    assert.equal(response.svg, undefined, source);
    assert.equal(response.diagnostics.length, 1, source);
    const { message, ...diagnostic } = response.diagnostics[0];
    assert.ok(message, source);
    assert.deepEqual(diagnostic, { code: 'ASRAI_SYNTAX', severity: 'error', line, column }, source);
  }

  const source = `${graph}animation {\r\n  at 10ms activate B\r\n}`;
  for (const timestampMs of [undefined, null, '0', false, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(frame(source, timestampMs), { name: 'TypeError', message: /timestampMs/ });
  }
  await assert.rejects(frame(null, 0), TypeError);
});
