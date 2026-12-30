# FC057 · Trace from a pinned node

[Issue #202](https://github.com/Rfaering/Asrai/issues/202) follows [pinning](pinned-flow.md) in the [owner’s order](https://github.com/Rfaering/Asrai/issues/195). This proposal has priority 47 and depends on accepted FC056. See [accepted IDs](accepted.json) for delivery.

## Which steps can an order reach?

```text
flowchart LR
  app[Mobile app] --> account[Account] --> points[Loyalty] --> rewards[Rewards] --> coupon[Voucher]
  app --> desk[Order desk] --> bar[Barista] --> pack[Pack order] --> pickup[Pickup]
  kiosk[Kiosk] --> desk --> food[Kitchen] --> pack --> deliver[Delivery]
  counter[Counter] --> desk --> payment[Payment] --> receipt[Receipt] --> email[Email]
  desk --> inventory[Inventory] --> restock[Restock] --> supplier[Supplier] --> shipment[Shipment]
```

Hover over Order desk. Only its immediate connections stand out, with no motion. Click, tap or press Enter to pin it. Switch from **Focus** to **Trace** without selecting the desk again. The same automatically laid out drawing now answers three questions.

| View | Question | Distinct other nodes | Arrows |
| --- | --- | ---: | ---: |
| Focus | What touches Order desk? | 7 | 7 |
| Upstream | What can reach it? | 3 | 3 |
| Downstream | What can it reach? | 12 | 13 |
| Both | What can reach it or be reached from it? | 15 | 16 |

Mobile app, Kiosk and Counter feed the desk. In Downstream, Barista and Kitchen both lead to Pack order. Count that step once and keep both arrows. Pickup and Delivery bring this branch to five steps. Payment through Email adds three. Inventory through Shipment adds four.

Try Both. The Mobile app arrow into Order desk lights up. Its arrow to Account stays dim, as do Loyalty, Rewards and Voucher. Following a predecessor’s other departures would incorrectly include Perks. Switch back to Focus. The desk stays pinned, Pack order fades and only the seven original arrows carry pulses.

## One anchor, two directed walks

Use the original ordered semantic graph. Start each walk at the pin. Walk incoming arrows for Upstream and outgoing arrows for Downstream. Both is the union of **two separate walks from the same anchor**. Never change direction midway. Keep every traversable arrow, including one leading to an already reached node. Stop expanding a node once visited in that direction. Exclude the anchor from the result count even on a return path. Use node IDs for membership and original edge positions for arrows. Preserve source order in the [response](protocol.md#trace-sample).

A node with no matches is still selected. Report zero and dim all other nodes and arrows. Show the selected direction and distinct count to the reader, including keyboard and assistive technology users, outside the drawing. Do not count paths or assign completion marks. A visible connection describes a possibility.

### A cycle and a shortcut

```text
flowchart LR
s[Start] --> a[Check] --> b[Retry] --> a
b --> t[Done]
b --> t
s --> t
i[Idle]
```

Check → Retry sets the left-to-right order for this reciprocal pair, with the same minimum gap of 20 drawing units. Retry → Check points back across that gap. Keep both paths attached to their own source and target.

Pin Check. In Focus, Retry has a blue outline because it feeds Check. In Both its outline turns orange because it also receives an arrow from Check. Upstream contains Start and Retry. Downstream contains Retry and Done. Both contains three other nodes. Keep both directions of the cycle and both copies of Retry → Done. Start → Done bypasses Check and stays dim even in Both. The five highlighted arrows have zero-based indices 0 through 4.

Transfer to Start. Upstream is empty. Downstream includes Check, Retry and Done with all six arrows. Done gives the reverse result. Idle is isolated in every direction. These examples need no authored edge names. [#138](https://github.com/Rfaering/Asrai/issues/138) stays deferred. Choosing an endpoint or comparing individual paths belongs to [#203](https://github.com/Rfaering/Asrai/issues/203).

### A second branch in dark mode

Use the full [web services example](pinned-flow.md#try-a-longer-route) with its automatic layout. Pin API gateway. Upstream has five steps, including Web app, Mobile and Partners. Downstream has six, including Worker and Backup. Both keeps eleven. Accounts stays dim even though Auth feeds it. Cache lights up, but the arrow from Assets to Cache stays dim. Transfer to Web app. Its ten downstream nodes include CDN and Assets, and still exclude Accounts.

## Keep the pin and the drawing

- Start in Focus. Entering Trace defaults to Both. Offer Upstream, Downstream and Both, with visible selection and keyboard-operable controls. A direction change keeps the current anchor. Returning to Focus restores [FC056](pinned-flow.md) on that anchor. Changing views with no pin does not select a node.
- Without a pin, hover and keyboard focus retain [quiet one-hop paint](quiet-focus.md#paint-at-the-original-scale) in every view. While pinned, neither can replace the anchor. Activating another node transfers the pin in the current view. Activating the same node again, pressing Escape or using empty canvas clears it to rest without reviving an earlier preview. Keep the chosen view.
- Reuse the heavier selection outline, incoming blue and outgoing orange, including ports and tips, and dim unrelated elements exactly as in quiet focus. In a single direction use its color for the entire walk. In Both, give a shared cycle node one orange outline. For arrows in both walks use blue on returns to the anchor and orange on the others. This tie-break keeps the two arrows at Check distinguishable. Preserve every arrow’s original orientation.
- Only a deliberate pin enables the [FC056 beat](pinned-flow.md#a-proposed-beat). Each included arrow carries one pulse traveling from its own source to its tip, even upstream. All traverse simultaneously. Preserve elapsed time when switching views, reset it on transfer and remove stale pulses immediately. Reduced motion keeps the same result and static directional paint without dots. No flashing checks or authored timeline.
- Preserve source, model, scene, native-scale targets, visible focus, labels, fills and static exports. Keep reachability separate from painting and from the viewer clock. This increment covers ungrouped rectangular steps and simple directed arrows. Folding, scenarios and changes to layout are outside this proposal.

## What must fail?

The [fixtures](../fixtures/flowchart/cases.json) supply ordered node answers for eight anchors. The evaluator derives which arrows participate from these sets and the sealed graph. A separate test checks those answers by walking the graph. The pinned Mermaid 11.17.2 reference checks the static inputs only. Trace is an Asrai interaction.

Compare SVG and Preview in `trace-cafe`, `trace-services` and `trace-cycle`. The explorer displays Both at 800 ms. The [exercise](../evaluation/lib/trace.mjs) replays view changes, pin transfer, clearing and quiet recovery under both motion preferences. After Escape, pin again with Enter and transfer by tap. Downstream must survive both actions. Reject the wrong direction, a forgotten pin, a repeated node, a missing arrow, an extra shortcut, changed geometry, a displaced pulse, motion during quiet preview or a changed export. A cycle that fails to terminate is subject to the same process limits as every other request.

Replay checks results for supplied events. In the implementation PR also test the mounted controls with real pointer, touch, Tab, Enter and Escape, accessible direction and count, focus retention, a controlled clock, live reduced motion and disposal. Compare target positions before, during and after tracing. Report render cost, selection latency, frame cost and runtime bytes under stated conditions. These measurements are advisory.

## Website impact

Decision: Extend a guide
Guide: Decisions
Try: Compare immediate neighbors with every downstream step after Order desk.

Keep delivery separate until acceptance and a compatible website pin.
