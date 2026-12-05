# First animated flowchart frame

This proposal accompanies [issue #37](https://github.com/Rfaering/Asrai/issues/37). An author describes the graph and its animation in one Asrai document. A frame request samples that document at a fixed time.

## Worked source

```text
animated-flowchart LR
  issue[Issue] --> review[Review] --> merged[Merged]

animation {
  at 2000ms activate review
}
```

The example uses a distinct header and an animation block. The spelling is provisional. The full storyboard and authoring format are part of [issue #42](https://github.com/Rfaering/Asrai/issues/42).

The activation addresses the source node ID `review`. Its display label is **Review**. All nodes in this example start inactive. The event takes effect at exactly 2000 ms and Review stays active until an instruction changes its state. Each node has its own state. Activating Merged in a later event would leave Review active.

## Proposed frame request

```json
{
  "protocolVersion": 1,
  "operation": "renderFrame",
  "source": "animated-flowchart LR\n  issue[Issue] --> review[Review] --> merged[Merged]\n\nanimation {\n  at 2000ms activate review\n}",
  "timestampMs": 2000
}
```

The source supplies the animation events. The request supplies the sample time in whole milliseconds since the start of the animation. A successful response follows the existing render result shape with `status`, `scene`, and `svg`. The operation name, field names, and nonnegative safe integer timestamp range are proposed for protocol review.

Each request evaluates the document independently. The graph supplies node bounds and edge paths. The sampled state changes the presentation of Review in the SVG.

## Acceptance examples for the trusted evaluator

Run the following requests in order using the exact same source. Issue and Merged are inactive in every frame.

| Request order | Timestamp | Review |
| --- | ---: | --- |
| First | 2000 ms | Active |
| Second | 1999 ms | Inactive |
| Third | 2000 ms | Active |
| Fourth | 2500 ms | Active |

- Compare the two responses at 2000 ms byte for byte. The intervening request for 1999 ms proves the sequence includes a step backward in time.
- Compare the node bounds and edge paths across all four frames. Use the existing SVG inspections to check agreement with the scene, visible labels, accessibility, and SVG safety.
- Use the matching static graph as the inactive paint baseline. In the rendered SVG, Review's shape should have that baseline paint at 1999 ms and the same distinct, visible fill or stroke color at 2000 ms and 2500 ms. Confirm that the evaluator fails a test candidate that returns the inactive presentation at 2000 ms.
- Run the accepted static flowchart regressions through the same trusted gate. The source and expectations above are Asrai-authored.

## Follow-up issues

[Issue #40](https://github.com/Rfaering/Asrai/issues/40) uses the 1999 ms and 2000 ms samples to show the frame, timestamp, expected state, and trusted verdict in the explorer before [issue #38](https://github.com/Rfaering/Asrai/issues/38) implements frame rendering. The first example addresses nodes by source ID. The first moving marker in [issue #39](https://github.com/Rfaering/Asrai/issues/39) can target the unique edge from `issue` to `review`. [Issue #42](https://github.com/Rfaering/Asrai/issues/42) covers the general authoring format and ambiguous edge references.
