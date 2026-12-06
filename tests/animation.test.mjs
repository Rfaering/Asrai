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
