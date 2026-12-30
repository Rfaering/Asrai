# FC056 · Pin one node and follow its arrows

[Issue #201](https://github.com/Rfaering/Asrai/issues/201) follows [quiet focus](quiet-focus.md) in the [owner’s order](https://github.com/Rfaering/Asrai/issues/195). Priority 46 requires accepted FC055. This proposal sets the checks for the next implementation. See [accepted IDs](accepted.json) for delivery.

## Which orders reach the kitchen?

```text
flowchart LR
  app[Mobile app] --> account[Account] --> points[Loyalty] --> rewards[Rewards] --> coupon[Voucher]
  app --> desk[Order desk] --> bar[Barista] --> pack[Pack order] --> pickup[Pickup]
  kiosk[Kiosk] --> desk --> food[Kitchen] --> pack --> deliver[Delivery]
  counter[Counter] --> desk --> payment[Payment] --> receipt[Receipt] --> email[Email]
  desk --> inventory[Inventory] --> restock[Restock] --> supplier[Supplier] --> shipment[Shipment]
```

Compare the automatic layout at rest, while hovering Order desk and after selecting it. Hover or Tab alone gives the quiet one-hop view. Click, tap or press Enter on Order desk. Three blue pulses travel from Mobile app, Kiosk and Counter **to** the desk. Four orange pulses leave it for Barista, Kitchen, Payment and Inventory. Pack order, Receipt and the link from Mobile app to Account stay dim. No step earns a completion check.

Move the pointer to Pack order. The seven pulses still belong to Order desk. Select Pack order. The old pulses vanish immediately. Two arrivals from Barista and Kitchen and two departures to Pickup and Delivery start at their own sources. Select Pack order again to return to the exact resting drawing.

## Pin and clear

- Use the existing named targets, source order and visible native keyboard indicator. A primary click, a tap or one Enter press on a target activates it once. Ignore auto-repeat and avoid processing a synthetic click a second time. Tab and Shift+Tab still move focus normally.
- With a pin, pointer entry, departure, focus and blur neither replace the selection nor restart its clock. Selecting a different target transfers the pin and starts a fresh cycle. Maintain at most one pin.
- Activate the same target, click or tap empty canvas, or press Escape to clear. Cancel outstanding motion immediately on clear, transfer or detach. Never revive an older preview. Escape leaves keyboard focus in place. A fresh entry or focus can preview again.
- Preserve the [quiet paint](quiet-focus.md#paint-at-the-original-scale), including arrow tips and dimming, for the pinned node. With reduced motion, keep that directional highlight and omit all pulses. Use the same selection and clearing rules. Preserve source, model, scene, paths, labels, fills, target positions and static export throughout.

## A proposed beat

Every incident arrow carries one solid circle of radius 4 in the shaft color. The circles start together. For 0 through 1,600 ms inclusive, the center is at `elapsed / 1600` of the **drawn path length**, measured from its source to its tip. A longer path covers more distance in the same time. This keeps arrivals together without assigning a separate timeline to each link. From just after 1,600 ms until 2,000 ms the drawing holds the highlight alone. Repeat every 2,000 ms while pinned.

| Cycle time | What to see |
| --- | --- |
| 0 ms | Centers at the source ports |
| 400, 800 and 1,200 ms | One quarter, halfway and three quarters along each curve |
| 1,600 ms | Centers at the attached arrow tips |
| 1,800 ms | Clear tips, no pulses |
| 2,350 ms | 350 ms into the next traversal |

In the inert [adapter sample](protocol.md#pinned-viewer-sample), append circles directly under the SVG root after the drawing in incident edge order. Each empty circle has exactly `data-edge-source`, `data-edge-target`, `cx`, `cy`, `r="4"` and `fill`. Use decimal coordinates within 0.25 drawing units on each axis of Chromium's point at the specified length. Use the literal directional fill for the scheme. Remove all circles during the hold, under reduced motion and after clearing. The remaining XML must match FC055's corresponding view. At rest require the exact static SVG string.

Keep input and the clock in the [optional viewer](../docs/decisions/0004-viewer-input.md). Share the sampling logic with replay and reuse tested path geometry where suitable. The exported SVG stays inert. No source changes, authored times, running dashes or new animation document. The same native-scale rectangles and simple arrows as FC055 are in scope. Parallel lanes, reachability, folding and scenarios remain separate decisions.

## Try a longer route

```text
flowchart LR
  web[Web app] --> cdn[CDN] --> files[Assets]
  web --> bal[Balancer] --> api[API gateway] --> cache[Cache]
  phone[Mobile] --> bal
  phone --> auth[Auth] --> api --> db[Database] --> backup[Backup]
  partner[Partners] --> auth --> users[Accounts]
  api --> queue[Queue] --> jobs[Worker]
  queue --> events[Analytics]
  jobs --> db
  files --> cache
```

In dark mode pin API gateway. Two blue pulses arrive from Balancer and Auth. Three orange pulses leave for Cache, Database and Queue. Watch the long bend around the Jobs branch on the way to Database. Backup stays dim. Transfer to Database. API gateway and Worker now feed it and only Backup receives a pulse.

## Evidence and failures

The [authored fixtures](../fixtures/flowchart/cases.json) reuse the full light café and dark services controls from #195. Pinned Mermaid 11.17.2 checks recognition of the static inputs only. The interaction and proposed timing are Asrai choices. In the explorer compare SVG and Preview for `pin-cafe` and `pin-services` at 800 ms with the quiet `focus-cafe` and `focus-services` previews.

The [trusted browser exercise](../evaluation/lib/pin.mjs) records mouse, keyboard and touch events and replays bounded histories with both motion preferences. It checks equivalent activations, transfer, rapid changes, toggle, canvas, Escape, quiet recovery and repeatable samples. Reject a reversed pulse, a shortcut across a bend, a missing or extra circle, stale paint, a changed scene, motion under reduced motion or any completion mark. Recheck the static responses after replay.

The bridge controls its own targets. In the implementation PR also exercise the mounted viewer with a controlled clock, real pointer, keyboard and touch input, visible focus, key repeat and a single activation per tap. Check stale callbacks after transfer, clear and detach. Compare positions throughout both full examples. Report render cost, live input latency, frame cost and added runtime bytes with the measurement conditions. These measurements are advisory.

## Website impact

Decision: Extend a guide
Guide: Decisions
Try: Pin Order desk and watch the flow arrive from the counter and leave toward the kitchen.

Keep the guide delivery separate until acceptance and a compatible website pin.
