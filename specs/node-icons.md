# Optional icons on ordinary steps · FC054

[Issue #199](https://github.com/Rfaering/Asrai/issues/199) completes the static sequence in [#195](https://github.com/Rfaering/Asrai/issues/195). This is an Asrai proposal. Check [accepted capabilities](accepted.json) before relying on it. It follows [node spacing](node-legibility.md), [connectors](connector-routing.md) and [one fill](flowchart-extensions.md#paint-and-text). One capability covers the declaration and its visible result so a parser alone cannot earn acceptance.

## A café handoff

```text
flowchart LR
bar[Barista] --> food[Kitchen]
style bar fill:#758785
icon bar coffee
icon food chef
```

Barista keeps its assigned fill and gains a cup. Kitchen gets a chef hat and retains the default fill. Remove the last two lines to turn icons off. The order, words, color assignment and direction still tell the same story. No render flag is required.

![A cup beside Barista, a chef hat beside Kitchen and a cylinder beside Database in light and dark themes. The final row has the same words without tiles.](node-icons.png)

Design study with default fills, shown in light, dark and plain standalone styles. This illustrates the vocabulary. Acceptance uses automatic layout and measured SVG.

## Declaration and model

Use a separate statement `icon ID NAME` after the target exists. Use ordinary ASCII node IDs, separated from the keyword and name by horizontal whitespace. Names are case-sensitive. Allow one declaration per ordinary rectangular step. The three names are `coffee` (cup), `chef` (hat) and `database` (stacked disks). No aliases, user paths, remote assets, markup, fonts for symbols or global registry. Keep `icon[Mix]` valid as an ordinary node declaration.

Resolve by ID. Preserve node order, shape, label, edges and source order. Add just the optional `icon` name to the [parse model](protocol.md#flowchart-extension-requests). For example Barista becomes `{"id":"bar","label":"Barista","shape":"rect","fill":"#758785","icon":"coffee"}`. Omit the field for undecorated nodes. A database symbol leaves its step rectangular. The assigned fill and icon belong to the resting diagram. Future focus must restore both when it clears. Interaction, folding, animation and a UI switch are outside this work.

## Space and paint

- Compare with the same input stripped of icon statements. Increase each decorated box width by 44 units and leave its height alone. Preserve the size of every other step. Reflow as needed, retaining the FC052 spacing, canvas containment and FC053 connections to the outer shape. Each short Mix control is 96 units wide without a tile and 140 with one.
- Center the single visible label 22 units right of the decorated box center. Keep the 16-unit type, normal standalone weight and semibold theme weight, at least 16 units horizontal and 12 vertical padding and the existing centering tolerances. An undecorated label stays centered with no tile or reserved gap.
- In the existing node group draw the outline, then a translated `<g role="presentation">`, then the label. Center the 34 × 34 tile vertically, inset 12 from the left with at least 10 clear units before the label. Check at full size and 75% with one pixel tolerance on inset and vertical centering. Keep the same accessible diagram title and full labels in all exports. No alternative labels on decorations.
- Use one local rectangle at (0, 0) with corner radius 9 and no stroke, then one unfilled path. Use the exact `d` strings in the [reviewed outlines](../evaluation/lib/icons.mjs), 2-unit solid strokes with round caps and joins. Neither child has a transform. No markers, external references or scripts. Keep the existing safe SVG profile. The outlines were drawn here for this proposal with basic path commands. They include no third-party icon library, font or copied asset. Project licensing remains the owner’s decision. Product code must own its constants independently and never import the evaluator.
- Use tile `#dcf1e6` and ink `#185340` for standalone and light exports, `#2a4b42` and `#d6f9e4` for dark. The opaque tile keeps symbol contrast independent of the node fill. Preserve FC045 author fill and FC052 label colors. The example exercises a mid-tone fill. Arbitrary author colors can still reduce text contrast.

## Executable examples

The [cases](../fixtures/flowchart/cases.json) are authored here. Each positive input checks validation, ordered parsing, layout, rendering and fresh-process determinism. Compare all three export palettes with identical geometry. Pinned Mermaid 11.17.2 accepts the plain control and rejects the icon statements in the [observations](../reference/observations.json). The positive icon expectations are Asrai-specific.

| Case | What to inspect |
| --- | --- |
| `icons-cafe` | Full café from #195 with a cup on Barista and hat on Kitchen. Keep the straight Kiosk route and turns from Mobile app and to Barista. |
| `icons-services` | Full services graph with a database symbol on Database. Check the incoming turn from API gateway and the route to Backup. |
| `icons-repeat` | Of two Mix labels only the second gets a hat. The long accented order label retains its full text beside a cup. |
| `icons-off` | Same three nodes without declarations. The ID `icon` survives. Neither Mix has a gap. |
| `icons-fill` | The café handoff above, including the control that keeps the fill and removes both symbols. |

Reject the following with a structured first error at the one-based line and column shown. Name the unknown symbol or missing target in the message.

| Case | Failing statement | Code | Line, column |
| --- | --- | --- | --- |
| `icons-unknown` | `icon bar whisk` | `ASRAI_UNSUPPORTED` | 3, 10 |
| `icons-missing` | `icon absentDesk coffee` | `ASRAI_UNSUPPORTED` | 3, 6 |
| `icons-duplicate` | `icon bar chef` after a cup | `ASRAI_UNSUPPORTED` | 4, 6 |
| `icons-shape` | `icon bar coffee` on a diamond | `ASRAI_UNSUPPORTED` | 3, 6 |
| `icons-url` | `icon bar https://example.invalid/cup.svg` | `ASRAI_SYNTAX` | 3, 10 |
| `icons-markup` | `icon bar <svg/>` | `ASRAI_SYNTAX` | 3, 10 |

Run `npm run evaluate -- --capability FC054` after sealing. Include the accepted regressions. Use the live explorer for implementation review.

## Website impact

Decision: Extend a guide
Guide: Styling
Try: Distinguish Barista from Kitchen by icon and color, then remove the icons and check that the labels still tell the story.
