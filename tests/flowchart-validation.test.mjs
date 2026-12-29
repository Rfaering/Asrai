import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const validate = source => execute({ protocolVersion: 1, operation: 'validate', source });

test('accepts both header keywords with every supported direction', async () => {
  for (const keyword of ['flowchart', 'graph']) {
    for (const direction of ['TB', 'TD', 'BT', 'LR', 'RL']) {
      const source = `\r\n  ${keyword}\t${direction} \r\n\r\n\t_Queue2  \r\n`;
      assert.deepEqual(await validate(source), {
        status: 'ok',
        accepted: true,
        diagramType: 'flowchart',
        diagnostics: [],
      }, source);
    }
  }
});

test('rejects missing or invalid headers and bare node identifiers', async () => {
  const cases = [
    ['', 1, 1],
    ['\n  flowchart ZZ\nA', 2, 3],
    ['flowchartLR\nA', 1, 1],
    ['graph LRextra\nA', 1, 1],
    ['flowchart BT\n', 2, 1],
    ['graph TD\r\n  9Node', 2, 3],
    ['graph TB\nÅ', 2, 1],
    ['graph RL\nend', 2, 1],
  ];
  for (const [source, line, column] of cases) {
    const response = await validate(source);
    assert.equal(response.status, 'ok', source);
    assert.equal(response.accepted, false, source);
    assert.equal(response.diagnostics.length, 1, source);
    const { message, ...diagnostic } = response.diagnostics[0];
    assert.deepEqual(diagnostic, { code: 'ASRAI_SYNTAX', severity: 'error', line, column }, source);
    assert.ok(message.length > 0, source);
  }
});

test('document nodes require ordered fields, one quoted line and a closing brace', async () => {
  const incomplete = await validate('graph TB\n  X --> A@{ shape: doc, label: "Receipt"');
  const { code, line, column } = incomplete.diagnostics[0];
  assert.deepEqual([code, line, column], ['ASRAI_SYNTAX', 2, 10]);
  for (const statement of [
    'A @{ shape: doc, label: "Receipt" }',
    'A@{ label: "Receipt", shape: doc }',
    'A@{ shape: doc, label: Receipt }',
    'A@{ shape: doc, label: "" }',
    'A@{ shape: doc, label: "First" "Second" }',
    'A@{ shape: doc, label: "Printed\nreceipt" }',
    'A@{ shape: doc, label: "Receipt", style: red }',
    'A@{ shape: doc, label: "Receipt" }; e1@{ animate: true }',
  ]) {
    const result = await validate('flowchart LR\n' + statement);
    assert.equal(result.accepted, false, statement);
    assert.equal(result.diagnostics[0].line, 2, statement);
  }
});

test('rejects unsupported shapes and link syntax', async () => {
  const cases = [
    ['graph TD\nA@{ shape: cylinder }', 2, 2],
    ['graph TD\nA[/Slant/]', 2, 2],
    ['graph TD\nA(((Double circle)))', 2, 2],
    ['graph TD\nA@{ shape: stadium }', 2, 2],
    ['graph TD\nA@{ shape: circle }', 2, 2],
    ['graph LR\nA ---|yes| B', 2, 6],
    ['graph LR\nA ---xray', 2, 3],
    ['graph LR\nA ---order', 2, 3],
    ['graph LR\nA x--x B', 2, 3],
    ['graph LR\nA o--x B', 2, 3],
    ['graph LR\nA --x|blocked| B', 2, 6],
    ['graph LR\nA o--o B', 2, 3],
    ['graph LR\nA x--o B', 2, 3],
    ['graph LR\nA --o|yes| B', 2, 6],
    ['graph LR\nA <--x B', 2, 3],
    ['graph LR\nA <--o B', 2, 3],
    ['graph LR\nA <--> B <-->> C', 2, 10],
    ['graph LR\nA <-->|yes| B', 2, 7],
    ['graph LR\nA ----> B', 2, 3],
    ['graph LR\nA --->|wait| B', 2, 7],
    ['graph LR\nA -- wait ---> B', 2, 3],
    ['graph LR\nA --->> B', 2, 3],
    ['graph LR\nA ===> B', 2, 3],
    ['graph LR\nA ===oB', 2, 3],
    ['graph LR\nA == rush === B', 2, 3],
    ['graph LR\nA ==>|yes| B', 2, 6],
    ['graph LR\nA ===|no| B', 2, 6],
  ];
  for (const [source, line, column] of cases) {
    const response = await validate(source);
    assert.equal(response.status, 'ok', source);
    assert.equal(response.accepted, false, source);
    const [diagnostic] = response.diagnostics;
    assert.equal(diagnostic.code, 'ASRAI_UNSUPPORTED', source);
    assert.equal(diagnostic.line, line, source);
    assert.equal(diagnostic.column, column, source);
  }
});

test('reports malformed shapes and incomplete edges as syntax errors', async () => {
  const cases = [
    ['flowchart TB\nA[broken', 2, 2, 'close the node label'],
    ['flowchart LR\nA[[Review]', 2, 2, 'close the node label'],
    ['flowchart LR\nA --> B[[]]', 2, 8, 'Expected text'],
    ['flowchart LR\nA((Stop)', 2, 2, 'close the node label'],
    ['flowchart LR\nA([Start)', 2, 2, 'close the node label'],
    ['flowchart LR\nA --> B([Start]', 2, 8, 'close the node label'],
    ['flowchart LR\nA([])', 2, 2, 'Expected text'],
    ['flowchart LR\nA --> B(())', 2, 8, 'Expected text'],
    ['graph LR\r\n\r\n  A (broken]', 3, 5, 'close the node label'],
    ['graph TB\nA{"A } in a label"', 2, 2, 'close the node label'],
    ['graph TB\nA["missing end quote]', 2, 2, 'close the node label'],
    ['graph TB\nA[]', 2, 2, 'Expected text'],
    ['graph TB\nA[""]', 2, 2, 'Expected text'],
    ['graph TB\nA [Label]', 2, 3, 'immediately follow'],
    ['flowchart TB\nA -->', 2, 3, 'edge target'],
    ['flowchart LR\nA --o', 2, 3, 'edge target'],
    ['flowchart LR\nA --x', 2, 3, 'edge target'],
    ['flowchart LR\nA <-->', 2, 3, 'edge target'],
    ['flowchart LR\nA --->', 2, 3, 'edge target'],
    ['flowchart LR\nA --> B -- ready -->', 2, 9, 'edge target'],
    ['flowchart LR\nA -. retry .->', 2, 3, 'edge target'],
    ['flowchart LR\nA ==>', 2, 3, 'edge target'],
    ['flowchart LR\nA ==> B ===', 2, 9, 'edge target'],
    ['graph LR\n  A[Start] ---  ', 2, 12, 'edge target'],
    ['graph LR\nA -->|yes|', 2, 3, 'edge target'],
    ['graph LR\nA -->|yes', 2, 6, 'close the edge label'],
    ['graph LR\n  A --> |"unterminated| B', 2, 9, 'close the edge label'],
    ['graph LR\nA --> B -->', 2, 9, 'edge target'],
    ['graph LR\nA --> B --> C -->', 2, 15, 'edge target'],
    ['graph LR\nA --> end', 2, 7, 'reserved'],
    ['graph TB\nA\n  B{broken', 3, 4, 'close the node label'],
  ];
  for (const [source, line, column, expectedMessage] of cases) {
    const response = await validate(source);
    assert.equal(response.status, 'ok', source);
    assert.equal(response.accepted, false, source);
    assert.equal(response.diagnostics.length, 1, source);
    const { message, ...diagnostic } = response.diagnostics[0];
    assert.deepEqual(diagnostic, { code: 'ASRAI_SYNTAX', severity: 'error', line, column }, source);
    assert.ok(message.includes(expectedMessage), source);
  }
});

test('dispatches supported operations only for protocol version 1', async () => {
  const source = 'flowchart TB\nA';
  assert.deepEqual(await execute({ protocolVersion: 1, operation: 'unknown', source }), {
    status: 'unimplemented', code: 'ASRAI_NOT_IMPLEMENTED',
  });
  for (const operation of ['validate', 'parse', 'layout', 'render']) {
    assert.deepEqual(await execute({ protocolVersion: 2, operation, source }), {
      status: 'unimplemented', code: 'ASRAI_NOT_IMPLEMENTED',
    });
  }
  await assert.rejects(validate(null), TypeError);
  await assert.rejects(execute({ protocolVersion: 1, operation: 'parse', source: null }), TypeError);
});

test('inline solid arrows require one unquoted word and one label', async () => {
  for (const link of ['-- two words --> B', '-- "yes" --> B', '-- yes -->|no| B', '-- yes --- B', '-- yes -->; B']) {
    const result = await validate('flowchart LR\nA ' + link);
    assert.equal(result.accepted, false, link);
    assert.equal(result.diagnostics[0].line, 2, link);
  }
});

test('inline thick labels require a destination and matching delimiters', async () => {
  assert.equal((await validate('graph LR\nA == rush ==> B')).accepted, true);
  const missing = await validate('flowchart LR\nA == rush ==>');
  assert.equal(missing.accepted, false);
  assert.equal(missing.diagnostics[0].code, 'ASRAI_SYNTAX');
  assert.equal(missing.diagnostics[0].line, 2);
  for (const link of [
    '== rush --> B', '== rush .-> B', '-- rush ==> B', '-. rush ==> B',
    '== "rush" ==> B', '== go now ==> B', '== rush ==>|now| B', '== rush ==>; B',
  ]) {
    const result = await validate('flowchart LR\nA ' + link);
    assert.equal(result.accepted, false, link);
    assert.equal(result.diagnostics[0].line, 2, link);
  }
});

test('rejects incomplete dotted links and unsupported labels on line two', async () => {
  for (const link of [
    '-.->', '-.-', '-.->|yes| B', '-.-|no| B', '-. retry .- B', '-. retry --> B', '-- retry .-> B',
    '-. try again .-> B', '-. "retry" .-> B', '-. retry .->|wait| B', '-. retry .->; B',
  ]) {
    const result = await validate('flowchart LR\nA ' + link);
    assert.equal(result.accepted, false, link);
    assert.equal(result.diagnostics[0].line, 2);
    if (!link.includes(' ')) assert.equal(result.diagnostics[0].code, 'ASRAI_SYNTAX');
  }
});
