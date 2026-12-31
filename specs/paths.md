# FC058 · Compare paths to an endpoint

Proposed for [#203](https://github.com/Rfaering/Asrai/issues/203) after accepted [FC057](trace.md). Trace tells you that Order desk can reach Pickup. Which steps are on the way? Can the order get there without the Barista?

## Two ways to reach Pickup

Use the full [café from #195](https://github.com/Rfaering/Asrai/issues/195) with automatic layout.

```text
flowchart LR
  app[Mobile app] --> account[Account] --> points[Loyalty] --> rewards[Rewards] --> coupon[Voucher]
  app --> desk[Order desk] --> bar[Barista] --> pack[Pack order] --> pickup[Pickup]
  kiosk[Kiosk] --> desk --> food[Kitchen] --> pack --> deliver[Delivery]
  counter[Counter] --> desk --> payment[Payment] --> receipt[Receipt] --> email[Email]
  desk --> inventory[Inventory] --> restock[Restock] --> supplier[Supplier] --> shipment[Shipment]
```

Pin Order desk and open Trace. Choose **Compare paths**, then hover over Pickup. Both paths stand out without moving dots. Click Pickup to lock it. **All** shows five arrows. The two paths share the last arrow, so only one pulse travels from Pack order to Pickup.

| Choice | Follow the arrows | Hops | Edge positions |
| --- | --- | ---: | --- |
| 1 | Order desk → Barista → Pack order → Pickup | 3 | 5, 6, 7 |
| 2 | Order desk → Kitchen → Pack order → Pickup | 3 | 9, 10, 7 |

Choose 2. Barista fades and the shared tail stays lit. Delivery stays dim even though Pack order can reach it. Press Escape once to return to the original Trace. Order desk is still pinned.

Try 2 again. This time tap Pack order instead of pressing Escape. The new endpoint opens in All. Both paths now have two hops. The final arrow to Pickup fades.

## Four paths, then none

In the [web services example](pinned-flow.md#try-a-longer-route) use the dark palette. Choose Mobile as the anchor and Backup as the endpoint. All four paths go through API gateway and end with Database → Backup. The longer pair detour through Queue and Worker. Analytics never lights up.

| Path | Before API gateway | Between API gateway and Database | Hops |
| --- | --- | --- | ---: |
| 1 | Balancer | Direct | 4 |
| 2 | Auth | Direct | 4 |
| 3 | Balancer | Queue → Worker | 6 |
| 4 | Auth | Queue → Worker | 6 |

Now pin Web app and choose Accounts. Auth can reach Accounts, but Web app cannot reach Auth. Show **No path from Web app to Accounts**. Retain the endpoints and dim every arrow. Choose Backup instead. Two paths remain via Balancer, one direct from API gateway to Database and one via Queue and Worker.

## What counts as a path?

Use the original ordered graph. Follow arrows **from the pin to a different endpoint**, even if the previous Trace view was Upstream. Stop at the endpoint and never repeat a node within a path. A different path can reuse any step or arrow. Order complete answers by increasing hop count, breaking ties lexicographically by the numeric sequence of edge positions. Use that order for the path numbers. Keep the drawing in its original order.

In the [cycle](trace.md#a-cycle-and-a-shortcut) pin Check and choose Done. Check → Retry → Check revisits Check and cannot qualify. Both arrows from Retry to Done do qualify. They give two paths with identical labels. Compare their [edge positions](protocol.md#path-comparison-sample) and light just one lane when it is selected. From Start to Done the direct arrow comes first, even though its position is 5. From Check to Start there is no path. Positions identify unnamed lanes within one graph. Stable names across edits belong to [#138](https://github.com/Rfaering/Asrai/issues/138) and can stay deferred.

### Where to stop

```text
flowchart LR
a --> b --> c --> d --> e --> f
a --> b
b --> c
c --> d
d --> e
e --> f
```

Every hop has two lanes. From a to e there are exactly 16 paths. Show all 16 and let the reader select any one. To f there are 32. Stop once a seventeenth distinct path proves the answer exceeds the display limit. Report **More than 16 paths** and offer another endpoint. Show neither a partial list nor a partial highlight. Retain both endpoints without pulses, as for no path. Choosing e must work immediately.

The proposed limit keeps comparison manageable and bounds the result in a branching graph. Apply it to previews too. Avoid exploring every dead end, for example by checking that the remaining graph can still reach the endpoint without revisiting a step. Keep the existing process time and output limits. A timeout is a failed check and cannot establish overflow.

## Keep a deliberate selection separate from a preview

- Offer Compare paths only with a pinned Trace. Ordinary activation still transfers the pin until the reader enters comparison. Suspend the earlier trace and emphasize only the anchor while waiting. Preview another step on hover or keyboard focus. Leaving or blurring the current preview returns to waiting. Ignore stale departures.
- Click, tap or press Enter to lock the endpoint and start in All. Hover and focus cannot dislodge a lock. Activating a different endpoint replaces it and resets to All. Keep the anchor fixed. Escape backs out of comparison in one step, even from a numbered path. A second Escape clears the pin. Empty canvas clears everything back to rest.
- Expose the endpoint labels, exact count or explicit limit, current choice and hop counts outside the SVG. Make choices keyboard and touch accessible with visible focus and an announced status. Distinguish parallel choices by number even when labels match. Offer individual choices only for complete nonempty answers.
- Use the heavy selection outline on both ends. Use outgoing orange for intermediate steps and each included arrow, port and tip. Dim other elements as in [quiet focus](quiet-focus.md). Keep the [pin beat](pinned-flow.md#a-proposed-beat) and its elapsed time through view and choice changes. Only locked routes may pulse in comparison. Send one dot per distinct highlighted arrow in model order, moving in its own direction. Reduced motion keeps the same result without dots. Possibility never earns a completion mark.
- Keep computation separate from painting and the viewer clock. Preserve the source, static model, layout, fills, labels, targets and exports. Use ungrouped rectangles and simple directed arrows at native scale. Folding, authored scenarios, path ranking by cost and changing the source are outside this increment.

## How to reject a wrong result

The [cases](../fixtures/flowchart/cases.json) pair static exports with [Preview](protocol.md#path-comparison-sample). Mermaid 11.17.2 checks only the static inputs. Asrai supplies the interaction. The explorer samples the first locked pair in All at 800 ms, including the overflow state. Reject a missing or extra route, incorrect order, reverse traversal, merged parallel lanes, extra shortcuts, duplicated pulses, stale motion, changed geometry or a lost anchor. Check both motion settings and exact restoration after Escape.

In the implementation PR also exercise the mounted controls with real pointer, keyboard and touch. Verify focus, announced results, selection after an empty or excessive answer, clock continuity, live reduced motion changes, disposal and positions before, during and after comparison. Include a large branching stress case and report rendering cost, interaction latency, frame cost and runtime bytes under stated conditions. Measurements remain advisory.

## Website impact

Decision: Extend a guide
Guide: Decisions
Try: Compare the two ways to reach Pickup and identify where the branches rejoin.

Keep the guide separate until engine acceptance and a compatible website pin.
