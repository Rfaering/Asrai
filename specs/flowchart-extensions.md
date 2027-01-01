# Flowchart extensions

[Proposal #113](https://github.com/Rfaering/Asrai/issues/113) covers the 28 pinned examples in [Mermaid coverage](../docs/discoveries/mermaid-coverage.md). Each stroke increment covers an open and a directed form, giving 26 independently reviewable changes. [Accepted IDs](accepted.json) alone record shipped work. See the [registry](capabilities.json) for the selector order and the [pinned observations](../reference/observations.json) for comparison.

**Start with FC025.** Change the first link below from solid to dotted. Its tip must survive. Remove just the tip from the second dotted link. Neither change should affect the last two links.

```text
flowchart LR
A -.-> B
B -.- C
C --> D
D --- E
```

The first two canonical edges carry `stroke: "dotted"`, with `directed` true then false. In the SVG, inspect the path pattern and its marker separately. Reject a missing destination on line 2 in `dotted-invalid`. Run `npm run evaluate -- --capability FC025` from the sealed checkout. A feature must also pass the accepted regressions.

## Reading the contracts

Use the [flowchart cases](../fixtures/flowchart/cases.json) by the names below. Each issue includes the complete inputs. The first example is from the study. A second example varies the names, attaches a route or adds an unaffected control. The separate `-invalid` example requires the given first diagnostic code and line plus the standard positive column, severity and message. A line ending in a missing delimiter or operand points to that line. For a missing `end`, report the last statement. The [discovery notes](../docs/discoveries/flowchart-extensions.md) identify deliberate differences from the pin.

- Start with `flowchart LR`, except the two vertical group examples. Read ↵ as a line break. Use existing ASCII identifiers and full statement boundaries. Preserve the [core language](flowchart-core.md), inert label policy and [protocol](protocol.md) outside the explicitly extended forms.
- `validate` accepts the positive inputs without diagnostics. `parse` returns the exact `graph` in first mention order with edges in source order. The new optional properties appear only when used. Keep the existing source, target, label and directed fields. Resolve node names once. Keep independent facts such as stroke and tip separate.
- `layout` and `render` use the graph or its explicit `projection` for visible geometry. Keep finite bounds, nonoverlap, group containment, edge multiplicity and attached endpoints. The SVG must agree with the scene and have visible, fitting text and an accessible title. Use the existing node, edge and group attributes. Draw paths in authored order. Use the default palette and normal text weight 400 unless overridden. Keep the opaque white canvas behind all artwork. The stroke controls use unscaled paths and node outlines. Keep each marker and its reference point within its viewport. Controls measure computed paint in Chromium.
- The examples specify small positive forms and selected rejections. Unsupported combinations remain outside each increment. Preserve accepted features when adding a neighbor. No general CSS, embedded HTML, script, arbitrary metadata, alternate diagram family, integration or inspector is authorized.
- The [registry](capabilities.json) sets delivery order independently of the order of these examples. Follow [the workflow](../docs/github-workflow.md) for a separate engine PR per issue, developer tests, trusted evaluation and explorer evidence. Each website record is a planning decision. Reconcile delivery before feature handoff, independently of acceptance.

[Stroke and direction](#stroke-and-direction) · [Node outlines](#node-outlines) · [Labels and tips](#labels-and-tips) · [Ordering and branching](#ordering-and-branching) · [Group boundaries](#group-boundaries) · [Paint and text](#paint-and-text) · [Named edges and motion](#named-edges-and-motion)

## Static visual work

The [owner's examples](https://github.com/Rfaering/Asrai/issues/195) start with ordinary flowcharts. The [node contract](node-legibility.md) measures the boxes and labels. The [connector contract](connector-routing.md) follows the paths through those same inputs.

| Priority | Issue | Review question |
| --- | --- | --- |
| 41 | [FC052 · Nodes](https://github.com/Rfaering/Asrai/issues/197) | In both automatic layouts, can a longer Order desk label fit without clipping, overlap or loss of the decision outline? Preserve FC010 and FC051. |
| 42 | [FC053 · Connectors](https://github.com/Rfaering/Asrai/issues/198) | After FC052, does Kiosk → Order desk → Kitchen stay straight while the path from Mobile app turns smoothly? Check both ends against the outline as in FC051. |
| 43 | [FC045 · One fill](https://github.com/Rfaering/Asrai/issues/134) | After FC053, compare Barista with Kitchen. Does changing one fill preserve the other nodes, labels and routes? |
| 44 | [FC054 · Optional icons](https://github.com/Rfaering/Asrai/issues/199) | Can a reader distinguish Barista from Kitchen with [small tinted icons](node-icons.md) and still follow both paths with the icons removed? |

FC051, FC052, FC053, FC045, FC054, [FC055 · Hover and keyboard focus](quiet-focus.md), [FC056 · Pin a node](pinned-flow.md), [FC057 · Trace from a pinned node](trace.md) and [FC058 · Compare paths](paths.md) are accepted. Graph positions already distinguish parallel lanes. FC049 can stay deferred.

The [Fold proposal](fold.md) reuses two existing contracts in [#195](https://github.com/Rfaering/Asrai/issues/195) order. The first two rows use scheduling constraints so their standalone evaluations remain unchanged.

| Priority | Issue | Wait for |
| --- | --- | --- |
| 60 | [FC042 · Group endpoint](https://github.com/Rfaering/Asrai/issues/131) | FC014 and delivery of FC058 |
| 61 | [FC044 · Isolated collapse](https://github.com/Rfaering/Asrai/issues/133) | FC014 and delivery of FC042 |
| 62 | [FC059 · Fold a connected group](https://github.com/Rfaering/Asrai/issues/204) | Acceptance of FC042, FC044 and FC058 |

Only the first row becomes eligible when the proposal merges. See the [queue preview](../docs/github-workflow.md#engine-queue). Other deferred work stays outside automatic selection.

## Stroke and direction

A path with no tip has no marker. Use a dark filled triangular arrow in a local marker at the destination for a directed path. Use 1.5 units and dash array `2 3` for dotted, 3.5 and no dash array for thick, 1.5 and no dash array for solid. A visible gap and unchanged weight distinguish dots from a thick stroke. The exact widths here are Asrai choices.

### FC025

**[Draw dotted lines with and without an arrowhead](https://github.com/Rfaering/Asrai/issues/114)** · Requires FC010

Show a tentative route without changing which end is directed. Both forms use the same dotted stroke. Keep the solid control solid and the open end empty. Use stroke `dotted` on both links. Require visible gaps, normal weight and exactly one arrow across the two forms.

``A -.-> B`` and ``A -.- B`` · See `dotted`, `dotted-open`, `dotted-control`.

Reject ``A -.->`` with `ASRAI_SYNTAX` on line 2. Keep stroke independent from tip so FC034 can add text. Exclude labeled links and longer spans.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Make the optional trip to the oven dotted, then remove only its arrowhead.

### FC026

**[Draw thick lines with and without an arrowhead](https://github.com/Rfaering/Asrai/issues/115)** · Requires FC010

Emphasize a route without inventing direction. Both forms widen the stroke, with only the arrow form carrying a tip. Use stroke `thick` on both links. Require a solid, visibly wider line and exactly one arrow across the two forms.

``A ==> B`` and ``A === B`` · See `thick`, `thick-open`, `thick-control`.

Reject ``A ==>`` with `ASRAI_SYNTAX` on line 2. Leave dash patterns and label parsing alone. FC035 adds the inline label.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Emphasize the main route to the oven, then compare the same thick line without a tip.

## Node outlines

One visible outline bears `data-node-shape="true"`. Use unscaled local geometry, no transforms on children of a compound outline. Keep text inside the shape, attach the outgoing edge at the right center in the LR control and preserve the ordinary destination rectangle. Use the following measurable primitives.

| Shape | Outline |
| --- | --- |
| Circle | A filled, stroked circle |
| Cylinder | A group with a closed body path with curved bottom and a full-width ellipse on top, between one tenth and half the height |
| Stadium | A wide rectangle with both radii equal to half its height |
| Subroutine | A group with a rectangle followed by two full-height inset lines, one in each outer third |
| Hexagon | Six clockwise polygon vertices, points at the side centers and two vertices on each horizontal edge |
| Document | A closed path with flat top, straight sides and a wave along the bottom. For a 100 × 60 box, try `M0 0 H100 V54 Q75 66 50 54 Q25 42 0 54 Z`. At 92% height one quarter point is inside and the other outside. |

Document syntax takes the literal keys in the shown order and one plain, double-quoted, single-line label. This deliberately leaves other metadata to separate decisions.

### FC027

**[Draw a circular node](https://github.com/Rfaering/Asrai/issues/116)** · Requires FC010

A stop should look round even for a long label. Center text in a true circle with equal axes. Use shape `circle` with equal radii. Attach the outgoing path at the rightmost point.

``A((Stop))`` · See `circle`, `circle-attached`.

Reject ``A((Stop)`` with `ASRAI_SYNTAX` on line 2. Reuse existing IDs and boundary routing. Keep stadiums, double circles and named aliases separate.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Mark the end of baking with a circle.

### FC028

**[Draw a cylinder node](https://github.com/Rfaering/Asrai/issues/117)** · Requires FC010

Represent storage with an elliptical lid and a curved base. Keep the label clear of both rims. Use shape `cylinder` with a visible elliptical top and curved base.

``A[(Orders)]`` · See `cylinder`, `cylinder-attached`.

Reject ``A[(Orders]`` with `ASRAI_SYNTAX` on line 2. Preserve one semantic node and attach at its side. Leave generic named shapes and stacked disks out.

#### Website impact

Decision: Extend a guide\
Guide: Grouping\
Try: Show the order book as a cylinder.

### FC029

**[Draw a stadium node](https://github.com/Rfaering/Asrai/issues/118)** · Requires FC010

Distinguish a terminator from ordinary rounded rectangles with semicircular ends and straight sides. Use shape `stadium` with radius half the height and width greater than height.

``A([Start])`` · See `stadium`, `stadium-attached`.

Reject ``A([Start)`` with `ASRAI_SYNTAX` on line 2. Preserve rounded corners on existing nodes. Exclude circle aliases and other orientations.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Give the first cake step a pill outline.

### FC030

**[Draw a subroutine node](https://github.com/Rfaering/Asrai/issues/119)** · Requires FC010

Show a reusable task as a box with two inset vertical bars and space for its text. Use shape `subroutine` with two vertical inset rules.

``A[[Review]]`` · See `subroutine`, `subroutine-attached`.

Reject ``A[[Review]`` with `ASRAI_SYNTAX` on line 2. Keep one node and one outline for routing. No expansion into a nested graph or task execution.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Show the separate frosting recipe as a reusable step.

### FC031

**[Draw a hexagon node](https://github.com/Rfaering/Asrai/issues/120)** · Requires FC010

Identify preparation with six corners and opposing points. Keep the existing diamond distinct. Use shape `hexagon` with horizontal top and bottom and pointed sides.

``A{{Setup}}`` · See `hexagon`, `hexagon-attached`.

Reject ``A{{Setup}`` with `ASRAI_SYNTAX` on line 2. Keep the full label and side attachment. No other polygon grammar or aliases.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Put oven preparation inside a hexagon.

### FC032

**[Draw a named document node](https://github.com/Rfaering/Asrai/issues/121)** · Requires FC010

Show an invoice with a flat top and wavy lower edge. Preserve its quoted label as inert text. Use shape `doc` with an observable wave, labeled Invoice.

``A@{ shape: doc, label: "Invoice" }`` · See `document`, `document-attached`.

Reject ``A@{ shape: doc, label: "Invoice"`` with `ASRAI_SYNTAX` on line 2. Recognize only this doc and label form. Do not treat metadata as arbitrary YAML or consume later edge metadata.

#### Website impact

Decision: Extend a guide\
Guide: Grouping\
Try: Show the printed receipt as a document.

## Labels and tips

Use one unquoted word between matched delimiters for inline text. Trim separating spaces. Keep one visible edge label and no extra nodes. Each nonstandard tip is a local marker with a positive viewport. A circle marker contains one filled circle. A cross uses two visible diagonal lines on the same bounds. A triangle points right in marker coordinates with a filled base on the left. Orient it automatically. For a start arrow use `auto-start-reverse`. The two-ended link retains one directed edge.

### FC033

**[Read a label inside a solid arrow](https://github.com/Rfaering/Asrai/issues/122)** · Requires FC010

Use the same directed edge and visible text as the existing pipe label. Keep words out of the endpoint list. Keep the single label `yes` or `pass`, with a solid arrow.

``A -- yes --> B`` · See `inline-solid`, `inline-solid-variant`.

Reject ``A -- yes -->`` with `ASRAI_SYNTAX` on line 2. Preserve pipe syntax. Dotted and thick variants build on this delimiter rule separately.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Write the yes answer between dashes on the cake decision.

### FC034

**[Read a label inside a dotted arrow](https://github.com/Rfaering/Asrai/issues/123)** · Requires FC025 and FC033

Keep the tentative route dotted when its reason appears in the gap. Preserve direction and exact label. Keep `retry` or `wait` on a dotted arrow.

``A -. retry .-> B`` · See `inline-dotted`, `inline-dotted-variant`.

Reject ``A -. retry .->`` with `ASRAI_SYNTAX` on line 2. Combine FC025 with inline text. No open-line labels or mixed delimiters.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Label the dotted route retry.

### FC035

**[Read a label inside a thick arrow](https://github.com/Rfaering/Asrai/issues/124)** · Requires FC026 and FC033

Keep an urgent route thick when text is added. Show the label once on the correct connection. Keep `rush` or `now` on a thick arrow.

``A == rush ==> B`` · See `inline-thick`, `inline-thick-variant`.

Reject ``A == rush ==>`` with `ASRAI_SYNTAX` on line 2. Combine FC026 with inline text. Preserve solid arrows and exclude open-line labels.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Label an emphasized route rush.

### FC036

**[End a link with a circle](https://github.com/Rfaering/Asrai/issues/125)** · Requires FC010

Show a round destination marker on a solid link. The letter o belongs to the operator. Set `endTip` to `circle` and paint a round marker instead of a triangle.

``A --o B`` · See `circle-tip`, `circle-tip-control`.

Reject ``A --o`` with `ASRAI_SYNTAX` on line 2. Keep endpoint IDs intact and open lines bare. Exclude two circles and cross combinations.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Use a round tip for a cake waiting for approval.

### FC037

**[End a link with a cross](https://github.com/Rfaering/Asrai/issues/126)** · Requires FC010

Mark a blocked destination with two intersecting diagonals. Keep the x out of the destination ID. Set `endTip` to `cross` and paint both diagonals.

``A --x B`` · See `cross-tip`, `cross-tip-control`.

Reject ``A --x`` with `ASRAI_SYNTAX` on line 2. Keep the tip separate from line weight. No paired crosses or mixed tips.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: End a rejected cake route with a cross.

### FC038

**[Draw arrowheads at both ends of one link](https://github.com/Rfaering/Asrai/issues/127)** · Requires FC010

A two-way relationship is one authored edge with two outward tips. Preserve source order for later indexing. Set `startTip` to `arrow` on one directed edge. Require both end and reversed start markers.

``A <--> B`` · See `both-tips`, `both-tips-control`.

Reject ``A <-->`` with `ASRAI_SYNTAX` on line 2. Keep reciprocal pairs as two distinct paths. No mixed tips or extra movement semantics. Future guide delivery must scope both marker references per preview.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Show a two-way exchange between baker and decorator.

## Ordering and branching

The long span is a lower bound. Compare the horizontal gap between A's right and B's left against the same source with a regular arrow. The control must have a positive gap. In the fork B must also sit farther right than C. For the hidden constraint retain both nodes with a positive horizontal gap. The other route in the control remains visible. Fan-out is equivalent to two statements in the stated order, including when the destination IDs sort the other way.

### FC039

**[Reserve a longer minimum span for one link](https://github.com/Rfaering/Asrai/issues/128)** · Requires FC010

Give one extra dash a measurable effect on separation. Keep a single solid arrow across the extra space. Set `minSpan` to 2. Require at least 24 extra horizontal units against the same graph with a regular arrow.

``A ---> B`` · See `long-span`, `long-span-control`.

Reject ``A --->`` with `ASRAI_SYNTAX` on line 2. Do not synthesize semantic spacer nodes. No general rank solver, arbitrary lengths or longer label forms.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Stretch the wait between baking and checking the cake.

### FC040

**[Use an invisible link to order nodes](https://github.com/Rfaering/Asrai/issues/129)** · Requires FC010

Keep two steps ordered without drawing a connection. Preserve the constraint in parse output only. Set `invisible: true` on an open constraint. Omit that path from scene and SVG. Place B to the right of A.

``A ~~~ B`` · See `invisible`, `invisible-control`.

Reject ``A ~~~`` with `ASRAI_SYNTAX` on line 2. Keep visible open lines distinct. Exclude invisible tips, text and general layout hints.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Position the serving step after cooling without drawing a line.

### FC041

**[Expand two destinations in source order](https://github.com/Rfaering/Asrai/issues/130)** · Requires FC010

Express two choices with one source. Preserve two directed edges and written order for future styling. Emit A→B then A→C. The second fixture deliberately puts Z before Y.

``A --> B & C`` · See `fan-out`, `fan-out-order`.

Reject ``A --> B &`` with `ASRAI_SYNTAX` on line 2. Keep ordinary chains and parallel edges. No multiple sources or general Cartesian expansion.

#### Website impact

Decision: Extend a guide\
Guide: Decisions\
Try: Split one cake check into two outcomes on a single line.

## Group boundaries

FC014 remains authoritative for nested membership and unrelated errors. Its two rejection cases run unchanged until the corresponding successor is selected or accepted. FC042 replaces `subgraph-endpoint` with `group-edge`. FC043 replaces `subgraph-direction` with `group-direction`. Each uses the identical source with positive validation, ordered parsing, layout and SVG checks. The explorer shows the full proposed scope. Rejection cases for incomplete declarations and bad directions remain separate.

In FC042 a forward group reference resolves to the frame, never a placeholder node. Group ID and member IDs remain disjoint. In FC043 the override is first inside one isolated group. The vertical control pair remains outside it. In FC044 keep the full parse tree, but project the entire standalone group to one titled rectangle. The pin's decorative ellipsis is outside this increment.

### FC042

**[Attach an outgoing arrow to a group boundary](https://github.com/Rfaering/Asrai/issues/131)** · Requires FC014

Expose a station as the source, preserving the member and attaching the route to the outer frame. Set `groupSource: true`. Keep the group out of the node list and start the path at the group frame.

``Box --> B ↵ subgraph Box ↵ A ↵ end`` · See `group-edge`, `group-edge-variant`.

Reject ``Box --> B ↵ subgraph Box ↵ A`` with `ASRAI_SYNTAX` on line 4. Replace only the FC014 endpoint rejection. Exclude incoming group targets, group pairs and collapse combinations.

#### Website impact

Decision: Extend a guide\
Guide: Grouping\
Try: Connect the entire counter station to pickup.

### FC043

**[Lay out an isolated group left to right](https://github.com/Rfaering/Asrai/issues/132)** · Requires FC014

Read a pair across the page inside a vertical diagram. Preserve the outer TB direction and the group boundary. Set group `direction` to LR. Place members left to right and the outside pair top to bottom.

``subgraph Box ↵ direction LR ↵ A --> B ↵ end`` · See `group-direction`, `group-direction-outer`.

Reject ``subgraph Box ↵ direction ZZ ↵ A --> B ↵ end`` with `ASRAI_SYNTAX` on line 3. Replace only the FC014 local direction rejection. No nested overrides or cross-boundary direction rules.

#### Website impact

Decision: Extend a guide\
Guide: Grouping\
Try: Arrange the kitchen stations side by side inside a vertical order.

### FC044

**[Collapse a group into one labeled node](https://github.com/Rfaering/Asrai/issues/133)** · Requires FC014

Show a compact station while preserving editable membership and the internal link in the parsed graph. Set `collapsed: true` on the parsed group. Show one rectangle with the group ID and title. Hide members and their internal link.

``subgraph Box [Work] ↵ A --> B ↵ end ↵ Box@{ view: collapsed }`` · See `collapse`, `collapse-variant`.

Reject ``subgraph Box [Work] ↵ A --> B ↵ end ↵ Box@{ view: collapsed`` with `ASRAI_SYNTAX` on line 5. Project an isolated group only. No nested collapse, edge redirection or interactive expansion.

#### Website impact

Decision: Extend a guide\
Guide: Grouping\
Try: Fold two kitchen tasks into a single station labeled Work.

## Paint and text

A color is a literal six-digit hex value. Resolve a declaration after its target, attach the lowercase hex value to that target in the model and emit static paint. Keep normal border and text colors. A class has one fill definition and explicit assignments, one per line. Bold means exactly one complete span in the quoted form shown below. Emit its contents as inert text. Unrelated Markdown and HTML are outside this contract.

### FC045

**[Set one node fill](https://github.com/Rfaering/Asrai/issues/134)** · Requires FC015

Emphasize just the selected step over the default fill. Preserve label, border and unrelated nodes. Set `fill` to the lowercase hex value on the selected node. Check its computed fill against an untinted neighbor.

``A ↵ style A fill:#ffeecc`` · See `node-fill`, `node-fill-control`.

Reject ``A ↵ style A fill:#gggggg`` with `ASRAI_SYNTAX` on line 3. Accept only an opaque six-digit fill. No CSS passthrough, cascade or palette combinations.

#### Website impact

Decision: Extend a guide\
Guide: Styling\
Try: Tint the mixing step without changing the sale.

### FC046

**[Color a link by its zero-based index](https://github.com/Rfaering/Asrai/issues/135)** · Requires FC015

Color the path and its arrowhead together by authored position. Keep the unselected connection at its default color. Set `color` only on the indexed edge. Index 1 selects A→C after Z→B in the second example.

``A --> B ↵ linkStyle 0 stroke:#cc0000`` · See `edge-stroke`, `edge-stroke-control`.

Reject ``A --> B ↵ linkStyle 1 stroke:#cc0000`` with `ASRAI_SYNTAX` on line 3. Keep order stable for later ID lookup. No lists, default selector, CSS or combined overrides.

#### Website impact

Decision: Extend a guide\
Guide: Styling\
Try: Color the second lemonade route red without recoloring the first.

### FC047

**[Apply a named fill class](https://github.com/Rfaering/Asrai/issues/136)** · Requires FC045

Give a reusable name to a safe fill. Resolve it onto the selected nodes and leave other nodes untouched. Resolve the class to `fill`. The second example paints X and Z and leaves Y alone.

``A ↵ classDef hot fill:#ffeecc ↵ class A hot`` · See `fill-class`, `fill-class-control`.

Reject ``A ↵ classDef hot fill:#ffeecc ↵ class A missing`` with `ASRAI_UNSUPPORTED` on line 4. Reuse FC045 paint semantics. No CSS injection, shorthand, inheritance or precedence rules.

#### Website impact

Decision: Extend a guide\
Guide: Styling\
Try: Give two preparation steps the same warm fill with one named class.

### FC048

**[Show a whole Markdown label in bold](https://github.com/Rfaering/Asrai/issues/137)** · Requires FC011

Render the word in bold and omit delimiters from the canonical text. Preserve plain labels and escaping. Set `bold: true` on Hot or Cold and use visible weight 700. Plain Cold stays normal.

``A["`**Hot**`"]`` · See `bold`, `bold-control`.

Reject ``A["`**Hot**`"`` with `ASRAI_SYNTAX` on line 2. Limit recognition to a complete bold span inside a quoted backtick label. No HTML, mixed runs or general Markdown.

#### Website impact

Decision: Extend a guide\
Guide: Styling\
Try: Make Hot bold and compare it with a plain label.

## Named edges and motion

The [moving-dash proposal](https://github.com/Rfaering/Asrai/issues/139) is superseded. The FC050 examples, observations, frame samples and original guide idea below remain for comparison only. Accepting edge names cannot release FC050 or request a guide. FC049 remains independently useful for distinguishing parallel links.

Bind one unique ASCII edge name to a solid directed link, then resolve one trailing `animate: true` statement by that ID. A bare ID has no visible effect. Preserve the unselected path, arrowheads, label, title, scene and route throughout motion.

Use [frame samples](../fixtures/animation/cases.json) with **ordinary flowchart source**. `render` shows phase zero. `renderFrame` receives the same source and a nonnegative integer timestamp. Set the selected path's dash array to `9 5` and its offset to `900 × (1 − (timestampMs mod 20000) / 20000)` in SVG units. Only this inert presentation attribute changes. At 0, 100, 200 and 20000 ms expect 900, 895.5, 891 and 900. Repeat the 100 ms request after wrap. Response bytes must repeat exactly, including at the period boundary. No timer, animation element, stylesheet, callback or event handler belongs in the SVG. Keep `animated-flowchart` and its authored handoffs separate. No v12 step sequences.

### FC049

**[Identify a directed edge by name](https://github.com/Rfaering/Asrai/issues/138)** · Requires FC010

Bind a stable authored ID to one directed edge, including between parallel endpoints. Keep anonymous edges anonymous. Keep edge `id` equal to e1. Only the second of the parallel arrows carries lane in the control.

``A e1@--> B`` · See `edge-id`, `edge-id-parallel`.

Reject ``A e1@--> B ↵ B e1@--> C`` with `ASRAI_UNSUPPORTED` on line 3. Preserve ordering for FC050. No metadata, movement, styling by ID or global generated IDs.

#### Website impact

Decision: Internal only\
Reason: The edge identifier changes the model without changing the picture. FC050 demonstrates the authored name in use.

### FC050

**[Sample moving dashes on one named edge](https://github.com/Rfaering/Asrai/issues/139)** · Requires FC049 and FC016

Move the dash pattern only on the referenced link. Keep endpoints and the second route still, with deterministic seeking. Set `animate: true` on the named edge. Sample the 9/5 dash cycle at 0, 100, 200 and 20000 ms and repeat a seek. Keep the unselected arrow solid.

``A e1@--> B ↵ e1@{ animate: true }`` · See `edge-motion`, `edge-motion-control`.

Reject ``A e1@--> B ↵ other@{ animate: true }`` with `ASRAI_UNSUPPORTED` on line 3. Use the existing timestamp API. Exclude Asrai storyboard composition, live SVG scripting, speed options and later step syntax.

#### Website impact

Decision: Extend a guide\
Guide: Animation\
Try: Scrub a dashed route to Depot while the onward route stays still.
