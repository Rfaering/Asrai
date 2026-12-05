# FC015 flowchart palette

The cases in `fixtures/flowchart/cases.json` were authored for Asrai. Run `npm run reference:verify` to reproduce them with Mermaid 11.17.2 and Playwright 1.65.1. The capture records browser and runtime versions and the fixture, adapter, lockfile, and configuration digests. The reference checks computed SVG paint in Chromium. [Palette proposal](https://github.com/Rfaering/Asrai/issues/16)

| Authored input | Pinned Mermaid observation | Asrai contract |
| --- | --- | --- |
| `theme-defaults` | The default theme paints the nodes, labeled connector, arrowhead, and subgraph using its own defaults. | Retain Asrai's existing default paints. |
| `theme-full` | The four variables set the expected node fill, border and text, connector strokes, and arrowhead fill. Mermaid also recolors the connector label and changes subgraph paint. | Set the four requested paints. Retain the connector label and subgraph paints. Keep the same canonical model, geometry, and accessible text. |
| `theme-partial` | Mermaid applies the single connector override and uses its base theme for other paints. | Apply the connector override and retain Asrai's existing values for everything else. |
| `theme-base-only` | Mermaid accepts the explicit theme without an overrides mapping. | Use Asrai's default palette. |
| `theme-invalid-color`, `theme-unknown-key`, `theme-unsupported-name`, `theme-missing-base` | Mermaid validation accepts these inputs. | Reject with a diagnostic at the offending key or value, or at `config` for a missing theme declaration. |
| `theme-duplicate-key`, `theme-unclosed` | Mermaid validation rejects these inputs. | Reject as malformed frontmatter with a source location. |

The worked example focuses on four diagram-wide colors. Other themes, reusable classes, and layout-affecting style options are deferred.
