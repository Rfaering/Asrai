import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowser, inspectSvg } from '../browser.mjs';
import { paletteFailures } from '../../evaluation/lib/palette.mjs';
test('SVG inspector rejects active content, external resources, CSS escapes and malformed XML',async()=>{
  const browser=await createBrowser();
  const wrap=content=>`<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="0 0 100 50"><title>Diagram</title>${content}</svg>`;
  try {
    const valid=await inspectSvg(browser,wrap('<text x="1" y="20">&lt;script&gt; hello</text>'));
    assert.deepEqual(valid.failures,[]);assert.match(valid.text,/<script> hello/);
    for(const content of ['<script>alert(1)</script>','<rect onload="alert(1)"/>','<foreignObject/>','<image href="https://example.com/x.png"/>','<rect fill="url(https://example.com/x)"/>','<rect style="fill:red"/>','<rect fill="u\\72l(https://example.com/x)"/>'])assert.ok((await inspectSvg(browser,wrap(content))).failures.length,content);
    assert.ok((await inspectSvg(browser,'<svg><broken>')).failures.length);
  } finally {await browser.close();}
});

test('palette checks measure computed paint on all targets and use the attached arrowhead', async () => {
  const browser = await createBrowser();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60" fill="#172b44">
    <defs>
      <marker id="arrow" markerWidth="6" markerHeight="6"><path d="M0 0 L6 3 L0 6 Z" fill="#54736e"/></marker>
      <marker id="unused" markerWidth="6" markerHeight="6"><path d="M0 0 L6 3 L0 6 Z" fill="red"/></marker>
    </defs>
    <g data-node-id="A">
      <rect data-node-shape="true" x="0" y="12" width="32" height="32" fill="#e8f4f1" stroke="#246a60"/>
      <text x="10" y="32" fill="#143d37">A</text>
    </g>
    <g data-node-id="B">
      <rect data-node-shape="true" x="80" y="12" width="32" height="32" fill="red" stroke="#246a60"/>
      <text x="90" y="32" fill="#143d37">B</text>
    </g>
    <path data-edge-source="A" data-edge-target="B" d="M32 28 L80 28" fill="none" stroke="#54736e" marker-end="url(#arrow)"/>
    <text data-edge-source="A" data-edge-target="B" x="38" y="21">via</text>
  </svg>`;
  try {
    const inspected = await inspectSvg(browser, svg, { recordPalette: true });
    assert.deepEqual(inspected.failures, []);
    assert.deepEqual(paletteFailures({
      nodeBorder: '#246A60',
      nodeText: '#143D37',
      edgeText: '#172B44',
      connector: '#54736E',
      arrowhead: '#54736E',
    }, inspected.palette), []);
    assert.match(paletteFailures({ nodeFill: '#E8F4F1' }, inspected.palette)[0], /rgb\(255, 0, 0\)/);
    assert.match(paletteFailures({ groupText: '#172B44' }, inspected.palette)[0], /no paint/);
  } finally {
    await browser.close();
  }
});
