# Candidate protocol v1

The candidate is a Node ESM entry point, default `src/adapter.mjs`. It reads one UTF-8 JSON document from stdin and writes exactly one JSON document to stdout, then exits 0. Put debug logs on stderr. Each request runs in a fresh process with fixed TZ, locale and seed, a small environment, a 3-second wall limit, a combined 2 MB stdout/stderr bound and Node filesystem permissions limited to the candidate source directory. Child process creation, native addons, workers and filesystem writes are not granted. This is an engineering guardrail, not a hostile-code sandbox.

```json
{"protocolVersion":1,"operation":"validate","source":"flowchart LR\nA"}
```

`operation` is `validate`, `parse`, `layout` or `render`. A capability that has yet to be implemented can return `{ "status": "unimplemented", "code": "ASRAI_NOT_IMPLEMENTED" }`. This response fails any selected expectation.

## Optional viewer preview

[FC055](quiet-focus.md) proposes a separate v1 operation for replaying a bounded browser input history on one source. This example focuses the first node.

```json
{"protocolVersion":1,"operation":"preview","source":"flowchart LR\nbar[Barista] --> food[Kitchen]\nstyle bar fill:#758785\nicon bar coffee\nicon food chef","colorScheme":"light","reducedMotion":false,"events":[{"type":"focus","id":"bar"}]}
```

Use a light or dark render context, a Boolean motion preference and a chronological list of events. Each entry has a `type` of `pointerenter`, `pointerleave`, `focus` or `blur` and an existing node `id`, or just `{"type":"escape"}`. Replay from rest on every request. An empty list gives the initial view. Only valid event streams on the specified examples are in scope.

Return `status: "ok"`, the unchanged render `scene`, an inert snapshot string `svg` and `targets`, an array of node IDs in first mention order. Identical active views across input methods and motion preferences must give identical results. Keep this operation separate from static rendering and time sampling.

## Pinned viewer sample

[FC056](pinned-flow.md) uses `previewPin` on the same adapter. This separate operation lets a quiet-only engine report `unimplemented` before it receives unfamiliar events. Use the same response and ordered input as `preview`, including existing hover, focus and Escape events. The additional events are `click`, `tap` and `enter` with a node ID, and `canvas` without one. One physical activation contributes one such event. In the explorer this remains the Preview phase.

```json
{"protocolVersion":1,"operation":"previewPin","source":"flowchart LR\nbar[Barista] --> food[Kitchen]","colorScheme":"light","reducedMotion":false,"events":[{"type":"focus","id":"bar"},{"type":"enter","id":"bar"}],"elapsedMs":800}
```

The orange pulse is halfway along the connector. `elapsedMs` is a nonnegative integer in milliseconds since the current pin began. Hover and focus do not reset it. Ignore it with no pin or reduced motion. Each request starts from rest and contains the full valid event sequence. Keep source time and viewer time separate. No animation document or new model field is involved.

## Trace sample

[FC057](trace.md) uses `previewTrace` in the same Preview phase. Use the fields and full event history of `previewPin`. Begin in Focus. Add a view command with `type` set to `view` and `direction` set to `focus`, `upstream`, `downstream` or `both`. Entering Trace sends `both`. The command changes the view without changing the pin or its clock. Clearing a pin preserves the view.

```json
{"protocolVersion":1,"operation":"previewTrace","source":"flowchart LR\ns[Start] --> a[Check] --> b[Retry] --> a\nb --> t[Done]\nb --> t\ns --> t\ni[Idle]","colorScheme":"light","reducedMotion":false,"events":[{"type":"click","id":"a"},{"type":"view","direction":"both"}],"elapsedMs":800}
```

Return the same `status`, `scene`, `svg` and ordered `targets` as for a pin sample, with the drawing painted for the current view. Include one additional field, `trace`. Its value is `null` in Focus or without a pin. Otherwise its value for the example is

```json
{"anchor":"a","direction":"both","nodes":["s","b","t"],"edges":[0,1,2,3,4]}
```

List unique other node IDs in model order and zero-based edge indices in model order. The count is the length of `nodes`. The two Retry → Done arrows occupy indices 3 and 4. The shortcut at index 5 stays dim. At 800 ms five pulses sit halfway along their respective paths, in that same order. Keep the lists with reduced motion and during the hold. A pinned isolated step has two empty lists. Switching to Focus restores the immediate pin sample. The existing `preview`, `previewPin` and static operations keep their contracts.

## Path comparison sample

[FC058](paths.md) proposes `previewPaths` in the same Preview phase. Use the fields and event history of `previewTrace`. Start in Focus. After pinning and switching to Trace, send `{"type":"paths"}` to choose an endpoint. Reuse pointer entry and leave, focus and blur for quiet previews. Click, tap or Enter on another node locks it. With a complete nonempty answer, send `{"type":"route","selected":2}` for the second path or use `null` for All.

```json
{"protocolVersion":1,"operation":"previewPaths","source":"flowchart LR\ns[Start] --> a[Check] --> b[Retry] --> a\nb --> t[Done]\nb --> t\ns --> t\ni[Idle]","colorScheme":"light","reducedMotion":false,"events":[{"type":"click","id":"a"},{"type":"view","direction":"both"},{"type":"paths"},{"type":"enter","id":"t"},{"type":"route","selected":2}],"elapsedMs":800}
```

Outside comparison return the Trace response plus `paths: null`. Inside it keep `status: "ok"`, the same scene and targets, the painted inert SVG and `trace: null`. The sample above has this value in `paths`.

```json
{"anchor":"a","endpoint":"t","locked":true,"routes":[[1,3],[1,4]],"selected":2}
```

Each route lists zero-based edge positions in **travel order**. The selected number is one-based. Route 2 paints only edges 1 and 4. All paints 1, 3 and 4. Both choices keep both routes in the answer. Count routes by list length and hops by each inner length. A quiet preview supplies the same lists with `locked: false` and `selected: null`. Before preview and after leaving, the waiting state has the anchor, `endpoint: null`, `locked: false`, `routes: []` and `selected: null`.

With an endpoint, `routes: []` means no directed path and `routes: null` means more than 16. Both keep `selected: null`. Escape while choosing or locked restores the previous Trace response with the same pin and direction at the supplied time. Escape again or a canvas activation clears to rest. No new commands are sent to the older operations.

## Fold sample

[FC059](fold.md) proposes `previewFold` in the Preview phase. Use the same input fields, clock and event history as `previewPaths`. Start fully expanded. The following example repeats the café's Kitchen choice on a smaller graph.

```json
{"protocolVersion":1,"operation":"previewFold","source":"flowchart LR\ndesk[Order desk] --> bar[Barista] --> pack[Pack order] --> pickup[Pickup]\ndesk --> food[Kitchen] --> pack\nsubgraph Prep\nbar\nfood\npack\nend","colorScheme":"light","reducedMotion":false,"events":[{"type":"click","id":"desk"},{"type":"view","direction":"both"},{"type":"paths"},{"type":"enter","id":"pickup"},{"type":"route","selected":2},{"type":"fold","id":"Prep"}],"elapsedMs":800}
```

Use `fold` and `expand` with a group ID to close and reopen one frame. `pinGroup` with a group ID selects its immediate boundary, independently of expansion. Group pins have their own field and do not act as path endpoints. Use the existing events on visible nodes for member pins and endpoints. Canvas clears all selections. Escape retains its meaning in [path comparison](#path-comparison-sample) and clears a group pin directly. Neither action expands groups. Older preview operations receive no new events.

Return `status: "ok"`, the visible scene and inert SVG plus the following fields. This is the selection and projection part of the example response.

```json
{"folded":["Prep"],"targets":["desk","Prep","pickup"],"edgeIndices":[0,2,3],"groupPin":null,"trace":null,"paths":{"anchor":"desk","endpoint":"pickup","routes":[[0,1,2],[3,4,2]],"locked":true,"selected":2}}
```

- List folded IDs in declaration order. Replace members by their representative at the first member's place in target order, once per folded group. Group controls are separate from drawing targets.
- Keep open frames in `scene.subgraphs`. List representatives alongside ordinary nodes in `scene.nodes`. Keep compact rectangles inside the old bounds, at least 96 units wide and 56–68 high. The scene and SVG use visible IDs. For each visible arrow in original order, `edgeIndices` gives its zero-based position in the original graph. Here the dim arrow 0 and bright arrow 3 both connect desk to Prep. Arrow 2 leads to pickup. Hidden arrows 1 and 4 stay in the route lists.
- `groupPin` is the group ID or null. Use the original `trace` or `paths` answer, with both null at rest and during a group pin. For a pinned open frame use the same heavy selection stroke as a node on its `data-subgraph-shape` rectangle. Other frames retain their resting paint. For comparison or Trace, project the original arrow roles onto visible arrows. Highlight a representative of an intermediate step even when its adjacent internal arrow is hidden. Endpoint outlines win.
- Append `{"type":"expand","id":"Prep"}`. Recover the baseline scene and target order, indices `[0,1,2,3,4]` and the same choice 2, now showing arrows 3, 4 and 2. At rest an expanded replay matches the static drawing exactly.

## Static diagrams

The [first XY bar series](xy-bar.md) uses these same operations with an ordered bar model and a tick-based scene. Its SVG profile and diagnostics are specified there. The examples below describe flowcharts.

For [FC052 static exports](node-legibility.md#render-contexts), the optional v1 `render` request field `colorScheme` selects `"light"` or `"dark"` paint on unchanged source. For example, `{"protocolVersion":1,"operation":"render","colorScheme":"dark","source":"flowchart LR\nA[Order desk] --> B[Kitchen]"}`. Omitting the field retains the standalone palette. No field is added to the model, layout request or response. See [accepted IDs](accepted.json) for implementation status.

Validation success:

```json
{"status":"ok","accepted":true,"diagramType":"flowchart","diagnostics":[]}
```

Syntax rejection is a successful protocol exchange with `accepted:false`, and at least one diagnostic `{ "code":"ASRAI_SYNTAX", "severity":"error", "line":1, "column":1, "message":"..." }`. Locations are positive, one-based line/column numbers. Error prose does not need to match Mermaid. `ASRAI_UNSUPPORTED` distinguishes deliberate scope rejection.

Parse success:

```json
{
  "status":"ok",
  "model":{
    "type":"flowchart","direction":"LR",
    "nodes":[{"id":"A","label":"A","shape":"rect"},{"id":"B","label":"B","shape":"rect"}],
    "edges":[{"source":"A","target":"B","label":"","directed":true}]
  }
}
```

Node shapes are `rect`, `rounded` or `diamond`. Nodes are compared by ID, edges by multiset. Output ordering is not semantic, but repeated requests must be deterministic. `TD` is normalized to `TB`. Do not expose Mermaid DB objects or depend on its internal IDs.

When a diagram has subgraphs, the model also includes a `subgraphs` array. Use the source ID for `id`, a display `label`, `parentId` set to the enclosing group ID or `null`, and `nodeIds` for direct member nodes. A node outside all groups appears in no membership list. An outer group with only child groups has an empty `nodeIds` list. Emit groups in opening-statement order and list member nodes in model node order for deterministic output. Semantic comparison ignores these array orders. A diagram without groups can omit `subgraphs`.

```json
{"subgraphs":[{"id":"intake","label":"Intake","parentId":null,"nodeIds":["A"]},{"id":"review","label":"Review","parentId":"intake","nodeIds":["B"]}]}
```

Layout success returns `{ "status":"ok", "scene":... }`. Scene coordinates are top-left SVG user units; all numbers are finite. Node `x`,`y`,`width`,`height` describe its bounding box, edges retain `source`,`target` and at least two `{x,y}` points. Keep parallel edges as separate entries.

```json
{"width":100,"height":40,"nodes":[{"id":"A","x":0,"y":0,"width":20,"height":20},{"id":"B","x":50,"y":0,"width":20,"height":20}],"edges":[{"source":"A","target":"B","points":[{"x":20,"y":10},{"x":50,"y":10}]}]}
```

For a diagram with groups, the scene has a `subgraphs` array with one `{ "id", "x", "y", "width", "height" }` rectangle per model group, in model order. The model supplies membership. A diagram without groups can omit the array.

Render success returns `{ "status":"ok", "scene":..., "svg":"<svg ...>...</svg>" }`. Use the SVG namespace, a viewBox `0 0 width height`, explicit dimensions, an accessible title, visible `<text>` labels and static presentation attributes. Group every node in `<g data-node-id="A">`, mark its geometric shape with `data-node-shape="true"`, and mark each edge `<path data-edge-source="A" data-edge-target="B">`. The evaluator independently measures these actual SVG elements and compares coverage/bounds/labels against the semantic and scene contracts; metadata cannot substitute for drawing. Labels must fit the node bounding box. The evaluator's SVG allowlist is part of the reviewed contract. Inline styles and arbitrary CSS are currently outside that contract.

Directed SVG edges must use a local `marker-end="url(#arrowId)"` referring to a defined `<marker>`; open edges have no end marker. Nonempty edge labels use visible `<text data-edge-source="A" data-edge-target="B">label</text>`. The evaluator compares edge direction and label multisets and rejects invisible shapes, paths and node labels.

For each subgraph draw one `<g data-subgraph-id="ID">` with a direct `<rect data-subgraph-shape="true">` child with a visible stroke, and one direct visible `<text>` child with the label. A label must fit in its rectangle. The evaluator measures the drawn rectangle and label and checks coverage, containment and agreement with the scene.

Invalid transport, thrown exceptions, nonzero exits, malformed results, timeout, missing browser tools, permission errors and unsupported product responses are hard failures. Nothing is silently skipped. The adapter is a factory integration seam, not a commitment to a final public Mermaid drop-in API.

## Flowchart extension requests

[FC025–FC050](flowchart-extensions.md) reuse these operations. The exact ordered model for each example is the fixture's `graph`. In addition to the base fields, edges can carry `stroke`, `startTip`, `endTip`, `minSpan`, `invisible`, `groupSource`, `color`, `id` or `animate`. Nodes can carry `fill` or `bold` and six new shape names. Groups can carry `direction` or `collapsed`. Omit absent fields. The optional `projection` replaces the graph solely for visible layout and rendering. An outgoing group link attaches to its frame.

For [FC054 optional icons](node-icons.md), an ordinary node may carry an `icon` string (`coffee`, `chef` or `database`) alongside its label and optional fill. Omit it on plain nodes. The existing scene box includes the tile. Inside the node group place an inert `g` with `role="presentation"` between the outline and text. It contains only the specified rounded rectangle and path. Keep the existing request fields, accessible title and SVG allowlist.

FC050 also permits `renderFrame` on the specified ordinary flowchart with named edge animation. Use its source unchanged for the static render at phase zero. The only added presentation attribute is `stroke-dashoffset` for timestamped dash positions and that static baseline. The [sampling rule](flowchart-extensions.md#named-edges-and-motion) is independent of the following storyboard grammar.

For [FC053 connectors](connector-routing.md), the existing ordered scene points describe the route in drawing order from source to target. A straight run has two points. A turn has enough intermediate points to follow the painted path by distance. A small themed source port is a centered decoration on a one-way arrow. It adds no semantic start tip or model field.

## Timestamped flowchart frames

The [animation frame specification](animation-frames.md) defines the `renderFrame` operation. Its request has `protocolVersion: 1`, `operation: "renderFrame"`, the complete animated document in `source`, and `timestampMs` as a nonnegative safe integer.

```json
{"protocolVersion":1,"operation":"renderFrame","source":"animated-flowchart LR\n  issue[Issue] --> review[Review] --> merged[Merged]\n\nanimation {\n  at 2000ms activate review\n}","timestampMs":2000}
```

A successful frame uses the render response shape with `status: "ok"`, `scene`, and `svg`. Source diagnostics use the existing rejection shape with `status: "ok"`, `accepted: false`, and structured diagnostics at source locations. A missing or invalid `timestampMs` is an invalid request.
