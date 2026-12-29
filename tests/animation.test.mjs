import assert from 'node:assert/strict';
import test from 'node:test';
import { validateMovementRoutes } from '../src/animation.mjs';
import { execute } from '../src/index.mjs';

const frame = (source, timestampMs) => execute({ protocolVersion: 1, operation: 'renderFrame', source, timestampMs });

test('instant and timed completion marks sit inside the cylinder lids', async () => {
  const { svg } = await frame(`animated-flowchart LR
A[(Orders)] --> B[(Returns)]
animation {
  at 0ms complete A
  at 0ms complete B over 200ms
}`, 100);
  const [a, b] = [...svg.matchAll(/<ellipse cx="([^"]+)" cy="([^"]+)"/g)].map(([, x, y]) => ({ x: +x, y: +y }));
  assert.ok(svg.includes(`<text data-completion-node-id="A" x="${a.x}" y="${a.y}"`));
  assert.ok(svg.includes(`<path data-completion-node-id="B" d="M${b.x - 5} ${b.y - 1.5} l`));
});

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
    ['  at 400ms deactivate Missing', 23, /Unknown node 'Missing'/],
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

test('inherits the finished paint of touching cues and holds the drawn check until reactivation', async () => {
  const graph = 'Intake(Start) --> Review{Decide}';
  const source = `animated-flowchart LR\n${graph}
animation {
  at 900ms activate Intake over 100ms
  at 500ms complete Intake over 200ms
  at 400ms complete Review over 200ms
  at 100ms activate Intake over 400ms
}`;
  const intakePaint = /data-node-id="Intake"><rect data-node-shape="true" fill="([^"]+)" stroke="([^"]+)"/;
  const intakeCheck = /<path data-completion-node-id="Intake"[^>]+\/>/;
  const paint = ({ svg }) => svg.match(intakePaint)?.slice(1);
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart LR\n${graph}` });

  const partial = await frame(source, 600);
  assert.deepEqual(await frame(source, 100), baseline);
  assert.deepEqual(paint(await frame(source, 500)), ['#fde68a', '#92400e']);
  assert.doesNotMatch((await frame(source, 501)).svg, intakeCheck);
  assert.deepEqual(paint(partial), ['#f6eec5', '#624c46']);
  assert.match(partial.svg, intakeCheck);
  assert.match(partial.svg, /<path data-completion-node-id="Review"/);
  assert.deepEqual(partial.scene, baseline.scene);

  const finished = await frame(source, 700);
  assert.notEqual(finished.svg.match(intakeCheck)?.[0], partial.svg.match(intakeCheck)?.[0]);
  assert.deepEqual(paint(finished), paint(baseline));
  assert.deepEqual(await frame(source, 899), finished);
  const restarted = await frame(source, 900);
  assert.deepEqual(paint(restarted), paint(baseline));
  assert.doesNotMatch(restarted.svg, intakeCheck);
  assert.deepEqual(await frame(source, 600), partial);
});

test('eases back to idle from the preceding activation without drawing a check', async () => {
  const source = `animated-flowchart LR
  A
animation {
  at 200ms deactivate A over 400ms
  at 100ms activate A over 100ms
  at 700ms activate A over 100ms
  at 800ms deactivate A
}`;
  const idle = await execute({ protocolVersion: 1, operation: 'render', source: 'flowchart LR\nA' });
  const quarter = await frame(source, 300);
  assert.match(quarter.svg, /fill="#fbe99c" stroke="#83441f"/);
  assert.doesNotMatch(quarter.svg, /data-completion-node-id/);
  assert.deepEqual(quarter.scene, idle.scene);
  assert.match((await frame(source, 200)).svg, /fill="#fde68a" stroke="#92400e"/);
  for (const ms of [600, 700, 800]) assert.deepEqual(await frame(source, ms), idle);
  assert.match((await frame(source, 750)).svg, /fill="#f6eec5" stroke="#624c46"/);
  assert.deepEqual(await frame(source, 300), quarter);
});

test('clears instant and drawn checks when deactivation starts and respects instant cue order', async () => {
  const source = `animated-flowchart LR
  A --> B
animation {
  at 0ms complete A
  at 0ms complete B over 100ms
  at 100ms deactivate A over 100ms
  at 100ms deactivate B
  at 200ms deactivate B
  at 200ms complete B
  at 300ms complete B
  at 300ms deactivate B
}`;
  const idle = await execute({ protocolVersion: 1, operation: 'render', source: 'flowchart LR\nA --> B' });
  const before = await frame(source, 99);
  assert.match(before.svg, /<text data-completion-node-id="A"/);
  assert.match(before.svg, /<path data-completion-node-id="B"/);
  assert.deepEqual(await frame(source, 100), idle);
  assert.deepEqual(await frame(source, 150), idle);
  assert.match((await frame(source, 200)).svg, /<text data-completion-node-id="B"/);
  assert.deepEqual(await frame(source, 300), idle);
});

test('restarts an existing instant check as a drawn check on timed completion', async () => {
  const source = `animated-flowchart LR
  A
animation {
  at 100ms complete A
  at 200ms complete A over 400ms
}`;
  assert.match((await frame(source, 199)).svg, /<text data-completion-node-id="A"[^>]+>✓<\/text>/);
  assert.doesNotMatch((await frame(source, 200)).svg, /data-completion-node-id/);
  assert.match((await frame(source, 400)).svg, /<path data-completion-node-id="A"/);
});

test('locates invalid durations and reports the earliest later line of a conflicting pair', async () => {
  const source = cues => `animated-flowchart LR\r\nA --> B\r\nanimation {\r\n${cues}\r\n}`;
  const cases = [
    ['\tat\t20ms\tactivate\tA\tover\t2.5ms', 4, 26],
    ['  at 20ms complete A over 20 ms', 4, 27],
    ['  at 20ms complete A over 9007199254740992ms', 4, 27],
    ['  at 20ms complete A over', 4, 26],
    ['  at 20ms deactivate A over 0ms', 4, 29],
    ['  at 20ms deactivate A over 9007199254740991ms', 4, 29],
    ['  at 300ms complete A\r\n  at 200ms deactivate A over 200ms', 5, 3],
    ['  at 200ms deactivate A\r\n  at 200ms activate A over 100ms', 5, 3],
    [
      '  at 50ms activate A over 500ms\r\n\tat 400ms complete A\r\n  at 100ms complete A\r\n  at 50ms complete A',
      5,
      2,
    ],
    ['  at 200ms complete A\r\n  at 200ms activate A over 500ms', 5, 3],
  ];
  for (const [cues, line, column] of cases) {
    const response = await frame(source(cues), 0);
    assert.equal(response.accepted, false, cues);
    const { message, ...location } = response.diagnostics[0];
    assert.ok(message, cues);
    assert.deepEqual(location, { code: 'ASRAI_SYNTAX', severity: 'error', line, column }, cues);
  }
});

test('rounds sRGB bytes exactly for safe-integer durations near a half-byte boundary', async () => {
  const source = `animated-flowchart LR
  A
animation {
  at 0ms activate A over ${Number.MAX_SAFE_INTEGER}ms
}`;
  const { svg } = await frame(source, 1_022_194_862_866_950);
  assert.match(svg, /data-node-shape="true" fill="#eff5fb" stroke="#345679"/);
  const end = await frame(source, Number.MAX_SAFE_INTEGER);
  assert.match(end.svg, /data-node-shape="true" fill="#fde68a" stroke="#92400e"/);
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

function handoffSampler(source, baseline) {
  const markerPattern = /<circle data-animation-marker="true" data-edge-source="([^"]+)" data-edge-target="([^"]+)" cx="([^"]+)" cy="([^"]+)" r="([^"]+)" [^>]+\/>/g;
  return async function markerAt(time) {
    const sampled = await frame(source, time);
    assert.deepEqual(sampled.scene, baseline.scene);
    const matches = [...sampled.svg.matchAll(markerPattern)];
    assert.equal(matches.length, 1);
    const [[markup, from, to, x, y, radius]] = matches;
    assert.equal(sampled.svg.replace(`${markup}\n`, ''), baseline.svg);
    return { from, to, x: Number(x), y: Number(y), radius: Number(radius) };
  };
}

test('samples adjacent handoffs in time order and docks each marker inside the receiving node', async () => {
  const graph = 'A(Alpha) --> B(Beta) --> C(Gamma)';
  const source = `animated-flowchart LR\r\n${graph}\r\nanimation {\r\n  move B -> C from 1300ms to 2500ms with handoff\r\n\tmove A -> B from 100ms to 1300ms\twith\thandoff\r\n}`;
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart LR\n${graph}` });
  const markerAt = handoffSampler(source, baseline);

  for (const time of [99, 100, 101, 1299, 1300, 1301, 2499, 2500]) {
    assert.deepEqual(await frame(source, time), baseline, `no marker at ${time} ms`);
  }
  const [first, second] = baseline.scene.edges;
  const [start, target] = first.points;
  const emerging = await markerAt(250);
  assert.deepEqual(emerging, { from: 'A', to: 'B', x: start.x - 4.5, y: start.y, radius: 1.875 });
  const atPort = await markerAt(400);
  assert.deepEqual(atPort, { from: 'A', to: 'B', x: start.x, y: start.y, radius: 3.75 });
  const docking = await markerAt(1200);
  assert.ok(docking.x > target.x && docking.x < target.x + 9);
  assert.ok(docking.radius > 0.05 && docking.radius < atPort.radius);
  assert.deepEqual(await markerAt(1600), { from: 'B', to: 'C', ...second.points[0], radius: 3.75 });
  assert.deepEqual(await markerAt(250), emerging);
});

test('highlights only the chosen directed lane, including times when its ball is hidden', async () => {
  const graph = 'A(Alpha) --> B(Beta) --> C(Gamma); B --- C';
  const source = `animated-flowchart LR
${graph}
animation {
  move B -> C from 800ms to 1600ms with routed handoff highlight green
  move A -> B from 0ms to 800ms with handoff highlight amber
  move B -> C from 1700ms to 2500ms with routed handoff
}`;
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart LR\n${graph}` });
  const shafts = svg => svg.match(/<path data-edge-source="[^>]+>/g);
  const original = shafts(baseline.svg);
  for (const [ms, selected, color, visible] of [
    [800, 1, '#15803d', false],
    [200, 0, '#b45309', true],
    [799, 0, '#b45309', false],
    [1000, 1, '#15803d', true],
  ]) {
    const { scene, svg } = await frame(source, ms);
    assert.deepEqual(scene, baseline.scene);
    const paths = shafts(svg);
    assert.equal(paths.length, original.length);
    for (const [index, path] of paths.entries()) {
      if (index !== selected) assert.equal(path, original[index]);
    }
    assert.ok(paths[selected].includes(`stroke="${color}" stroke-width="2.5"`));
    const arrows = new Map(Array.from(svg.matchAll(/<marker id="([^"]+)"[^>]*><path [^>]+fill="([^"]+)"/g),
      ([, id, fill]) => [id, fill]));
    const arrowFill = path => arrows.get(path.match(/marker-end="url\(#([^)]+)\)"/)[1]);
    assert.equal(arrowFill(paths[selected]), color);
    assert.equal(arrowFill(paths[1 - selected]), '#475569');
    const ball = svg.match(/<circle [^>]+fill="([^"]+)"/);
    assert.equal(ball?.[1], visible ? color : undefined);
  }
  assert.deepEqual(await frame(source, 1600), baseline);
  assert.deepEqual(await frame(source, 1900), await frame(source.replaceAll(/ highlight \w+/g, ''), 1900));
});

test('a highlighted circle tip keeps its shape without recoloring the other circle', async () => {
  const source = `animated-flowchart LR
A(First) --o B(Second) --o C(Third)
animation {
  move A -> B from 0ms to 1000ms with handoff highlight green
}`;
  const { svg } = await frame(source, 400);
  const fills = new Map(Array.from(svg.matchAll(/<marker id="([^"]+)"[^>]*><circle [^>]+fill="([^"]+)"/g),
    ([, id, color]) => [id, color]));
  const tips = Array.from(svg.matchAll(/marker-end="url\(#([^)]+)\)"/g), ([, id]) => fills.get(id));
  assert.deepEqual(tips, ['#15803d', '#475569']);
});

test('a two-ended arrow highlights both tips but only accepts movement in source order', async () => {
  const source = `animated-flowchart LR
A(First) <--> B(Second) <--> C(Third)
animation {
  move A -> B from 0ms to 1000ms with handoff highlight green
}`;
  const { svg } = await frame(source, 400);
  const fills = new Map(Array.from(svg.matchAll(/<marker id="([^"]+)"[^>]*><path [^>]+fill="([^"]+)"/g),
    ([, id, fill]) => [id, fill]));
  const colors = Array.from(svg.matchAll(/marker-(?:start|end)="url\(#([^)]+)\)"/g), ([, id]) => fills.get(id));
  assert.deepEqual(colors, ['#15803d', '#15803d', '#475569', '#475569']);

  const reverse = await frame(source.replace('A -> B', 'B -> A'), 400);
  assert.equal(reverse.accepted, false);
  assert.match(reverse.diagnostics[0].message, /No directed edge matches B -> A/);
});

test('cross tips use the matching edge paint during a highlight', async () => {
  const source = `animated-flowchart LR
A(First) --x B(Second) --x C(Third)
animation {
  move A -> B from 0ms to 1000ms with handoff highlight green
}`;
  const { svg } = await frame(source, 400);
  const markers = new Map(Array.from(svg.matchAll(/<marker id="([^"]+)"[^>]*>(.*?)<\/marker>/g),
    ([, id, shape]) => [id, Array.from(shape.matchAll(/<line [^>]+stroke="([^"]+)"/g), match => match[1])]));
  const colors = Array.from(svg.matchAll(/marker-end="url\(#([^)]+)\)"/g), ([, id]) => markers.get(id));
  assert.deepEqual(colors, [['#15803d', '#15803d'], ['#475569', '#475569']]);
});

test('a highlight overrides a thick stroke only during the handoff', async () => {
  const source = `animated-flowchart LR
  open(Open) ==> review(Review) -.-> done(Done)
animation {
  move open -> review from 100ms to 1300ms with handoff highlight green
}`;
  const paths = svg => svg.match(/<path data-edge-source="[^>]+>/g);
  const before = await frame(source, 99);
  const [thick, dotted] = paths(before.svg);
  assert.match(thick, /stroke-width="3\.5"/);
  assert.match(dotted, /stroke-dasharray="2 3"/);
  for (const ms of [100, 500]) {
    const [active, other] = paths((await frame(source, ms)).svg);
    assert.match(active, /stroke="#15803d" stroke-width="2\.5"/);
    assert.equal(other, dotted);
  }
  assert.deepEqual(await frame(source, 1300), before);
});

test('diagnoses invalid highlights on future moves at the offending token', async () => {
  const move = '\tmove A -> B from 100ms to 200ms';
  for (const [suffix, token, code] of [
    [' with routed handoff highlight\tconstructor', 'constructor', 'ASRAI_SYNTAX'],
    [' with handoff highlight #15803d', '#15803d', 'ASRAI_SYNTAX'],
    [' with handoff highlight', '', 'ASRAI_SYNTAX'],
    [' highlight green', 'highlight', 'ASRAI_UNSUPPORTED'],
  ]) {
    const statement = move + suffix;
    const source = `animated-flowchart LR\r\nA(Alpha) --> B(Beta)\r\nanimation {\r\n${statement}\r\n}`;
    const response = await frame(source, 0);
    assert.equal(response.accepted, false);
    const [diagnostic] = response.diagnostics;
    assert.equal(diagnostic.code, code);
    assert.equal(diagnostic.line, 4);
    assert.equal(diagnostic.column, statement.lastIndexOf(token) + 1);
  }
});

test('mixes centered and routed handoffs and follows fractional ports in either direction', async () => {
  // Extra open edges shift both directed lanes above center without making either selector ambiguous.
  const graph = 'A(Alpha) --> B(Beta) --> C(Gamma) --> B; B --- C; B --- C; B --- C';
  const source = `animated-flowchart LR
${graph}
animation {
  move C -> B from 800ms to 1600ms with routed\thandoff
  move A -> B from 0ms to 400ms with handoff
  move B -> C from 400ms to 800ms with routed handoff
}`;
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart LR\n${graph}` });
  const markerAt = handoffSampler(source, baseline);
  const [plain, outbound, back] = baseline.scene.edges;
  const [start, end] = back.points;
  assert.ok(start.x > end.x && !Number.isInteger(start.y));
  assert.deepEqual(await markerAt(100), { from: 'A', to: 'B', ...plain.points[0], radius: 3.75 });
  assert.deepEqual(await markerAt(500), { from: 'B', to: 'C', ...outbound.points[0], radius: 3.75 });
  assert.deepEqual(await markerAt(900), { from: 'C', to: 'B', x: start.x + 4.5, y: start.y, radius: 1.875 });
  assert.deepEqual(await markerAt(1000), { from: 'C', to: 'B', ...start, radius: 3.75 });
  const halfway = await markerAt(1300);
  assert.equal(halfway.x, (start.x + end.x - 9) / 2);
  assert.equal(halfway.y, start.y);
  const docking = await markerAt(1500);
  assert.ok(end.x - 9 < docking.x && docking.x < end.x);
  assert.equal(docking.y, end.y);
  assert.ok(docking.radius > 0.05 && docking.radius < 3.75);
  for (const time of [400, 800, 801, 1599, 1600]) assert.deepEqual(await frame(source, time), baseline);
  assert.deepEqual(await markerAt(1300), halfway);
});

test('follows a bent branch with fractional ports and keeps the static scene through seeks', async () => {
  // The 13th lane puts both corners at fractional coordinates. Adding the three
  // segment lengths can produce 143.99999999999997 rather than exactly 144.
  const graph = 'A(Alpha) --> B(Beta); C(Gamma); ' + 'A --- C; '.repeat(12) + 'A --> C';
  const source = `animated-flowchart LR\n${graph}\nanimation {\n  move A -> C from 0ms to 1600ms with routed handoff\n}`;
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart LR\n${graph}` });
  const markerAt = handoffSampler(source, baseline);
  const [start, bend, , end] = baseline.scene.edges.at(-1).points;
  assert.ok(!Number.isInteger(bend.x));
  const middle = await markerAt(1000);
  assert.deepEqual(middle, { from: 'A', to: 'C', x: bend.x, y: 92.5, radius: 3.75 });
  assert.deepEqual(await markerAt(700), { from: 'A', to: 'C', x: 135.90625, y: start.y, radius: 3.75 });
  const docking = await markerAt(1450);
  assert.equal(docking.y, end.y);
  assert.ok(docking.x > end.x && docking.x < end.x + 9);
  assert.ok(docking.radius > 0.05 && docking.radius < middle.radius);
  for (const time of [0, 1599, 1600]) assert.deepEqual(await frame(source, time), baseline);
  assert.deepEqual(await markerAt(1000), middle);
});

test('uses one easing clock across all four bends of a reverse bypass', async () => {
  const graph = 'A(Alpha) --> B(Beta) --> C(Gamma); C --> A';
  const source = `animated-flowchart LR\n${graph}\nanimation {\n  move C -> A from 0ms to 1600ms with routed handoff\n}`;
  const baseline = await execute({ protocolVersion: 1, operation: 'render', source: `flowchart LR\n${graph}` });
  const markerAt = handoffSampler(source, baseline);
  assert.deepEqual(await markerAt(200), { from: 'C', to: 'A', x: 308.5, y: 40, radius: 1.875 });
  // The path goes left, down, left, up and left for 288 units plus the 9-unit inset.
  for (const [time, x, y] of [[700, 280, 62.40625], [1000, 203.5, 88], [1300, 136, 53.40625], [1450, 115.76171875, 40]]) {
    assert.deepEqual(await markerAt(time), { from: 'C', to: 'A', x, y, radius: 3.75 });
  }
  const docking = await markerAt(1500);
  assert.equal(docking.x, 108.84375);
  assert.equal(docking.y, 40);
  assert.ok(docking.radius < 3.75);
});

test('rejects degenerate, diagonal and incorrectly attached segments before sampling', () => {
  const model = { direction: 'LR', nodes: [{ id: 'A', shape: 'rounded' }, { id: 'B', shape: 'rounded' }], edges: [{ label: '' }] };
  const nodes = [{ x: 0, y: 0, width: 96, height: 48 }, { x: 144, y: 96, width: 96, height: 48 }];
  const movement = { edgeIndex: 0, handoff: 'routed', line: 4, column: 8 };
  const validate = points => validateMovementRoutes([movement], model, { nodes, edges: [{ source: 'A', target: 'B', points }] });
  const start = { x: 96, y: 24 };
  const first = { x: 120, y: 24 };
  const last = { x: 120, y: 120 };
  const end = { x: 144, y: 120 };
  assert.equal(validate([start, first, last, end]), undefined);
  for (const points of [
    [start, first, first, last, end],
    [start, first, { x: 121, y: 120 }, end],
    [{ x: 0, y: 24 }, first, last, end],
    [start, first, last, { x: 240, y: 120 }],
    [start, { x: 96, y: 120 }, end],
    [start, { x: 144, y: 24 }, end],
  ]) {
    assert.equal(validate(points).diagnostics[0].code, 'ASRAI_UNSUPPORTED');
  }
});

test('limits routed handoffs to unlabelled LR routes between rounded nodes', async () => {
  const move = '  move A -> B from 100ms to 900ms with routed handoff';
  for (const graph of [
    'TB\nA(Alpha) --> B(Beta)',
    'RL\nA(Alpha) --> B(Beta)',
    'LR\nA(Alpha) --> B[Beta]',
    'LR\nA(Alpha) --> C(Gamma); A --> B[Beta]',
    'LR\nA(Alpha) -->|yes| B(Beta)',
  ]) {
    const source = `animated-flowchart ${graph}\nanimation {\n${move}\n}`;
    const response = await frame(source, 0);
    assert.equal(response.accepted, false, graph);
    assert.equal(response.scene, undefined);
    assert.equal(response.svg, undefined);
    const [{ code, line, column }] = response.diagnostics;
    assert.deepEqual([code, line, column], ['ASRAI_UNSUPPORTED', 4, 8], graph);
  }
});

test('reports the earliest later handoff conflict and validates inactive routes', async () => {
  const first = '  move A -> B from 400ms to 800ms with handoff';
  const second = '\tmove B -> C from 500ms to 600ms with handoff';
  const third = '  move A -> B from 100ms to 700ms with handoff';
  const cases = [
    ['A(Alpha) --> B(Beta) --> C(Gamma)', [first, second, third], 'ASRAI_SYNTAX', 5, 2],
    ['A(Alpha) --> B(Beta) --> C(Gamma)', [first.replace(' with handoff', ''), second], 'ASRAI_UNSUPPORTED', 5, 2],
    ['A(Alpha) -->|next| B(Beta)', [first], 'ASRAI_UNSUPPORTED', 4, 8],
    ['A(Alpha) --> B(Beta); A --- B', [first], 'ASRAI_UNSUPPORTED', 4, 8],
    ['A(Alpha) --> C(Gamma); A --> B(Beta)', [first], 'ASRAI_UNSUPPORTED', 4, 8],
    ['A(Alpha) --> B(Beta) --> C[Gamma]', [first, second.replace('500ms to 600ms', '800ms to 900ms')], 'ASRAI_UNSUPPORTED', 5, 7],
  ];
  for (const [graph, movements, code, line, column] of cases) {
    const source = `animated-flowchart LR\n${graph}\nanimation {\n${movements.join('\n')}\n}`;
    const response = await frame(source, 0);
    assert.equal(response.accepted, false, source);
    assert.equal(response.svg, undefined, source);
    const [{ message, ...location }] = response.diagnostics;
    assert.ok(message, source);
    assert.deepEqual(location, { code, severity: 'error', line, column }, source);
  }
});

test('omits a docking marker below the minimum radius even on a maximum-duration handoff', async () => {
  const source = `animated-flowchart LR
A(Alpha) --> B(Beta)
animation {
  move A -> B from 0ms to ${Number.MAX_SAFE_INTEGER}ms with handoff
}`;
  // The radii on either side of the cutoff differ by less than 10⁻¹⁵ SVG units.
  assert.match((await frame(source, 8_879_641_483_098_572)).svg, /data-animation-marker="true"/);
  assert.doesNotMatch((await frame(source, 8_879_641_483_098_573)).svg, /data-animation-marker=/);
});
