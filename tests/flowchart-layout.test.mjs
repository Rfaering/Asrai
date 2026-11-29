import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../src/index.mjs';

const layout = source => execute({ protocolVersion: 1, operation: 'layout', source });

test('uses edge direction for placement and retains node declaration order', async () => {
  const cases = [
    ['LR', 'x', 'y', 'width', 'height', true],
    ['RL', 'x', 'y', 'width', 'height', false],
    ['TB', 'y', 'x', 'height', 'width', true],
    ['BT', 'y', 'x', 'height', 'width', false],
  ];
  for (const [direction, along, across, length, breadth, forward] of cases) {
    const source = `flowchart ${direction}\nB{Finish}\nA(Start) --- B`;
    const response = await layout(source);
    assert.equal(response.status, 'ok');
    const { scene } = response;
    const [last, first] = scene.nodes;
    assert.deepEqual(scene.nodes.map(node => node.id), ['B', 'A']);

    const [leftOrTop, rightOrBottom] = forward ? [first, last] : [last, first];
    assert.ok(leftOrTop[along] + leftOrTop[length] < rightOrBottom[along]);
    const center = first[across] + first[breadth] / 2;
    assert.equal(last[across] + last[breadth] / 2, center);

    assert.deepEqual(scene.edges, [{
      source: 'A',
      target: 'B',
      points: [
        { [along]: first[along] + (forward ? first[length] : 0), [across]: center },
        { [along]: last[along] + (forward ? 0 : last[length]), [across]: center },
      ],
    }]);
    for (const node of scene.nodes) {
      assert.ok(node.x >= 0 && node.width > 0 && node.x + node.width <= scene.width);
      assert.ok(node.y >= 0 && node.height > 0 && node.y + node.height <= scene.height);
    }
  }
});

test('normalizes TD to TB before layout', async () => {
  const statement = '\nA[Start] -->|yes| B[Finish]';
  assert.deepEqual(await layout(`graph TD${statement}`), await layout(`flowchart TB${statement}`));
});

test('passes parser diagnostics through layout and rejects non-string transport input', async () => {
  for (const source of ['graph LR\nA -->', 'graph LR\nA((Circle))']) {
    const validation = await execute({ protocolVersion: 1, operation: 'validate', source });
    assert.equal(validation.accepted, false);
    assert.deepEqual(await layout(source), validation);
  }
  await assert.rejects(layout(null), TypeError);
});

test('keeps layouts outside the two-node, single-edge increment unimplemented', async () => {
  for (const statements of ['A', 'A; B', 'A --> A; B', 'A --> B --> A', 'A --> B; A --> B', 'A --> B --> C']) {
    assert.deepEqual(await layout(`flowchart LR\n${statements}`), {
      status: 'unimplemented', code: 'ASRAI_NOT_IMPLEMENTED',
    });
  }
});
