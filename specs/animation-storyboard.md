# Flowchart animation storyboard

The [frame contract](animation-frames.md) defines the animated document and the `renderFrame` request. This specification extends that contract from one activation to the Issue → Review → Merged storyboard. It also defines how the explorer inspects and plays those frames.

## Worked source

```text
animated-flowchart LR
  issue[Issue] --> review[Review] --> merged[Merged]

animation {
  at 0ms activate issue
  at 1000ms complete issue
  move issue -> review from 500ms to 1500ms
  at 2000ms activate review
  at 3000ms complete review
  at 3000ms complete merged
}
```

| Timestamp | Active nodes | Completed nodes | Marker |
| ---: | --- | --- | --- |
| 0 ms | Issue | None | Absent |
| 1000 ms | None | Issue | Halfway from Issue to Review |
| 2000 ms | Review | Issue | Absent |
| 3000 ms | None | Issue, Review, Merged | Absent |

## FC016 · Timestamped node states

`at <time>ms complete <node-id>` sets a node to complete. `activate` sets it to active. Each node starts inactive and retains the state of its latest event at or before the sampled timestamp. When two events for the same node share a timestamp, the later source line wins. States of other nodes are independent.

Each complete node uses its static shape paint and draws one visible checkmark inside its bounds. Mark the checkmark with `<text data-completion-node-id="node-id">✓</text>` as a direct child of the node group. Its text is distinct from the node's label. The evaluator checks the drawn checkmark, the active paint, the graph geometry, and the original labels.

The [animation fixtures](../fixtures/animation/cases.json) cover inclusive activation and completion boundaries, repeat sampling, independent nodes, and the node states throughout the storyboard. [Rendering issue #38](https://github.com/Rfaering/Asrai/issues/38)

## FC017 · Marker on a directed edge

`move <source-id> -> <target-id> from <start>ms to <end>ms` selects one directed edge by its case-sensitive source and target node IDs. This increment supports one marker on one straight edge in a document. Times use the frame format's nonnegative whole milliseconds and the start precedes the end. The marker is present from the start up to, but excluding, the end. The fraction along the rendered edge is `(timestamp - start) / (end - start)`.

Draw a visible filled circle with `data-animation-marker="true"`, `data-edge-source`, and `data-edge-target`. After transforms, it must enclose a positive area and its measured width and height in SVG user units must both be finite and positive. The evaluator compares its center with the corresponding point on the drawn edge, with a tolerance of one SVG user unit. The scene and edge path match the static baseline. The fixtures sample the start, midpoint, just before the end, and times outside the interval. [Marker issue #39](https://github.com/Rfaering/Asrai/issues/39)

## FC018 · Authored storyboard

Render the worked source above through the same `renderFrame` operation. The evaluator checks the four storyboard frames and repeats the 1000 ms sample after later timestamps. The animation statements share the whitespace and time rules in the frame contract.

For `activate` and `complete`, report `ASRAI_SYNTAX` at the unknown node token. For a marker selector that matches zero or multiple directed edges, report `ASRAI_SYNTAX` at the source token of the selector. A rejection includes the structured diagnostic and omits the scene and SVG. The fixtures cover an unknown node, an absent directed edge, and parallel directed edges that make a selector ambiguous. This specification supplies the worked authoring example for #42 and the product acceptance criteria for #43. [Source syntax issue #42](https://github.com/Rfaering/Asrai/issues/42) · [Storyboard issue #43](https://github.com/Rfaering/Asrai/issues/43)

## Timestamped explorer inspection

A reviewer can select a frame fixture and its timestamp. The explorer shows the sample time, expected state, actual SVG or diagnostic, and verdict from the shared evaluator. Show the 1999 ms and 2000 ms activation frames from a test adapter, then give the adapter the inactive frame at 2000 ms and show the failed verdict. Requests that cannot finish show the evaluator's unavailable outcome.

Evidence capture uses trusted fixture IDs and timestamps from a passing report for the reviewed candidate. Capture one view per distinct timestamp for each related fixture. The repeated timestamps contribute determinism checks. A rejected frame's view displays the expected and returned diagnostics. [Explorer issue #40](https://github.com/Rfaering/Asrai/issues/40)

## Explorer playback

Scrubbing requests the chosen integer timestamp through the same frame path as playback. Play advances the timestamp by elapsed time from the current position. Pause holds that position, and resume continues from it. Playback clamps to the last timestamp in the storyboard and stops there. The visible frame and verdict correspond to the current requested time, including when an older response finishes late.

Verify the behavior with a controlled clock. Sample 1000 ms by scrubbing and by playback and compare the frame and verdict. Pause at that position, advance the clock, and verify that the timestamp holds. Resume and verify that playback stops at 3000 ms with the completion marks visible. [Playback issue #41](https://github.com/Rfaering/Asrai/issues/41)

## Factory registration and readiness

| Capability | Product issue | Accepted capability prerequisite |
| --- | --- | --- |
| FC016 | #38 · Timestamped node states | FC012 |
| FC017 | #39 · Moving marker | FC016 |
| FC018 | #43 · Authored storyboard | FC017 |

These IDs are reserved in the capability registry and mapped to their existing issues. They remain deferred until #40 provides the trusted explorer views and evidence capture. When that work lands, set the three entries to `specified` and use each entry's named fixtures as its `<fixture-id>:renderFrame` acceptance criteria. The factory then selects the next capability by the accepted dependency chain. Export the generated `[FCnnn]` issue drafts with `npm run factory:issues`.

Run the authored suite while the entries are deferred with `npm run evaluate -- --suite animation --candidate /path/to/candidate`. After registration is enabled, `--capability FC016` selects that capability's frame cases alongside accepted regressions. The shared evaluator measures the cases in both modes. The explorer and authoring specification issues use the factory workflow for their own PRs.
