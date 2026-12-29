# FC053 · Arrowheads and connector routing

[Connector review #198](https://github.com/Rfaering/Asrai/issues/198) · [Visual priorities #195](https://github.com/Rfaering/Asrai/issues/195) · [Cases](../fixtures/flowchart/cases.json) · [Acceptance](accepted.json)

## Which branch does the arrow belong to?

Start with this part of the café graph. The executable example uses the **complete** automatic input, including Payment, Inventory and both branches to Pack order.

```text
flowchart LR
  app[Mobile app] --> desk[Order desk] --> bar[Barista] --> pack[Pack order]
  kiosk[Kiosk] --> desk --> food[Kitchen] --> pack
  counter[Counter] --> desk
```

On the FC052 engine the full graph puts Barista directly ahead of Order desk. The three incoming paths end at the same spot on the desk. A reader cannot count the three arrivals by looking at the tip. Give each arrival its own tip. Keep Kiosk → Order desk → Kitchen straight, with gentle turns from Mobile app to Order desk and from Order desk to Barista. Follow both preparation paths into Pack order. Each must still have a visible end there.

Automatic placement may reassign rows and reserve more space. Preserve the [node sizes and readability guarantees](node-legibility.md), ordered graph and source. No fixed prototype coordinates, extra syntax, interaction, icons or new animation grammar. This is one contract for a route and its painted ends. Correct coordinates alone cannot establish that the arrow is visible.

## Seven executable cases

Each case checks validation, ordered parsing, layout, rendering and fresh-process repeatability. The first two inputs and graphs are identical to the FC052 controls from #195. The remaining cases are authored here. Pinned Mermaid 11.17.2 checks recognition, topology, shapes, labels, strokes, tips and visible coverage. Route quality and palette choices are Asrai decisions.

| Case | What to follow |
| --- | --- |
| `routes-cafe` | All 20 steps and 20 edges. Check the four links above in light, dark and standalone exports. Light is the explorer view. |
| `routes-services` | All 15 steps and 17 edges. Auth → API gateway and API gateway → Database change lanes. Keep Queue → Analytics straight. A longer route can turn in both directions to bypass a node. Dark is the explorer view. Check the other two exports too. |
| `routes-lr`, `routes-rl`, `routes-tb`, `routes-bt` | Run the three links below in each direction. Two arrows leave the diamond and one returns from the circle. Keep three straight, separate lanes along the flow axis, spanning both sides of center. |
| `routes-styles` | Keep Yes visible beside its link. Preserve an open line, dotted and thick arrows, a double-ended arrow and a loop with separate departure and arrival points. |

```text
flowchart LR
D{Ready?} --> C((Stock))
D --> C
C --> D
```

```text
flowchart LR
A -->|Yes| B --- C -.-> D ==> E <--> F
F --> F
```

## From layout to a route a reader can trace

Use [v1 scene points](protocol.md) in model edge order, from source to destination. Keep the route available as plain data for future Trace. A renderer may use smooth SVG curves if the points describe the same walk. No browser path object is needed to follow it.

- Apply the existing finite bounds, separation and [contour checks](flowchart-core.md#offset-diamond-attachments-fc051). Keep incident ports at least 10 units apart, including the two ends of a loop. The three-lane examples extend at least 10 units to either side of center. The loop must leave its box by more than 12 units.
- Use two points for the named straight runs and the non-loop style links. Align the centers and endpoints across the flow within 0.1 unit. In a required lane change separate the centers by at least 32 and the ports by at least 20 across the flow. At least one sample must depart from the straight chord by two units measured perpendicular to it. Adding points to a shallow diagonal cannot substitute for a turn.
- For non-loop links keep at least 16 units of forward travel between endpoints. Reverse the direction for the return arrow. At both ends require at least 2.7 units of axial travel over the first and last three sample intervals.
- Measure along the route, including detours. Reject zero-length steps. In these bounded cases the polyline length is 16–4096 units. Divide each walk into equal intervals no longer than one unit, rounding the length up to count intervals. At each interior sample with three intervals available on either side, the two three-interval chords must have cosine at least 0.85 (roughly 32° maximum turn) and together advance at least five units end to end. This catches square elbows and tiny bevels. A steep diagonal fails the end direction checks. A shallow diagonal fails the chord departure check.
- Reject a sampled route through a node interior, allowing the two outer samples at each end for attachment tolerance. Reject 14 consecutive samples in two-unit grid cells already visited by earlier paths. This permits ordinary crossings and catches extended overprinting. The sampling limits are checks on these cases, not a proof of optimal routing. Review close passes, crossings and optical balance at full and reduced size.

## From the path to the painted arrow

Compare `layout` and `render.scene` for equality. In Chromium inspect one continuous path per link, in scene coordinates, after the inert SVG checks. Compare total length and positions at the same fractions of distance with the declared polyline, allowing 0.75 unit. Bound the SVG walk to 24,000 intervals per drawing. Apply the same turn and shared-lane checks. Check both ends independently on the filled SVG contour. A tip resting on the diamond's bounding rectangle away from a vertex fails.

- Keep neutral 1.5-unit strokes, the existing 3.5-unit thick stroke, the 2/3 dotted pattern and the three FC052 palettes. Keep the author palette controls. Leave open ends bare. Check both ends of `<-->`.
- In these studies use one absolute `M`, then explicit absolute `L`, `Q` or `C` commands, one segment per command. Begin and end with `L`. At each marker the straight segment must run at least two units in the local direction of travel (cosine at least 0.96 against the adjacent three-interval chord). A tiny reversal at the last point can flip the entire arrow while leaving the sampled positions almost identical.
- Use local SVG markers with `markerUnits="userSpaceOnUse"` and a one-to-one viewBox. A single filled arrow in the stroke color spans 9–14 units along the path and 7–12 across. Align the forward apex with the marker reference point, centered across the arrow within 0.1 unit. Keep the artwork inside the viewport. Use automatic orientation along the tangent and automatic start reversal for a backward tip. A shifted reference, reversed tail, clipped head or fixed angle fails even if the path ends correctly.
- In the light and dark studies, center a filled circle of diameter 4–6 on the source of each single arrow, using the line color and a local start marker with automatic reversal. The outward half remains visible when the node covers the inner half. The port carries no directional meaning. Standalone exports keep the ordinary start bare. Preserve explicit tips.
- Keep visible text inside the canvas and clear of the line by more than two units. In the style control, keep the dark Yes label (#172B44) out of node boxes and beside its own path. Expanding its text box by 20 units on each side must reach that path. Reserve six units around the last 15 samples at a tip. Verify that changing only the SVG to hide Yes, move a tip or bow away from the declared scene fails.

## Preserve motion and selection order

Retain the accepted straight and axis-aligned rounded-node handoff examples. Run the seven `issue-review-marker` frames and twelve `bent-routed-handoff` frames with the accepted regressions. [Their timing contract](animation-review-loop.md#fc022--travel-through-bends) checks travel along the drawn route, including its corners. The new static studies do not turn those fixed paths into curves or add motion to ordinary exports.

FC053 is priority 42 after accepted FC051 and FC052. Merging this specification makes #198 eligible. Its separate implementation PR must pass the new checks and all accepted regressions before adding FC053. Only that acceptance releases FC045 (#134) at priority 43. Keep later exploration and grouping outside this review.

## Website impact

Decision: Extend a guide
Guide: Decisions
Try: Follow two branches into a shared destination and inspect both arrowheads where they meet the outline.
