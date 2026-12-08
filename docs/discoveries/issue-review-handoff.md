# Issue → Review handoff discovery

One ball transfers from Issue to Review. Issue's fill and border ease into an active state, the ball grows into view inside Issue, and then it accelerates and slows along the edge and into Review. Issue draws its check only after the ball has settled. The 3.5-second clip plays once and holds the completed state long enough to read. [Discovery issue #67](https://github.com/Rfaering/Asrai/issues/67) · [MP4](issue-review-handoff/evidence/handoff.mp4)

## Observed sequence

The checked-in frames come from the same timestamp sampler as the clip. Times are whole milliseconds and refer to the start of playback.

| Time | What to look for | Frame |
| ---: | --- | --- |
| 450 ms | Issue is partway through the color change. | [Highlight](issue-review-handoff/evidence/450ms-highlight.png) |
| 850 ms | The ball is growing inside Issue, just behind its outgoing port. | [Emergence](issue-review-handoff/evidence/850ms-emergence.png) |
| 1550 ms | The ball is crossing the arrow near peak speed. | [Flight](issue-review-handoff/evidence/1550ms-flight.png) |
| 2100 ms | The ball is inside Review and shrinking as it slows. | [Entry](issue-review-handoff/evidence/2100ms-entry.png) |
| 2600 ms | Issue has drawn the short limb and part of the long limb of its check. | [Partial check](issue-review-handoff/evidence/2600ms-drawing.png) |
| 3200 ms | Issue's completed check and Review's arrival accent hold. | [Completed](issue-review-handoff/evidence/3200ms-complete.png) |

The highlight runs from 200 to 650 ms, emergence from 650 to 1050 ms, and travel from 1050 to 2250 ms. Review's port accent appears as the ball crosses the target boundary. The ball comes to rest just inside Review and vanishes at 2250 ms. The 150 ms beat before Issue starts its check makes arrival and completion readable as two events. The check finishes at 2820 ms. In the fixed-time preview, 2320 ms isolates the beat between arrival and completion.

## Composition

| Layer | Responsibility in the prototype |
| --- | --- |
| Drawing primitives | Rounded rectangles and text for cards, circles for ports and ball, and a two-segment stroked path for the check. Sampled SVG encodes the revealed path as geometry and needs no CSS or animation clock. |
| Node and edge composition | The accepted Asrai `layout` operation supplies each node's bounds and the straight edge's two endpoints. The preview composes the ports at those endpoints, keeps Issue's check inside its card, and adds a fixed-length entry into the target. Paint and drawing order make the ball readable on top of the arrow and both cards. |
| Motion behaviors | A pure timestamp sampler returns highlight, ball position and radius, receipt, and check progress. Cubic ease-in-out changes position from the source port through the target dock as one continuous move. Emergence grows the ball, and receipt shrinks it during the final part of that move. The preview and capture call the same SVG renderer. |

The main tradeoff is the extra travel inside the cards. The current marker already follows the edge exactly and is easy to inspect. A short inset at each end makes the transfer feel like it begins and ends in a card. It also introduces clearance and layering requirements around labels and ports. The demonstrated offsets fit these two rounded cards and one horizontal, straight edge. A curved edge would require distance along the route, and a narrow card or long label would need a clearance decision. Both merit their own examples before broadening scope.

The receiving accent makes a small, fast-moving ball easier to follow without adding another moving object. The prototype samples a real path for the check so reviewers can measure a partial stroke. Today the accepted completion mark is a glyph that appears at once. A path-based mark needs explicit output and accessibility criteria in a later specification. The reusable parts evidenced here are the existing scene, a small time-to-progress function, and drawing functions specific to this composition.

## Proposed author-facing behavior

Keep the existing `animated-flowchart` graph and millisecond cues. Let authors opt into gradual activation and completion with a duration, and opt into emergence, eased travel and receipt with a single named movement preset. For a first specification, keep the three start times explicit so scrubbing and retiming stay predictable. Within the preset, the first quarter of the move is emergence and the remaining time covers the eased trip through the destination port. The author leaves the 150 ms beat by putting the completion cue after the move's end. This is illustrative syntax for review.

```text
animated-flowchart LR
  issue(Issue) --> review(Review)

animation {
  at 200ms activate issue over 450ms
  move issue -> review from 650ms to 2250ms with handoff
  at 2400ms complete issue over 420ms
}
```

This gives authors three controls that affect the story: when Issue draws attention, how long the transfer takes, and when Issue shows completion. A single `handoff` cue that implicitly completes Issue would make this example shorter and would couple delivery to completion in other workflows. The explicit cues preserve that author choice. Keep docking distance, individual scale curves and badge paint inside the named preset until an example needs author control. Existing activation, linear movement and completion retain their documented timing. [Accepted storyboard](../../specs/animation-storyboard.md)

## Proposed acceptance fixtures

| Fixture | Independent observations |
| --- | --- |
| Eased Issue highlight | Sample before and at 200 ms, during at 450 ms, and at 650 ms. Check baseline, intermediate and final computed paint while geometry and labels stay fixed. |
| One ball from Issue into Review | Sample 650, 850, 1050, 1550, 2100, 2249 and 2250 ms. Inspect source inset, source port, edge interior and target inset. Check that equal 100 ms spans near departure and arrival cover less distance than near the middle. Verify the ball is gone at settlement. Measure the drawn SVG using a numeric tolerance and sample far enough from scale endpoints to measure positive area. |
| Completion follows receipt | Sample 2250, 2399, 2400, 2600, 2820 and 3200 ms. Check for no stroke through the start boundary, a partial path at 2600 ms, the full two-leg path by 2820 ms, and the same completed geometry at 3200 ms. Keep the mark inside Issue and verify Review has no completion mark. |
| Deterministic out-of-order frames | Repeat 1550 and 2600 ms after a later sample, using fresh processes. Require identical response bytes at repeated times and compare node shape and edge geometry with the static scene. |
| Rejection and regressions | Reject invalid duration, an unknown node, and zero or multiple directed edge matches at the authored token. Retain the current linear-marker and timestamped-state fixtures for documents using the accepted syntax. |

## Reproduce the discovery

```sh
node docs/discoveries/issue-review-handoff/preview.mjs
```

Open the [local preview](http://127.0.0.1:4176/), choose **Play**, or enter a timestamp. The [2320 ms deep link](http://127.0.0.1:4176/#t=2320) opens the frame just after arrival. The preview follows the explorer's timestamp-selection and Play/Pause behavior and runs on its own local server. It uses accepted Asrai layout from the same checkout and has its own motion sampler and scene drawing. The current explorer gets its selectable timestamps from fixtures. [Explorer timestamp inspection](../reviews/interactive/README.md)

```sh
npm run reference:install
npm run reference:browser
node docs/discoveries/issue-review-handoff/verify.mjs
```

Run the verifier with `ffmpeg` and `ffprobe` on `PATH`. Add `--capture` to regenerate the PNGs and MP4. Sampling and SVG text are deterministic given the source and timestamp. Font rasterization and encoding may vary across machines. The checked-in clip is 960 × 540, H.264, 105 frames at 30 fps. The verifier checks the sampler and preview with pinned Chromium, validates the PNG sizes and MP4 metadata, decodes the clip with FFmpeg, and plays it to the end at 1× in Chromium. The diagram and capture originate in Asrai. Engine base `f23c03856a7b36c191dff68d44b8ecc2c2228e8c`, Node 24.13.1, Chromium 159.0.8154.6, FFmpeg 8.1 on Windows.

`npm run evaluate -- --capability FC018` passed 138 checks against the existing product, including accepted regressions. The evaluator recorded the product source digest `c8880d5407180baac8295808c44c8a58ccb98e9036d6e949ca9aa43daf27c2c4` and uses Mermaid 11.17.2 for its static reference suite. The prototype was exercised by its own verifier above.
