# Timed node transitions and sequential handoffs

The [review loop proposal](animation-review-loop.md) adds opt-in routes, deactivation and highlighting. Plain `with handoff` retains the FC020 geometry below.

The [approved Issue → Review clip](https://raw.githubusercontent.com/Rfaering/Asrai/0921959bcc7689a4329c289f2427f2c8179a1857/docs/discoveries/issue-review-handoff/evidence/handoff.mp4) establishes the visual sequence and timing of the first transfer. The [discovery record](https://github.com/Rfaering/Asrai/blob/0921959bcc7689a4329c289f2427f2c8179a1857/docs/discoveries/issue-review-handoff.md) describes the drawing and motion experiments. The executable contract below measures paint and geometry in standalone SVG at explicit timestamps. The clip's palette, timeline, card shadows, and receiving accent are presentation choices.

Use the existing [animated storyboard source and frame protocol](animation-storyboard.md). For any phase with normalized time `u` clamped to `[0, 1]`, use the easing function `E(u) = 3u² − 2u³`. Each request samples the whole source document at a nonnegative integer millisecond. Output consists of the existing scene and static SVG. The frame preserves the static scene, directed edge paths, labels, accessible title, and inert SVG safety rules. Repeated samples in fresh processes produce identical response bytes even when requested out of order.

## FC019 · Timed activation and completion

Extend the two existing node cues with `over <duration>ms`:

```text
at 200ms activate issue over 450ms
at 2400ms complete issue over 420ms
```

Use the existing whitespace, node selector, and unsigned integer rules. A duration is a positive safe integer and `start + duration` must be a safe integer. Reject invalid durations or sums with `ASRAI_SYNTAX` at the duration token. An unknown node still points to its selector. The whole document is validated before sampling, including cues scheduled after the requested time.

Cues are ordered by time within each node. A timed cue conflicts with another cue on the same node if they share its start time or the other cue starts strictly inside its interval. Multiple nodes can transition at the same time. An event at an earlier cue's finish is allowed. Report `ASRAI_SYNTAX` at the `at` token of the later source line in a conflicting pair, choosing the earliest such line if there are several. Equal-time instant cues retain later-line precedence.

At a timed cue's start, inherit the stable fill and stroke from the previously effective cue on that node, or the static paint if there was none. Use the finished paint of an earlier transition that ends at this instant. Ease both colors toward their targets using `E((timestamp − start) / duration)` and independently interpolate the three opaque sRGB channels, rounded to the nearest byte with halves rounded up. Activation targets fill `#fde68a` and stroke `#92400e`. Completion targets the node's static fill and stroke. At the end and thereafter, hold the target until another cue takes effect. An activation clears the previous completion mark at its start. A timed completion replaces any earlier mark and starts with an empty stroke.

A timed completion reveals a two-segment check path from its start by `E((timestamp − start) / duration)` of the full path length. For the node rectangle `(x, y, width, height)`, use `cx = x + width / 2`, `cy = y + height / 4 − 1.5` and these points in SVG user units:

| Point | Position |
| --- | --- |
| Start | `(cx − 5, cy)` |
| Corner | `(cx − 1.5, cy + 3.5)` |
| End | `(cx + 5.25, cy − 3.25)` |

Emit a visible, solid, rounded, 2-unit `#166534` stroke with no fill. Put the `<path data-completion-node-id="id">` directly inside its node group after the node shape in paint order. Its drawn geometry is the prefix. Omit the mark while its prefix is shorter than 0.05 SVG units, including at the start. At the exact finish the full path appears and holds. The upper placement clears the label and works within a rectangular, rounded, or diamond node. The evaluator measures transformed path position and length within 0.25 SVG units and compares the computed fill and stroke bytes. Keep the existing instant activation and instant completion behavior, including the text checkmark emitted by a cue without `over`.

## FC020 · Eased marker travel and sequencing

Opt into a handoff with `move <source> -> <target> from <start>ms to <finish>ms with handoff`. The original unsuffixed, single straight-edge move retains its linear travel and half-open visibility. A handoff document uses only suffixed movements. Report mixed or duplicate unsuffixed moves as `ASRAI_UNSUPPORTED` at the second conflicting `move` token. Multiple handoffs on one timeline are allowed when their half-open intervals are pairwise disjoint. They may touch at an endpoint and may be authored out of chronological order. Report an overlap as `ASRAI_SYNTAX` at the `move` token on the later source line, choosing the earliest such line if there are multiple overlaps. Missing or ambiguous directed edges still point at the source selector. Invalid endpoints or interval times use the existing movement diagnostic locations.

The first preset covers an unlabelled, non-loop, forward horizontal straight route in an `LR` graph between two rounded nodes. Its endpoints are the source's right-center and the target's left-center. Both node boxes must be at least 26 units wide and 16 units high to accommodate the inset and marker. Report other routes with `ASRAI_UNSUPPORTED` at the source selector. This bounds the motion to the route geometry observed in the discovery. The marker may overlap long labels in other supported charts. Bent routes, loops, edge labels, and other directions retain their separate compatibility boundaries.

Let `S` and `T` be those drawn ports, `L = T.x − S.x`, and `u = (timestamp − start) / (finish − start)`. The marker remains on the port centerline `S.y`.

| Phase | Center offset from `S.x` | Radius |
| --- | --- | --- |
| Emergence, `0 < u < 1/4` | `−9(1 − E(4u))` | `3.75 E(4u)` |
| Travel, `1/4 ≤ u < 1` | `d = (L + 9) E((4u − 1) / 3)` | `3.75 (1 − v)(1 + v)` where `v = clamp((d − L) / 9, 0, 1)` |

At the quarter boundary the full-size ball is centered on the source port. It accelerates out of Issue, then slows continuously across the target port and into the target inset. At `start`, `finish`, and outside the movement interval there is no marker. Omit a marker whose computed radius is less than 0.05 SVG units. Emit at most one visible circle with an opaque fill after the node shapes in paint order, using the existing `data-animation-marker="true"` and selected edge attributes. The evaluator measures the drawn center and circular radius within 0.25 and 0.15 SVG units respectively. The fixture checks verify that the circle's drawn bounds clear the stage labels in the worked example. The author schedules completion independently of arrival.

## Composed Issue → Review → Merged example

```text
animated-flowchart LR
  issue(Issue) --> review(Review) --> merged(Merged)

animation {
  at 200ms activate issue over 450ms
  move issue -> review from 650ms to 2250ms with handoff
  at 2250ms activate review over 450ms
  at 2400ms complete issue over 420ms
  move review -> merged from 2900ms to 4500ms with handoff
  at 4500ms activate merged over 150ms
  at 4650ms complete review over 420ms
  at 5070ms complete merged over 420ms
}
```

Issue's check starts 150 ms after the first arrival. Review's starts 150 ms after the second. Merged's check finishes at 5490 ms and the example holds through 6200 ms. Both trips use the same preset and each check is timed explicitly. The hold is sampled from persistent state using the existing frame operation.

| Timestamp | Observation |
| ---: | --- |
| 425 ms | Issue's paint is halfway eased into its highlight. |
| 850 ms | The ball is growing inside Issue. |
| 1350 ms | The first trip has eased through 15.625% of the distance from the Issue port to the dock inside Review. |
| 2100 ms | The ball is inside Review and shrinking. |
| 2320 ms | First arrival has settled, Review is easing in, and Issue's check has yet to start. |
| 2610 ms | Issue's check is half drawn. |
| 3100 ms | The ball is growing inside Review. |
| 3600 ms | The second trip is between Review and Merged. |
| 4350 ms | The ball is inside Merged and shrinking. |
| 4550 ms | Second arrival has settled and Review's check has yet to start. |
| 4860 ms | Review's check is half drawn. |
| 5280 ms | Merged's check is half drawn. |
| 5490, 6200 ms | Three full checks, baseline node paint, and no marker. |

## Independent acceptance and work order

The [Asrai-authored fixtures](../fixtures/animation/cases.json) include before, exact-start, interior, exact-end, and after samples; unequal quarter and midpoint movement; marker-free arrival beats; both directed endpoint pairs; repeat samples out of order; and byte-identical final hold samples. Rejection cases cover malformed durations, overflow, unknown nodes, overlaps, unsupported routes and movement modes. The legacy animation fixtures still gate accepted behavior. The perceptual reference is the discovery clip; the animation outputs are Asrai-authored, with the pinned Mermaid reference used for static regressions.

FC019 depends on FC018. FC020 depends on FC019 and includes the composed storyboard. Implement and independently accept each capability in dependency order after this specification is reviewed and merged. The homepage can use the composed example once FC020 is accepted. [Specification issue #69](https://github.com/Rfaering/Asrai/issues/69) · [Node transitions #70](https://github.com/Rfaering/Asrai/issues/70) · [Sequential handoffs #71](https://github.com/Rfaering/Asrai/issues/71)
