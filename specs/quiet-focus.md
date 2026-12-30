# FC055 · Follow one node's immediate connections

[Issue #200](https://github.com/Rfaering/Asrai/issues/200) opens the Explore work in [#195](https://github.com/Rfaering/Asrai/issues/195). Priority 45 follows accepted FC054, including the spacing, routing and fill work underneath it. This specification proposes a viewer behavior. Only [accepted IDs](accepted.json) record delivery.

## Start with the café

```text
flowchart LR
  app[Mobile app] --> account[Account] --> points[Loyalty] --> rewards[Rewards] --> coupon[Voucher]
  app --> desk[Order desk] --> bar[Barista] --> pack[Pack order] --> pickup[Pickup]
  kiosk[Kiosk] --> desk --> food[Kitchen] --> pack --> deliver[Delivery]
  counter[Counter] --> desk --> payment[Payment] --> receipt[Receipt] --> email[Email]
  desk --> inventory[Inventory] --> restock[Restock] --> supplier[Supplier] --> shipment[Shipment]
```

Open this ordinary source in the optional viewer with automatic layout. Hover Order desk or Tab to it. Three blue arrows arrive from Mobile app, Kiosk and Counter. Four orange arrows leave for Barista, Kitchen, Payment and Inventory. Give the seven neighbors matching outlines. Emphasize Order desk most strongly. Dim everything else, including Pack order and Receipt. The edge from Mobile app to Account also dims, even though Mobile app stays bright.

Move directly to Pack order. Barista and Kitchen now feed it. Pickup and Delivery are its outputs. The old selection must disappear immediately. Leave the diagram to recover the exact authored drawing.

## Input and scope

- Offer one named, keyboard-focusable target per node in first mention order, over its scene bounds. Use the node ID for identity, its visible label for the accessible name and a visible native keyboard focus indicator. Keep the order and targets stable across repaints. Tab and Shift+Tab move normally.
- The latest pointer entry or focus owns the preview. Leaving or blurring that owner clears it. An older input leaving cannot cancel the newer one. Track the input kind as well as the ID. Escape clears either preview without moving keyboard focus. A new entry or focus is required to restart it. Never revive an older selection.
- Apply one immediate paint change, including under reduced motion. No moving markers, running dashes, timeline, playback, completion checks or layout changes. No pinning, trace, fold, scenarios, touch gestures or new diagram syntax. The examples cover ungrouped rectangles and simple directed arrows. Additional stroke families, parallel lanes and two-way pairs remain outside this increment.
- Preserve the original source, ordered graph, scene and static export. Preserve every label, icon, fill, arrow shape, attachment and path. The viewer owns event listeners and transient state. Ordinary rendering and exported SVG stay inert. See [the boundary decision](../docs/decisions/0004-viewer-input.md).

## Paint at the original scale

| Element | Light | Dark | Stroke width |
| --- | --- | --- | --- |
| Focused outline | `#215f47` | `#d9fd79` | 4 |
| Incoming outline and arrow | `#126183` | `#7ed9ff` | 2.5 |
| Outgoing outline and arrow | `#9b420c` | `#ffb576` | 2.5 |

Change the stroke and width of the corresponding node shape and incident edge path. Color the existing arrowhead and any source dot to match the shaft. Distinct tip shapes and the heavier focus outline keep the meaning visible without relying on hue. Set `opacity="0.35"` on each unrelated node group and unrelated edge path. Keep the canvas untouched.

For these exercises use the existing static SVG structure. The comparator checks XML node equality after accounting for those attributes. Local marker copies in the root definitions may use distinct IDs. Resolve each reference to an otherwise unchanged marker with the designated fill. Use the table's literal attribute values. At rest or after clearing, restore the original SVG string exactly.

## Executable examples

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

The [four exercises](../fixtures/flowchart/cases.json) reuse the complete accepted sources. Each has a static render check and a [preview replay](protocol.md#optional-viewer-preview). Each checks **both** input methods and motion settings. The explorer shows the named sample for comparison with the static view.

| Case | Explorer sample | Distinguishing check |
| --- | --- | --- |
| focus-cafe | Light, hover Order desk | Three inputs and four outputs, then switch to Pack order |
| focus-services | Dark, keyboard API gateway | Balancer and Auth feed Cache, Database and Queue through the gateway. Backup and Worker stay dim. Switch to Database. |
| focus-authored | Light, keyboard Barista | Keep the authored `#758785` fill, coffee and chef icons. Kitchen is the only output. |
| focus-repeat | Dark, hover the second Mix | Distinguish `b` from `icon` despite identical labels. Keep the long accented label intact. |

Fail a stale highlight, wrong arrow color, second-hop emphasis, hidden label, changed geometry or incomplete restoration. Recheck the static operations after replay. The pinned Mermaid 11.17.2 observations cover only source recognition. Both full graphs parse there. The two Asrai icon inputs are rejected. The interaction expectations come from the owner’s examples.

## Implementation evidence

In the eventual engine PR, test the actual optional viewer binding, including keyboard focus visibility, stable hit targets and removing listeners when detached. Independently review that wiring alongside the replay results. On the full examples, report scene stability, rendering cost, interaction latency and added runtime size against the static baseline. State the measurement conditions. These measurements are advisory. A fresh adapter process includes startup and cannot measure live input latency.

## Website impact

Decision: Extend a guide
Guide: Decisions
Try: Focus Order desk using the pointer and keyboard and identify its immediate inputs and outputs without playback.

Keep the guide change separate until the engine is accepted and the site pins a supporting revision.
