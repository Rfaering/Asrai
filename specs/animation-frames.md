# Flowchart animation frames

Asrai animation source contains the flowchart and its timed instructions. A frame request samples that document at an explicit time. The executable examples are authored in [the animation fixtures](../fixtures/animation/cases.json).

## First source format

```text
animated-flowchart LR
  issue[Issue] --> review[Review] --> merged[Merged]

animation {
  at 2000ms activate review
}
```

The first nonblank line is `animated-flowchart` followed by a direction from the [static flowchart grammar](flowchart-core.md). The graph uses the existing node, edge, and label rules. The final block starts with `animation {` on its own line and ends with `}` on its own line. The block contains one or more activation statements on separate lines. Each statement is `at <time>ms activate <node-id>`. Spaces or tabs can indent lines, separate the tokens, or trail a line. Blank lines and LF or CRLF line endings are allowed. The `ms` suffix immediately follows the unsigned decimal integer. Event times must be representable as nonnegative safe integers in milliseconds. Use a case-sensitive source node ID.

Every node starts inactive. At a sample time, a node is active if it has an activation event at or before that time. Activation is persistent and applies independently to each node. A later event for a different node can make both active. The first format has one event type. [Issue #42](https://github.com/Rfaering/Asrai/issues/42) covers the full storyboard authoring format.

The sample's edges have stable source and target IDs. [Issue #39](https://github.com/Rfaering/Asrai/issues/39) can refer to the unique directed edge from `issue` to `review` when it specifies marker movement.

Malformed animation syntax, invalid event times, and unknown node IDs produce an `ASRAI_SYNTAX` diagnostic with a one-based location in the original document. A missing or invalid sample timestamp is a request transport error. See the [adapter protocol](protocol.md).

## Frame contract

Send the source and `timestampMs` with operation `renderFrame`. The response contains a scene and a standalone SVG. The scene and SVG geometry match the equivalent static flowchart. For the example above, the baseline is the same graph with a `flowchart LR` header and without the animation block.

The frame follows the static SVG safety and accessibility rules. It preserves the authored labels and the accessible diagram title. Inactive node shapes keep their baseline computed fill and stroke. Each active node shape has at least one visibly painted fill or stroke color that differs from its baseline. Its active paint is stable across samples.

The evaluator samples the first example in this order.

| Sample | Timestamp | Active nodes |
| --- | ---: | --- |
| First | 2000 ms | Review |
| Second | 1999 ms | None |
| Third | 2000 ms | Review |
| Fourth | 2500 ms | Review |

The two responses at 2000 ms must have identical bytes. Each sample runs in a fresh adapter process. The evaluator inspects the drawn node geometry and edge paths, the node paint, and the declared scene against the static baseline. A second fixture activates Merged at 2400 ms and expects both Review and Merged to remain active. The suite also runs the accepted static regressions.

```sh
npm run evaluate -- --suite animation --candidate /path/to/candidate
node --test reference/tests/animation.test.mjs
```

The browser-backed test uses controlled adapter responses to prove that the shared evaluator accepts the expected frames and detects incorrect ones. These frame cases are Asrai-authored. The pinned Mermaid oracle covers the separate static fixtures.

The [shared storyboard specification](animation-storyboard.md) adds completion, marker movement, source diagnostics, and explorer playback. [Issue #40](https://github.com/Rfaering/Asrai/issues/40) tracks fixed-time inspection and evidence capture before the first product capability enters the queue.
