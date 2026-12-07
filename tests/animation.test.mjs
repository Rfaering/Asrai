import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const frame = (source, timestampMs) => execute({ protocolVersion: 1, operation: 'renderFrame', source, timestampMs });

test('composes active paint, completion marks and a moving marker in an authored storyboard', async () => {
  const graph = 'Intake[Received] --> Review[In review] --> Publish[Published]';
  const source = `animated-flowchart LR
${graph}
animation {
  at 0ms activate Intake
  at 200ms complete Intake
  move Review -> Publish from 100ms to 300ms
  at 150ms activate Review
  at 300ms complete Review
  at 300ms complete Publish
}`;
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart LR\n${graph}` });
  const middle = await frame(source, 200);
  const reviewShape = /<g data-node-id="Review"><rect [^>]+>/;
  assert.notEqual(middle.svg.match(reviewShape)?.[0], baseline.svg.match(reviewShape)?.[0]);
  assert.match(middle.svg, /data-completion-node-id="Intake"/);
  assert.doesNotMatch(middle.svg, /data-completion-node-id="(?:Review|Publish)"/);
  assert.match(middle.svg, /data-animation-marker="true" data-edge-source="Review" data-edge-target="Publish"/);
  assert.deepEqual(middle.scene, baseline.scene);

  const final = await frame(source, 300);
  assert.equal(final.svg.match(reviewShape)?.[0], baseline.svg.match(reviewShape)?.[0]);
  const completed = [...final.svg.matchAll(/data-completion-node-id="([^"]+)"/g)].map(([, id]) => id);
  assert.deepEqual(completed, ['Intake', 'Review', 'Publish']);
  assert.doesNotMatch(final.svg, /data-animation-marker/);
  assert.deepEqual(final.scene, baseline.scene);
  assert.deepEqual(await frame(source, 200), middle);
});

test('diagnoses unresolved storyboard references at the authored token without rendering a partial frame', async () => {
  const graph = 'Intake --> Review; Intake --> Review; Review --> Publish';
  const cases = [
    ['  at 400ms activate Missing', 21, /Unknown node 'Missing'/],
    ['\tat 400ms complete Missing', 20, /Unknown node 'Missing'/],
    ['  move Publish -> Intake from 100ms to 400ms', 8, /No directed edge matches Publish -> Intake/],
    ['  move Intake -> Review from 100ms to 400ms', 8, /Multiple directed edges match Intake -> Review/],
  ];
  for (const [statement, column, expectedMessage] of cases) {
    const source = `animated-flowchart LR\r\n${graph}\r\nanimation {\r\n  at 0ms activate Intake\r\n${statement}\r\n}`;
    const response = await frame(source, 0);
    assert.equal(response.status, 'ok', source);
    assert.equal(response.accepted, false, source);
    assert.equal('scene' in response, false, source);
    assert.equal('svg' in response, false, source);
    assert.equal(response.diagnostics.length, 1, source);
    const { message, ...location } = response.diagnostics[0];
    assert.match(message, expectedMessage);
    assert.deepEqual(location, { code: 'ASRAI_SYNTAX', severity: 'error', line: 5, column });
  }
});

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

test('samples the directed route in a half-open marker interval without changing the static rendering', async () => {
  const graph = '  Intake --- Review\r\n  Intake --> Review';
  const start = Number.MAX_SAFE_INTEGER - 100;
  const end = Number.MAX_SAFE_INTEGER;
  const source = `animated-flowchart BT\r\n${graph}\r\n\r\n animation\t{\r\n\tmove\tIntake -> Review\tfrom ${start}ms to ${end}ms \r\n }\r\n`;
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart BT\r\n${graph}` });
  const midpoint = await frame(source, start + 50);
  assert.deepEqual(await frame(source, start - 1), baseline);
  assert.deepEqual(await frame(source, end), baseline);

  const markerPattern = /<circle data-animation-marker="true" [^>]+\/>/;
  const [from, to] = baseline.scene.edges[1].points;
  assert.notEqual(from.x, baseline.scene.edges[0].points[0].x);
  assert.ok(from.y > to.y);

  const samples = [
    [start, from.y],
    [start + 50, (from.y + to.y) / 2],
    [end - 1, to.y + (from.y - to.y) / 100],
  ];
  for (const [timestampMs, expectedY] of samples) {
    const sampled = await frame(source, timestampMs);
    assert.deepEqual(sampled.scene, baseline.scene);
    const marker = sampled.svg.match(markerPattern)?.[0];
    assert.ok(marker, `marker at ${timestampMs} ms`);
    assert.match(marker, /data-edge-source="Intake" data-edge-target="Review"/);
    assert.match(marker, /r="[1-9][0-9]*" fill="#[0-9a-f]{6}"/);
    const x = Number(marker.match(/\bcx="([^"]+)"/)?.[1]);
    const y = Number(marker.match(/\bcy="([^"]+)"/)?.[1]);
    assert.equal(x, from.x);
    assert.ok(Math.abs(y - expectedY) < 1e-8, `${y} at ${timestampMs} ms`);
    assert.equal(sampled.svg.replace(`${marker}\n`, ''), baseline.svg);
  }
  assert.deepEqual(await frame(source, start + 50), midpoint);
});

test('rejects invalid marker movements even when the marker would be outside the sampled interval', async () => {
  const move = '  move Intake -> Review from 10ms to 20ms';
  const cases = [
    ['Intake --- Review', move, 'ASRAI_SYNTAX', 4, 8],
    ['Review --> Intake', move, 'ASRAI_SYNTAX', 4, 8],
    ['intake --> Review', move, 'ASRAI_SYNTAX', 4, 8],
    ['Intake --> Review; Intake --> Review', move, 'ASRAI_SYNTAX', 4, 8],
    ['Intake --> Review', move.replace('10ms', '-10ms'), 'ASRAI_SYNTAX', 4, 3],
    ['Intake --> Review', move.replace('10ms', '9007199254740992ms'), 'ASRAI_SYNTAX', 4, 30],
    ['Intake --> Review', move.replace('20ms', '9007199254740992ms'), 'ASRAI_SYNTAX', 4, 38],
    ['Intake --> Review', move.replace('20ms', '10ms'), 'ASRAI_SYNTAX', 4, 38],
    ['Intake --> Review', move.replace('20ms', '5ms'), 'ASRAI_SYNTAX', 4, 38],
    ['Intake --> Review', `${move}\n${move}`, 'ASRAI_UNSUPPORTED', 5, 3],
    ['Intake --> Middle --> Review; Intake --> Review', move, 'ASRAI_UNSUPPORTED', 4, 8],
  ];
  for (const [graph, statement, code, line, column] of cases) {
    const source = `animated-flowchart LR\n${graph}\nanimation {\n${statement}\n}`;
    const response = await frame(source, 0);
    assert.equal(response.status, 'ok', source);
    assert.equal(response.accepted, false, source);
    assert.equal(response.scene, undefined, source);
    assert.equal(response.svg, undefined, source);
    assert.equal(response.diagnostics.length, 1, source);
    const { message, ...diagnostic } = response.diagnostics[0];
    assert.ok(message, source);
    assert.deepEqual(diagnostic, { code, severity: 'error', line, column }, source);
  }
});
