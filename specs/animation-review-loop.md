# Authored review loops in animated flowcharts

[Proposal #85](https://github.com/Rfaering/Asrai/issues/85) extends the [timed handoff contract](animation-handoffs.md). Each capability ships only when its ID enters [accepted.json](accepted.json). The [prototype recording](../docs/discoveries/review-loop/review-loop.mp4) is the visual reference for the route choice, direction, timing and check placement. [View the prototype still](../docs/discoveries/review-loop/loop.png).

## Worked example · one revision

Follow Open to Review, request changes, resubmit along the lower lane, then take the bent approval branch. Review stays unchecked during rework. It earns its check only after approval. No event fires automatically on arrival.

```text
animated-flowchart LR
  open(Open) --> review(Review) --> merged(Merged)
  review --> revise(Revise) --> review

animation {
  at 100ms activate open over 320ms
  move open -> review from 500ms to 1700ms with handoff highlight green
  at 1700ms activate review over 320ms
  at 1810ms complete open over 320ms
  move review -> revise from 2400ms to 3600ms with routed handoff highlight amber
  at 3600ms activate revise over 320ms
  at 3700ms deactivate review over 320ms
  move revise -> review from 4150ms to 5350ms with routed handoff highlight amber
  at 5350ms activate review over 320ms
  at 5440ms complete revise over 320ms
  move review -> merged from 6050ms to 8100ms with routed handoff highlight green
  at 8100ms activate merged over 210ms
  at 8200ms complete review over 320ms
  at 8540ms complete merged over 320ms
}
```

| Time in ms | What to look for |
| ---: | --- |
| 1250 | The green ball travels to Review on the original centered handoff. |
| 3150 | The amber ball moves right at (284.5, 34). Open alone has a check. |
| 3860 | Review is halfway back to its idle paint while Revise is still activating. |
| 4100 | Review is idle and unchecked. Revise is active. |
| 4860, 4900 | The ball returns on the lower lane, moving left past x = 280 at y = 46. |
| 5900 | Review is active again. Open and Revise have checks. |
| 7270, 7331 | The green ball is on the vertical part of the approval branch. |
| 7970, 8100 | The ball shrinks inside Merged, then disappears with the highlight. |
| 8860, 9600 | Four full checks, idle paint and no ball. Both responses are byte-identical. |

The author chooses the story by listing the moves. For direct approval, omit the revision and resubmission cues and advance the approval sequence by 3650 ms. For two revisions, write the revision sequence again 3650 ms later and delay approval by the same amount. The graph stays visible throughout. Repetition syntax, simultaneous markers, self-loops, runtime decisions and player UI are outside this proposal.

## FC021 · Reverse and offset straight handoffs

Use `move <source> -> <target> from <start>ms to <finish>ms with routed handoff`. The two directed edges in `review(Review) --> revise(Revise) --> review` have separate ports. A move follows its selected directed edge in source order. Never infer the edge by sorting node coordinates or drawing between node centers.

Keep FC020's LR graph, distinct rounded endpoints, minimum node dimensions and unlabelled directed edge requirements. Allow a nonzero horizontal straight segment in either direction between facing vertical sides, including off-center ports. Keep the existing layout. A missing or ambiguous directed edge is `ASRAI_SYNTAX` at the source selector. An unsupported route is `ASRAI_UNSUPPORTED` there. The final supported set also includes FC022 below.

Plain `with handoff` retains its FC020 restrictions. Both handoff forms can coexist in any source order under FC020's disjoint half-open interval rule. Overlap is `ASRAI_SYNTAX` at the later source line's `move`. Mixing either with unsuffixed linear movement is `ASRAI_UNSUPPORTED` there. Validate the whole source before sampling, including future moves.

## FC022 · Travel through bends

Extend the same routed form to axis-aligned polylines with nonzero segments. Require horizontal exit and entry perpendicular to vertical node sides, outward from the source and inward to the target. For example, the approval route runs (256, 40) → (280, 40) → (280, 136) → (304, 136). Its length is 144 units. Use the existing scene points in order and leave all edges, ports and labels fixed.

For both routed capabilities let L be the sum of segment lengths. Use FC020's normalized time, smoothstep, two phases, radius and visibility threshold. Measure the signed offset along this path from the source.

- In the first quarter, move from −9 to 0 along the first segment's unit direction, starting inside the source.
- From the quarter boundary, use distance `d = (L + 9) E((4u − 1) / 3)`. Walk the segments by cumulative length. At a corner the center is the shared endpoint. The easing clock runs continuously across every corner.
- For d above L, continue in the last segment's unit direction by d − L into the target. Use FC020's shrinking radius. Omit the ball at both interval endpoints and below radius 0.05.

At half of eased travel on the approval path, d = 76.5 and the center is (280, 92.5). A chord between endpoints, equal time per segment or easing restarted at each turn gives the wrong motion.

## FC023 · Return to idle

Use `at <time>ms deactivate <id>` with optional `over <duration>ms`. At the start remove any instant or drawn completion mark. Instant deactivation restores static node paint immediately. Timed deactivation interpolates the inherited paint to the static fill and stroke using FC019's easing and per-channel rounding, with no check at any point. Hold idle until a later cue. Deactivating an already idle node is allowed. Authors who want a check for each review pass can use `complete` instead.

Apply FC019's timing, same-node conflict and tie rules across all three verbs. Unknown nodes, invalid durations and overlapping transitions are `ASRAI_SYNTAX` at the selector, duration and conflicting `at` respectively. A cue can start at the exact end of a transition. The `deactivate-and-return` example samples a quarter of the fade to distinguish easing from linear interpolation.

## FC024 · Highlight the active route

Optionally append `highlight amber` or `highlight green` to either handoff form. The accent is explicit and independent of node names or direction. An unknown accent gives `ASRAI_SYNTAX` at the color token. A highlight on a linear move gives `ASRAI_UNSUPPORTED` at `highlight`.

From start inclusive to finish exclusive, use one opaque solid 2.5-unit stroke on the chosen path and matching opaque arrowhead and ball fills. Use amber `#b45309` or green `#15803d` on the default light canvas. Keep arrow geometry and all other edges' static paint. A shared arrow definition must not recolor unrelated arrows. The highlight is visible even at the exact start when there is no ball. At an adjacent boundary only the incoming move's accent applies. Restore static edge paint between moves, after the last move and on unaccented moves. Highlighting changes no node state.

## Acceptance and order

| Priority | Issue | Depends on | Principal executable example |
| ---: | --- | --- | --- |
| 21 | [#86](https://github.com/Rfaering/Asrai/issues/86) | FC020 | `paired-routed-handoffs` |
| 22 | [#87](https://github.com/Rfaering/Asrai/issues/87) | FC021 | `bent-routed-handoff` |
| 23 | [#88](https://github.com/Rfaering/Asrai/issues/88) | FC019 | `deactivate-and-return`, `clear-completion` |
| 24 | [#89](https://github.com/Rfaering/Asrai/issues/89) | FC022 and FC023 | `adjacent-route-highlights`, `authored-review-loop` |

The [Asrai-authored samples](../fixtures/animation/cases.json) exercise the existing `renderFrame` protocol. Fixed coordinates describe these particular reference layouts. The evaluator checks the static scene against each frame, measures the drawn path at the authored vertices and compares total length, positions and radius (0.25 units for distances and positions, 0.15 for radius, 0.01 for highlighted stroke width). It checks computed colors, arrows, completion marks, label clearance, deterministic seeks, holds and rejection locations. These observations are independent of playback speed and the prototype's dark presentation palette. The pinned Mermaid reference remains a static regression check.
