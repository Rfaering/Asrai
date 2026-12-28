import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

test('parses a bare node and normalizes TD to TB', async () => {
  const cases = [
    ['flowchart TB\n_Queue2', 'TB'],
    ['\r\n  graph\tTD \r\n\r\n\t_Queue2  \r\n', 'TB'],
    ['flowchart BT\n_Queue2', 'BT'],
    ['graph LR\n_Queue2', 'LR'],
    ['flowchart RL\n_Queue2', 'RL'],
  ];
  for (const [source, direction] of cases) {
    assert.deepEqual(await execute({ protocolVersion: 1, operation: 'parse', source }), {
      status: 'ok',
      model: {
        type: 'flowchart',
        direction,
        nodes: [{ id: '_Queue2', label: '_Queue2', shape: 'rect' }],
        edges: [],
      },
    }, source);
  }
});

test('a document keeps its quoted delimiters and group membership across bare references', async () => {
  const source = [
    'flowchart LR',
    'subgraph counter',
    'pay --> slip@{ shape: doc, label: "Café }; paid, in full" }; slip --> file',
    'end',
  ].join('\n');
  const { model } = await execute({ protocolVersion: 1, operation: 'parse', source });
  assert.deepEqual(model.nodes, [
    { id: 'pay', label: 'pay', shape: 'rect' },
    { id: 'slip', label: 'Café }; paid, in full', shape: 'doc' },
    { id: 'file', label: 'file', shape: 'rect' },
  ]);
  assert.deepEqual(model.edges.map(({ source, target }) => [source, target]), [['pay', 'slip'], ['slip', 'file']]);
  assert.deepEqual(model.subgraphs[0].nodeIds, ['pay', 'slip', 'file']);
});

test('double braces keep quoted delimiters inside a preparation step beside a decision', async () => {
  const source = 'flowchart LR\nsubgraph S\nprep{{"Heat }}; mix & stir"}}; prep --> hot{Ready?}\nend';
  const { model } = await execute({ protocolVersion: 1, operation: 'parse', source });
  assert.deepEqual(model.nodes, [
    { id: 'prep', label: 'Heat }}; mix & stir', shape: 'hexagon' },
    { id: 'hot', label: 'Ready?', shape: 'diamond' },
  ]);
  assert.deepEqual(model.subgraphs[0].nodeIds, ['prep', 'hot']);
});

test('a reusable step stays one node in its group, even with quoted closing brackets', async () => {
  const source = 'flowchart LR\nsubgraph S [Kitchen]\nA[Cool] --> B[["Mix ]]; A & B"]]; B --> C[(Store)]\nend';
  const { model } = await execute({ protocolVersion: 1, operation: 'parse', source });
  assert.deepEqual(model.nodes, [
    { id: 'A', label: 'Cool', shape: 'rect' },
    { id: 'B', label: 'Mix ]]; A & B', shape: 'subroutine' },
    { id: 'C', label: 'Store', shape: 'cylinder' },
  ]);
  assert.deepEqual(model.subgraphs, [{ id: 'S', label: 'Kitchen', parentId: null, nodeIds: ['A', 'B', 'C'] }]);
  assert.deepEqual(model.edges.map(({ source, target }) => [source, target]), [['A', 'B'], ['B', 'C']]);
});

test('parses standalone bare and labeled nodes in source order', async () => {
  const source = [
    'graph TD',
    '  foyer[  Main foyer  ]',
    '  cafeStop(" café ) 北 ")',
    '  gate{"välj } väg"}',
    '  _Exit',
  ].join('\r\n');

  assert.deepEqual(await execute({ protocolVersion: 1, operation: 'parse', source }), {
    status: 'ok',
    model: {
      type: 'flowchart',
      direction: 'TB',
      nodes: [
        { id: 'foyer', label: 'Main foyer', shape: 'rect' },
        { id: 'cafeStop', label: 'café ) 北', shape: 'rounded' },
        { id: 'gate', label: 'välj } väg', shape: 'diamond' },
        { id: '_Exit', label: '_Exit', shape: 'rect' },
      ],
      edges: [],
    },
  });
  assert.deepEqual(await execute({ protocolVersion: 1, operation: 'validate', source }), {
    status: 'ok', accepted: true, diagramType: 'flowchart', diagnostics: [],
  });
});

test('parses directed and open edges in source order and preserves endpoint labels', async () => {
  const source = [
    'flowchart LR',
    'A[Start]',
    'A-->| ready now |B(Finish)',
    'B --- C',
    'A --> |" sí | 世界 "| C',
    'A --> B',
    'A --> B',
    'C --> C',
  ].join('\n');

  assert.deepEqual(await execute({ protocolVersion: 1, operation: 'parse', source }), {
    status: 'ok',
    model: {
      type: 'flowchart',
      direction: 'LR',
      nodes: [
        { id: 'A', label: 'Start', shape: 'rect' },
        { id: 'B', label: 'Finish', shape: 'rounded' },
        { id: 'C', label: 'C', shape: 'rect' },
      ],
      edges: [
        { source: 'A', target: 'B', label: 'ready now', directed: true },
        { source: 'B', target: 'C', label: '', directed: false },
        { source: 'A', target: 'C', label: 'sí | 世界', directed: true },
        { source: 'A', target: 'B', label: '', directed: true },
        { source: 'A', target: 'B', label: '', directed: true },
        { source: 'C', target: 'C', label: '', directed: true },
      ],
    },
  });
  assert.deepEqual(await execute({ protocolVersion: 1, operation: 'validate', source }), {
    status: 'ok', accepted: true, diagramType: 'flowchart', diagnostics: [],
  });
});

test('gives an implicit edge endpoint its first declaration in place', async () => {
  const source = 'flowchart BT\nA --> B\nC --- B{Check}\nA[Start]\nB --> A';
  const result = await execute({ protocolVersion: 1, operation: 'parse', source });

  assert.equal(result.status, 'ok');
  assert.deepEqual(result.model.nodes, [
    { id: 'A', label: 'Start', shape: 'rect' },
    { id: 'B', label: 'Check', shape: 'diamond' },
    { id: 'C', label: 'C', shape: 'rect' },
  ]);
  assert.deepEqual(result.model.edges, [
    { source: 'A', target: 'B', label: '', directed: true },
    { source: 'C', target: 'B', label: '', directed: false },
    { source: 'B', target: 'A', label: '', directed: true },
  ]);
});

test('applies the last explicit label and shape in first-appearance order', async () => {
  const source = [
    'flowchart TB',
    'A',
    'A[Old] --> B',
    'B --> A(Updated)',
    'A',
    'B{Check} --- A',
    'A{Final}',
    'A --> B',
  ].join('\n');
  const result = await execute({ protocolVersion: 1, operation: 'parse', source });

  assert.equal(result.status, 'ok');
  assert.deepEqual(result.model.nodes, [
    { id: 'A', label: 'Final', shape: 'diamond' },
    { id: 'B', label: 'Check', shape: 'diamond' },
  ]);
  assert.deepEqual(result.model.edges, [
    { source: 'A', target: 'B', label: '', directed: true },
    { source: 'B', target: 'A', label: '', directed: true },
    { source: 'B', target: 'A', label: '', directed: false },
    { source: 'A', target: 'B', label: '', directed: true },
  ]);
});

test('parses each chain segment with its own label and direction', async () => {
  const source = 'graph RL; A[Start] -->|ready| B(Wait) --- C -->|done| A[Finish] --> A; A --> A';

  assert.deepEqual(await execute({ protocolVersion: 1, operation: 'parse', source }), {
    status: 'ok',
    model: {
      type: 'flowchart',
      direction: 'RL',
      nodes: [
        { id: 'A', label: 'Finish', shape: 'rect' },
        { id: 'B', label: 'Wait', shape: 'rounded' },
        { id: 'C', label: 'C', shape: 'rect' },
      ],
      edges: [
        { source: 'A', target: 'B', label: 'ready', directed: true },
        { source: 'B', target: 'C', label: '', directed: false },
        { source: 'C', target: 'A', label: 'done', directed: true },
        { source: 'A', target: 'A', label: '', directed: true },
        { source: 'A', target: 'A', label: '', directed: true },
      ],
    },
  });
  assert.deepEqual(await execute({ protocolVersion: 1, operation: 'validate', source }), {
    status: 'ok', accepted: true, diagramType: 'flowchart', diagnostics: [],
  });
});

test('parses mixed statement separators and full-line comments while preserving labels', async () => {
  const source = [
    '  %% comment before header; ignored[',
    '  graph TD;; A[Start; here]; B("Finish ); now");',
    ' ; ',
    '\t%% comment with ;; and |',
    '  A -->|"go|; now"| B; B -->|keep; going| C{50%% full}',
    '  D',
    '%% comment after the last node',
  ].join('\r\n');

  assert.deepEqual(await execute({ protocolVersion: 1, operation: 'parse', source }), {
    status: 'ok',
    model: {
      type: 'flowchart',
      direction: 'TB',
      nodes: [
        { id: 'A', label: 'Start; here', shape: 'rect' },
        { id: 'B', label: 'Finish ); now', shape: 'rounded' },
        { id: 'C', label: '50%% full', shape: 'diamond' },
        { id: 'D', label: 'D', shape: 'rect' },
      ],
      edges: [
        { source: 'A', target: 'B', label: 'go|; now', directed: true },
        { source: 'B', target: 'C', label: 'keep; going', directed: true },
      ],
    },
  });
  assert.deepEqual(await execute({ protocolVersion: 1, operation: 'validate', source }), {
    status: 'ok', accepted: true, diagramType: 'flowchart', diagnostics: [],
  });
});

test('parse returns validation diagnostics for malformed or unsupported input', async () => {
  const cases = [
    ['graph TB\n  A[broken', 'ASRAI_SYNTAX', 2, 4],
    ['flowchart LR\nA -->', 'ASRAI_SYNTAX', 2, 3],
    ['flowchart LR\nA --> B[broken', 'ASRAI_SYNTAX', 2, 8],
    ['flowchart LR\nA -->|| B', 'ASRAI_SYNTAX', 2, 6],
    ['flowchart LR\nA --> B --> C[broken', 'ASRAI_SYNTAX', 2, 14],
    ['flowchart LR\nA --> B --- C -..-> D', 'ASRAI_UNSUPPORTED', 2, 15],
    ['graph TD\n  A[(Orders]', 'ASRAI_SYNTAX', 2, 4],
    ['graph TD\n  A[[Archive]', 'ASRAI_SYNTAX', 2, 4],
    ['flowchart LR\nA{{Setup}', 'ASRAI_SYNTAX', 2, 2],
    ['flowchart LR\nA{{{Setup}}}', 'ASRAI_UNSUPPORTED', 2, 2],
    ['flowchart LR\nA@{ shape: hexagon }', 'ASRAI_UNSUPPORTED', 2, 2],
    ['graph TD\n  A@{ shape: subroutine }', 'ASRAI_UNSUPPORTED', 2, 4],
    ['graph TD\n  A["Sø" tail]', 'ASRAI_UNSUPPORTED', 2, 4],
    ['\t; graph LR; A', 'ASRAI_SYNTAX', 1, 2],
    ['graph LR; A;  B[broken; C', 'ASRAI_SYNTAX', 1, 16],
    ['graph LR;\r\n  %% ignored; A[\r\n  A;  B -->; C', 'ASRAI_SYNTAX', 3, 9],
    ['graph LR;\nA; %% inline\nB', 'ASRAI_SYNTAX', 2, 4],
    ['graph LR;\n  %%{ init: {} }%%\nA', 'ASRAI_UNSUPPORTED', 2, 3],
  ];
  for (const [source, code, line, column] of cases) {
    const parse = await execute({ protocolVersion: 1, operation: 'parse', source });
    const validation = await execute({ protocolVersion: 1, operation: 'validate', source });
    assert.deepEqual(parse, validation, source);
    assert.equal(parse.status, 'ok', source);
    assert.equal(parse.accepted, false, source);
    assert.equal(Object.hasOwn(parse, 'model'), false, source);
    const { message, ...diagnostic } = parse.diagnostics[0];
    assert.deepEqual(diagnostic, { code, severity: 'error', line, column }, source);
    assert.ok(message.length > 0, source);
  }
});
