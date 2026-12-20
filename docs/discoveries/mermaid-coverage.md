# Mermaid coverage

**Flowcharts** are the only diagram family with verified Asrai examples. Start with a solid arrow, then choose one change, such as a dotted stroke or a circle at the tip. Use a single row to start a [specification request](#take-one-gap-to-specification).

[Families](#diagram-families) · [Verified examples](#verified-flowchart-examples) · [Links](#links) · [Nodes and labels](#nodes-and-labels) · [Groups and styling](#groups-and-styling) · [Animation](#animation)

**Snapshot · 20 December 2026**

The [public Mermaid syntax index](https://mermaid.js.org/intro/) displayed **v13.0.0**. Its pages can change. Asrai [9fe39e1](https://github.com/Rfaering/Asrai/commit/9fe39e1611f721712dfa7f82d32ef7a546f8041e) separately [pins Mermaid 11.17.2](../../reference/package.json) for [reference observations](../../reference/observations.json). A feature in the current docs may be newer than that pin.

| Status | What the evidence tells you |
| --- | --- |
| Verified | The linked example passed its stated checks and is [accepted](../../specs/accepted.json). Other combinations and pixel matching are outside that claim. |
| Specified | A merged [executable specification](../../specs/capabilities.json) awaits acceptance. None at this snapshot. |
| Known gap | A specific example differs in a direct check, or the [flowchart scope](../../specs/flowchart-core.md#language-boundary) explicitly excludes the behavior. |
| Unassessed | No example-level comparison here. An entry in the index alone tells us nothing about runtime behavior. |

## Diagram families

These links cover the **Diagram syntax** entries in the public index, grouped for browsing. Only flowcharts appear in the accepted list.

| Mermaid documentation | Asrai evidence |
| --- | --- |
| [Flowchart](https://mermaid.js.org/syntax/flowchart.html) | Verified examples and individual gaps below |
| [Pie](https://mermaid.js.org/syntax/pie.html) | Known gap. [Discovery #49](https://github.com/Rfaering/Asrai/issues/49) observed two slices, Reviewed (3) and Pending (1), in Mermaid 11.17.2. Asrai has no pie specification. |
| [Sequence](https://mermaid.js.org/syntax/sequenceDiagram.html) · [Class](https://mermaid.js.org/syntax/classDiagram.html) · [State](https://mermaid.js.org/syntax/stateDiagram.html) · [Entity relationship](https://mermaid.js.org/syntax/entityRelationshipDiagram.html) · [Use case](https://mermaid.js.org/syntax/usecase.html) · [ZenUML](https://mermaid.js.org/syntax/zenuml.html) | Unassessed |
| [Architecture](https://mermaid.js.org/syntax/architecture.html) · [Block](https://mermaid.js.org/syntax/block.html) · [C4](https://mermaid.js.org/syntax/c4.html) · [Packet](https://mermaid.js.org/syntax/packet.html) · [Requirement](https://mermaid.js.org/syntax/requirementDiagram.html) · [GitGraph](https://mermaid.js.org/syntax/gitgraph.html) | Unassessed |
| [Agentflow](https://mermaid.js.org/syntax/agentflow.html) · [Event modeling](https://mermaid.js.org/syntax/eventmodeling.html) · [Gantt](https://mermaid.js.org/syntax/gantt.html) · [Kanban](https://mermaid.js.org/syntax/kanban.html) · [Swimlanes](https://mermaid.js.org/syntax/swimlanes.html) · [Timeline](https://mermaid.js.org/syntax/timeline.html) · [User journey](https://mermaid.js.org/syntax/userJourney.html) | Unassessed |
| [Quadrant](https://mermaid.js.org/syntax/quadrantChart.html) · [Radar](https://mermaid.js.org/syntax/radar.html) · [Sankey](https://mermaid.js.org/syntax/sankey.html) · [Treemap](https://mermaid.js.org/syntax/treemap.html) · [Venn](https://mermaid.js.org/syntax/venn.html) · [XY](https://mermaid.js.org/syntax/xyChart.html) | Unassessed |
| [Cynefin](https://mermaid.js.org/syntax/cynefin.html) · [Ishikawa](https://mermaid.js.org/syntax/ishikawa.html) · [Mindmaps](https://mermaid.js.org/syntax/mindmap.html) · [Wardley](https://mermaid.js.org/syntax/wardley.html) | Unassessed |
| [JSON & YAML (beta)](https://mermaid.js.org/syntax/json.html) · [Railroad](https://mermaid.js.org/syntax/railroad.html) · [TreeView](https://mermaid.js.org/syntax/treeView.html) | Unassessed |

## Verified flowchart examples

The [authored cases](../../fixtures/flowchart/cases.json) give complete inputs and expected results. The [independent acceptance run](https://github.com/Rfaering/Asrai/actions/runs/49727473094/job/153185486906) includes earlier regressions. Read each row at the level checked, from validation through rendering.

| Feature | Example or result | Evidence |
| --- | --- | --- |
| Header and direction | `flowchart TD` normalizes to TB. Also TB, BT, LR, RL and `graph LR`. | [FC001](https://github.com/Rfaering/Asrai/pull/19) · [FC003](https://github.com/Rfaering/Asrai/pull/22) |
| Syntax errors | `A -->` lacks a destination | [FC002 diagnostics](https://github.com/Rfaering/Asrai/pull/22) |
| Nodes and labels | `A[Start]`, `B(Next)`, `C{Choose}`, `A["Hej æøå 世界"]` | [FC004 parse](https://github.com/Rfaering/Asrai/pull/26) |
| Connections | `A --> B`, `A --- B`, implicit endpoints and pipe labels | [FC005 parse](https://github.com/Rfaering/Asrai/pull/28) |
| Statements | Newlines, semicolons and a full line starting with `%%` | [FC006 parse](../reviews/FC006/formatting-parse.png) |
| Repeated nodes and chains | `A[Old]` then `A[New]` keeps New in `A --> B --> C` | [FC007 parse](../reviews/FC007/redeclaration-chain-parse.png) |
| Layout | Attached paths in four directions, cycles, isolated nodes, self-links and parallel edges | [FC008](https://github.com/Rfaering/Asrai/pull/31) · [FC009](https://github.com/Rfaering/Asrai/pull/32) |
| Static SVG | `A[Start] -->\|yes\| B[Finish]` shows the label. Hostile input stays inert text. | [FC010 render](../reviews/FC010/edge-label-render.png) · [FC011](https://github.com/Rfaering/Asrai/pull/34) |
| Nested groups | Nodes in named subgraphs can link across boundaries | [FC014 render](../reviews/FC014/subgraph-nested-links-render.png) |
| Diagram colors | `theme: base` with four [palette overrides](../../specs/flowchart-core.md#per-diagram-svg-palette-fc015) | [FC015 render](../reviews/FC015/theme-full-render.png) |

[Repeatability](https://github.com/Rfaering/Asrai/pull/35) and [execution limits](https://github.com/Rfaering/Asrai/pull/44) check the engine across examples. They add no Mermaid syntax.

## Links

**Known gaps.** Put each example on its own line after `flowchart LR`. The [direct checks](#how-to-check-a-row) cover these inputs.

| Change to the solid arrow | Example |
| --- | --- |
| [Dotted arrow](https://mermaid.js.org/syntax/flowchart.html#dotted-link) | `A -.-> B` |
| [Thick arrow](https://mermaid.js.org/syntax/flowchart.html#thick-link) | `A ==> B` |
| Dotted line without a tip | `A -.- B` |
| Thick line without a tip | `A === B` |
| Label inside a solid arrow | `A -- yes --> B` |
| Label inside a dotted arrow | `A -. retry .-> B` |
| Label inside a thick arrow | `A == rush ==> B` |
| [Circle tip](https://mermaid.js.org/syntax/flowchart.html#circle-edge-example) | `A --o B` |
| [Cross tip](https://mermaid.js.org/syntax/flowchart.html#cross-edge-example) | `A --x B` |
| [Arrowheads at both ends](https://mermaid.js.org/syntax/flowchart.html#multi-directional-arrows) | `A <--> B` |
| [Longer minimum span](https://mermaid.js.org/syntax/flowchart.html#minimum-length-of-a-link) | `A ---> B` |
| [Invisible layout link](https://mermaid.js.org/syntax/flowchart.html#an-invisible-link) | `A ~~~ B` |
| [Two destinations in one statement](https://mermaid.js.org/syntax/flowchart.html#chaining-of-links) | `A --> B & C` |
| [Give an edge an ID](https://mermaid.js.org/syntax/flowchart.html#attaching-an-id-to-edges) | `A e1@--> B` |

## Nodes and labels

**Known gaps.** Each [shape](https://mermaid.js.org/syntax/flowchart.html#node-shapes) is a separate choice. For example, a circle needs a different outline and link attachment from a rounded box.

| Change | Example |
| --- | --- |
| Circle | `A((Stop))` |
| Cylinder | `A[(Orders)]` |
| Stadium | `A([Start])` |
| Subroutine | `A[[Review]]` |
| Hexagon | `A{{Setup}}` |
| [Document with a wavy bottom](https://mermaid.js.org/syntax/flowchart.html#document) | `A@{ shape: doc, label: "Invoice" }` |
| [Bold Markdown label](https://mermaid.js.org/syntax/flowchart.html#markdown-formatting) | ``A["`**Hot**`"]`` |

## Groups and styling

**Known gaps.** Read ↵ as a newline. In the first two rows, FC014 already tests that Asrai rejects the input. Supporting it would require revisiting that decision.

| Change | Example |
| --- | --- |
| [Arrow from a group](../reviews/FC014/subgraph-endpoint-validate.png) | `Box --> B ↵ subgraph Box ↵ A ↵ end` under `flowchart TB` |
| [Local direction](../reviews/FC014/subgraph-direction-validate.png) | `subgraph Box ↵ direction LR ↵ A --> B ↵ end` under `flowchart TB` |
| [Collapse one group](https://mermaid.js.org/syntax/flowchart.html#collapsible-subgraphs-v11-17-0) | `subgraph Box [Work] ↵ A --> B ↵ end ↵ Box@{ view: collapsed }` |
| [Fill one node](https://mermaid.js.org/syntax/flowchart.html#styling-a-node) | `A ↵ style A fill:#ffeecc` |
| [Color the first edge](https://mermaid.js.org/syntax/flowchart.html#styling-links) | `A --> B ↵ linkStyle 0 stroke:#cc0000` |
| [Apply a named class](https://mermaid.js.org/syntax/flowchart.html#classes) | `A ↵ classDef hot fill:#ffeecc ↵ class A hot` |

[Click callbacks](https://mermaid.js.org/syntax/flowchart.html#interaction) are a deliberate gap. The [static SVG contract](../../specs/flowchart-core.md#observable-output-boundary) excludes event handlers and external resources. [Edge curves](https://mermaid.js.org/syntax/flowchart.html#styling-line-curves) remain **unassessed** here.

## Animation

**Mermaid.** [Edge animation](https://mermaid.js.org/syntax/flowchart.html#animating-links) is a known gap. Try `A e1@--> B ↵ e1@{ animate: true }`. The [step sequence](https://mermaid.js.org/syntax/flowchart.html#step-by-step-flow-animation-v12-3-0) syntax, such as `e1@{ step: 1 }`, is **unassessed** here. The docs date it to v12.3.0, beyond the pin.

**Asrai only.** FC016–FC024 cover [timestamped frames](../../specs/protocol.md), [sequential handoffs](https://github.com/Rfaering/Asrai/pull/76) and [routed review loops](../../specs/animation-review-loop.md). Compare the [amber outbound lane at 1299 ms](../reviews/FC024/frame-adjacent-route-highlights-1299ms-renderFrame.png) with the [green return at 1300 ms](../reviews/FC024/frame-adjacent-route-highlights-1300ms-renderFrame.png). These verified frames provide no evidence for Mermaid animation syntax.

## Take one gap to specification

Pick **Dotted arrow** from [Links](#links). Keep the endpoints and direction fixed so the stroke is the only change.

```text
/asrai-spec Specify one unlabeled dotted arrow in this flowchart.
Keep the arrowhead at B and compare the stroke with A --> B.
Leave dotted lines without tips, labels and thick arrows for separate decisions.

flowchart LR
A -.-> B
```

The [capability registry](../../specs/capabilities.json) controls work order. Check for an existing specification or issue before splitting the example.

## How to check a row

From the snapshot above (Git tree `dd7f300ecae53c2dbde7d849726761ac4f941981` for `src/`), run `npm run reference:install`, `npm run reference:browser` and `npm run reference:verify` to check the existing corpus. The gap examples are separate discovery probes.

For each gap table input and the edge animation example, use the [reference browser](../../reference/browser.mjs) with [this configuration](../../reference/config.json) and Mermaid's public `parse` and `render` calls. Send the same source to [Asrai’s adapter](../../specs/protocol.md) using `parse`. Use `flowchart LR` unless indicated.

In Chromium 159.0.8154.6, Mermaid 11.17.2 parsed and rendered all 28 examples. Asrai returned `ASRAI_UNSUPPORTED` except for the Markdown label, where it kept the backticks and asterisks while Mermaid displayed **Hot**. For the handoff, Mermaid drew an arrowhead on both the solid and dotted paths. Only the dotted path had a nonzero dash pattern.

Reproduce the dotted arrow rejection in PowerShell with the following command.

```powershell
'{"protocolVersion":1,"operation":"parse","source":"flowchart LR\nA -.-> B"}' | node src/adapter.mjs
```
