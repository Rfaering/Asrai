# Observing the 28 flowchart gaps

[Study](mermaid-coverage.md) · [Specification](../../specs/flowchart-extensions.md) · [Tracking issue](https://github.com/Rfaering/Asrai/issues/113)

On 20 December 2026 the [public flowchart page](https://mermaid.js.org/syntax/flowchart.html) displayed v13.0.0. The comparison uses **Mermaid 11.17.2** with the existing [strict configuration](../../reference/config.json), Playwright 1.65.1 and Chromium 159.0.8154.6. No upstream implementation or test sources were used. All 80 additional cases are authored here, extending the examples in the study with controls and failure cases. The [124-case record](../../reference/observations.json) includes the fixture, adapter and configuration digests. The unchanged product at [a66e82c](https://github.com/Rfaering/Asrai/commit/a66e82c2f2bfddb815d12c5d4687cd1e996f1bc5) has Git source tree `dd7f300ecae53c2dbde7d849726761ac4f941981`.

Run `npm run reference:install`, `npm run reference:browser`, then `npm run reference:verify`. Look up the same ID in [inputs](../../fixtures/flowchart/cases.json) and observations. Each positive example uses public parse and render, the existing isolated DB adapter and measured SVG. Negative probes use parse only. Coordinates and SVG hashes depend on the host. Geometry budgets, Asrai palette and protocol choices belong to the specification.

| Input | Observation and limit |
| --- | --- |
| `dotted-control`, `thick-control` | On the pin, 2px dashes at 1px width and solid 3.5px strokes each occur with and without a destination marker. Normal controls are solid at 1px. Asrai keeps its 1.5-unit normal weight. |
| `circle-attached` through `document-attached` | The pin reports circle, cylinder, stadium, subroutine, hexagon and doc. Invoice remains visible. Asrai checks primitives and attachment independently of reference path bytes. |
| `inline-dotted`, `both-tips` | The label is retry. A two-ended arrow is one edge with point markers at both ends. The observed marker URLs are version-specific. |
| `long-span-control`, `invisible`, `fan-out-order` | B sits farther right than C, a hidden constraint orders two nodes with no visible link, and Z precedes Y in model order. The extra 24-unit minimum is an Asrai decision. |
| `group-edge`, `group-direction`, `collapse` | The pin exposes an extra group vertex for an endpoint or metadata target. Only A and B appear as nodes for the first case. Local LR keeps outer TB. The collapsed example draws Work alone. Compare group membership separately from the visible projection. |
| `node-fill`, `edge-stroke`, `fill-class-control`, `bold` | Computed paint changes on the target. The class colors two nodes. The DB retains the emphasis characters, but the drawn label reads Hot at weight 700. Asrai stores plain content and a bold flag. |
| `edge-id`, `edge-motion-control` | The named path exposes its authored ID. Only lane has the animated 9px / 5px dash pattern with a 20s duration. Sampling an offset from 900 down to zero is a deterministic Asrai contract. The pin's live browser playback is outside the product gate. |

Of the 26 invalid examples, four parse on the pin. Asrai deliberately requires valid hex digits (`node-fill-invalid`), a defined class (`fill-class-invalid`), unique edge IDs (`edge-id-invalid`) and a known animation target (`edge-motion-invalid`). No conclusion about reference rendering follows from accepting those inputs. The pin rejects the remaining 22.

The [trusted gate](../evaluation.md) compares ordered models, actual SVG geometry and computed paint. The explorer shows the proposed successor cases while accepted-only evaluation retains historical group rejections until each replacement applies. Controlled drawings in tests demonstrate the checks. They supply no engine acceptance evidence.
