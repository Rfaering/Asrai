# Flowchart core v1

This specification defines the flowchart compatibility target for the milestone. The executable corpus is `fixtures/flowchart/cases.json`. `specs/capabilities.json` defines order, executable requirements and whether each specification is ready or deferred. `specs/accepted.json` records the capabilities accepted by merging their feature PR.

## Language boundary

The table describes the initial milestone. [Flowchart extensions](flowchart-extensions.md) define later, separately gated exceptions. In particular, FC042 and FC043 replace only their matching FC014 rejections at evaluation time. Check [accepted IDs](accepted.json) before relying on any extension.

| Included in this milestone | Deliberately deferred |
| --- | --- |
| `flowchart` and `graph`; TB/TD, BT, LR, RL | Other diagram families |
| ASCII identifiers matching `[A-Za-z_][A-Za-z0-9_]*` | Full Mermaid identifier grammar and ambiguous punctuation |
| Bare nodes, `A[label]`, `A(label)`, `A{label}` | Expanded shape syntax, icons, images, math |
| Plain labels and double-quoted Unicode labels | Markdown, HTML formatting, entity compatibility, multiline labels |
| `-->`, `---`, `-->|label|`, simple chains | Dotted/thick/cross/circle/bidirectional links, edge IDs and animations |
| Newline/semicolon separation, full-line `%%` comments | Inline comment corner cases and directives |
| Implicit endpoints, last explicit label wins, parallel/self edges | Click callbacks |
| Named nested subgraphs and node-to-node edges across their boundaries (FC014) | Edges attached to subgraph IDs, per-subgraph direction, collapse metadata, subgraph styling |
| Four layout directions; static accessible SVG | Other formats, CLI product, browser playground, animation |
| Four diagram-wide SVG palette overrides (FC015) | Other themes, arbitrary configuration and per-node styles |

TB and TD normalize to TB. A bare node's label is its identifier. Nodes have unique IDs; edges form a multiset, so parallel edges are retained. A plain reference to an existing node preserves its explicit label. The fixtures define observed examples; they do not imply support for every combination in Mermaid's larger grammar. When a new ambiguous case is found, discover and specify it before claiming it.

Asrai's public API is initially `execute(request)` at `src/index.mjs`, with the factory adapter described in `protocol.md`. It is intentionally narrower than Mermaid's DOM integration API. Exact SVG bytes, CSS, IDs, error wording and undocumented Mermaid object shapes are not compatibility obligations. Canonical graph semantics and acceptance/rejection within the stated subset are hard requirements. Incorrect syntax in the subset must produce structured diagnostics; valid-but-unsupported constructs should produce `ASRAI_UNSUPPORTED` diagnostics rather than silently dropping information. Unsupported coverage beyond the current cases requires new specification work.

## Named nested subgraphs (FC014)

Each `subgraph ID` or `subgraph ID [Label]` statement opens a group and the matching `end` closes it. The short form uses the ID as the label. IDs use the ASCII identifier rules and are unique across nodes and subgraphs. Bracketed labels are nonempty plain or double-quoted Unicode text on one line. The usual newline and semicolon separators and full-line comments apply. A group can contain supported node and edge statements, other groups, or both. It must contain at least one node, directly or through a descendant.

A node statement or an edge endpoint mentioned in a group claims membership in that group. If it is mentioned in both a group and a descendant, it belongs directly to the deepest group that mentions it. Mentions at diagram level leave this membership intact, including references before a group's declaration. Every edge retains its node IDs and normal edge semantics. Write a link between nodes in unrelated groups at diagram level or in a common ancestor. The diagram direction applies throughout.

A missing or unmatched `end` is a syntax error. Unsupported cases include empty groups, duplicate or colliding group IDs, node mentions in unrelated groups, edges to group IDs, and per-group direction statements. Existing node and edge label rules still apply. Group labels render as inert text under the same static SVG safety policy.

## Per-diagram SVG palette (FC015)

A flowchart may start with a frontmatter block. Opening and closing `---` delimiters start in column 1, with the opening delimiter on the first line. The graph header follows the closing delimiter. In the block, `config:` is the top-level key. Its children are `theme: base` and an optional `themeVariables:` mapping. Use two spaces per nesting level and LF or CRLF line endings. Keys at the same level can appear in either order. Blank lines and trailing spaces are permitted. When present, `themeVariables` contains one or more distinct keys from the table. Each value uses single or double quotes and contains `#` followed by six case-insensitive hexadecimal digits.

```text
---
config:
  theme: base
  themeVariables:
    primaryColor: "#E8F4F1"
    primaryBorderColor: "#246A60"
    primaryTextColor: "#143D37"
    lineColor: "#54736E"
---
flowchart LR
  issue[Issue] -->|Ready| review[Review] --> merged[Merged]
```

| Key | SVG paint | Asrai default |
| --- | --- | --- |
| `primaryColor` | Node shape fill | `#EFF6FF` |
| `primaryBorderColor` | Node shape stroke | `#31577D` |
| `primaryTextColor` | Node label fill | `#172B44` |
| `lineColor` | Directed and open edge path strokes and directed arrowhead fills | `#475569` |

Omitted keys use the same defaults as a diagram without frontmatter. Connector labels and subgraph titles keep `#172B44`, subgraph borders keep `#64748B`, and the canvas background stays white. The settings apply to the existing node shapes and links inside and outside subgraphs. The palette affects only SVG paint. Graph semantics, layout geometry, accessible text, and the static SVG allowlist remain the same for the same graph.

Use the first diagnostic to identify the offending key or value in the original one-based source coordinates. Return `ASRAI_UNSUPPORTED` for an unknown key or theme name. Return `ASRAI_SYNTAX` for a malformed block, invalid color, duplicate key, missing required `theme: base` entry, or missing delimiter. Point at the start of the value including its opening quote for an invalid color, the repeated key for a duplicate, the `config` key for a missing theme entry, and the opening delimiter for a missing closing delimiter. Graph diagnostics retain original source line numbers after the frontmatter.

The frontmatter contract is a bounded syntax for this palette configuration. Other YAML constructs and configuration settings are deferred.

## Observable output boundary

Layout must cover all semantic nodes and edges, use finite positive dimensions, fit nodes in the canvas, avoid node overlap, attach path endpoints, and obey direction for simple acyclic two-node cases. Cycles do not impose an impossible total ordering. These initial checks do not prove optimal routing or prevent every edge/node intersection; quality improvements need additional cases.

For FC014, layout gives every group a finite positive rectangle in the canvas. A group rectangle contains its direct nodes and child rectangles. Sibling rectangles are disjoint, and a group stays clear of nodes outside its ancestry. Paths remain attached to the endpoint nodes and may cross group boundaries.

SVG must be valid, static, accessible (`role="img"` and a title), contain visible text labels, and follow the small element/attribute allowlist in the evaluator. No HTML, embedded scripts, stylesheets, event handlers or external resources. The render result also carries the scene for geometric inspection. This is an intentional safe subset of SVG, not Mermaid's exact SVG structure.

For the hostile-label fixture, Mermaid exposes a sanitized model label (`<img src="x">`). Asrai instead preserves the original source label as inert, escaped SVG text. This is an explicit security boundary, excluded from exact semantic differential comparison; the fixture stores separate oracle and candidate expectations.

## Offset diamond attachments (FC051)

[Issue #184](https://github.com/Rfaering/Asrai/issues/184) extends the FC004, FC009 and FC010 checks. Keep the existing syntax and ordered graph. Test both ends of each edge in the layout, the scene returned by render and the SVG itself.

```text
flowchart LR
A --> B{OK?}
A --> B
```

In `diamond-parallel`, preserve two separate horizontal lanes. With a 96 × 48 diamond centered at (208, 40), lanes at y = 34 and 46 meet the left slopes at x = 172. Stopping at x = 160 leaves a visible gap. Moving both tips to the leftmost vertex loses a lane. Reject both results. Absolute placement may vary.

| Fixture | Input after the header | Required ports |
| --- | --- | --- |
| `diamond-parallel` · LR | `A --> B{OK?}` then `A --> B` | Two incoming ports on opposite sides of the horizontal centerline |
| `diamond-return` · TB | `X{Ready} --> Y{Done}` then `Y --> X` | Separate vertical lanes with outgoing and returning ports on both diamonds |
| `diamond-loop` · RL | `D{Retry} --> D` | Loop leaves and returns on the two lower slopes |
| `diamond-center` · BT | `P{Pass} --> Q` | Preserve the centered upward link from the top vertex |

Use the four side midpoints of the node box as the diamond vertices. For paired ports require offsets of at least two units on opposite sides of center. For non-loop links keep both endpoints aligned across the lane within 0.1 unit and use the side facing the other node. Allow 0.1 unit of drift for the centered control. These are Asrai geometry checks. Mermaid 11.17.2 provides acceptance, topology, shape and link observations for the [authored examples](../fixtures/flowchart/cases.json).

### Measuring attachment

The shared evaluator checks the outer contour using the expected shape and the reported box. A one-unit probe from each endpoint along the coordinate axes must cross between inside and outside. For rounded corners use radius 10, for stadium ends half the height, and for hexagons a 16-unit inset. Cylinder rims have vertical radius one eighth of the height. The document bottom passes through 90% height at both ends and the middle, with quadratic extrema at 80% and 100% at the quarters. Circles have equal axes. Rectangles, subroutine frames and group boundaries use the outside box.

Chromium also probes the actual drawn outline in diagram coordinates in 16 directions at radius one. Combine the filled geometry of a compound node so an inner cylinder rim or a subroutine bar cannot serve as its boundary. Apply these checks to existing flowchart regressions too. This tests endpoints only. General obstacle avoidance and route optimization remain separate.

### Website impact

Decision: Internal only\
Reason: Correct existing connector placement and review checks without introducing new authoring syntax or a new lesson. The website uses its own pinned revision.

## Compatibility and evidence

The hard gate is all checks for a selected capability, its dependencies, and every previously accepted capability. Generated semantic properties use seed 1729 and fresh process requests. The report records digests for candidate source and the trusted contract, plus reference provenance and execution environment. A separate reviewer evaluates the candidate. Merging the verified feature PR under the [risk and handoff policy](../docs/github-workflow.md#risk-and-handoff) records acceptance.

Explorer screenshots, node density, bend count and benchmark medians inform review. Acceptance checks measure semantic, geometry and SVG requirements. Benchmark timing includes process startup. The 3-second per-request execution limit and 2 MB combined-output bound are hard harness limits. Large graph/resource-stress targets require their own specification.
