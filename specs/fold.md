# Fold a connected group

[FC059 · #204](https://github.com/Rfaering/Asrai/issues/204) proposes a viewer action. Can I follow Kitchen through Prep even when I cannot see the three steps inside it? The [accepted list](accepted.json) records what the engine can do today.

## Try it at the café

Use automatic layout. The [owner's example](https://github.com/Rfaering/Asrai/issues/195) comes first, followed by membership declarations. Mentioning an existing node inside a group keeps its label and position in the source order.

```text
flowchart LR
  app[Mobile app] --> account[Account] --> points[Loyalty] --> rewards[Rewards] --> coupon[Voucher]
  app --> desk[Order desk] --> bar[Barista] --> pack[Pack order] --> pickup[Pickup]
  kiosk[Kiosk] --> desk --> food[Kitchen] --> pack --> deliver[Delivery]
  counter[Counter] --> desk --> payment[Payment] --> receipt[Receipt] --> email[Email]
  desk --> inventory[Inventory] --> restock[Restock] --> supplier[Supplier] --> shipment[Shipment]
subgraph Orders
  app
  kiosk
  counter
end
subgraph Perks
  account
  points
  rewards
  coupon
end
subgraph Prep
  bar
  food
  pack
end
subgraph Billing
  payment
  receipt
  email
end
subgraph Stock
  inventory
  restock
  supplier
  shipment
end
```

Pin **Order desk**, switch to Trace, choose **Compare paths** and lock **Pickup**. Both routes meet at Pack order. Fold Prep with its own control. Keep Order desk, Pickup, Delivery and every other outside box exactly where they were in the expanded, grouped drawing. The original drawing without groups can have a different layout.

| Choice | Original arrows in travel order | Arrows still bright after folding |
| --- | --- | --- |
| All | Both three-hop paths | 5 and 9 into Prep, 7 out to Pickup |
| 1 through Barista | 5, 6, 7 | 5 and 7 |
| 2 through Kitchen | 9, 10, 7 | 9 and 7 |

Arrow 11 still goes to Delivery and stays dim. The two entrances can share visible endpoints. Keep both arrows and both choices. Show the original hop counts. Paint a pulse once per highlighted visible arrow, so the shared exit still has one dot. Select **2** while folded. Expand Prep. Kitchen and Pack order light up along with their connecting arrow. Repeat with choice 2 already selected before folding. Both histories must restore the same result at the same time.

### What stays pinned?

- **A member.** Pin Kitchen in Trace with Both selected. Fold Prep. Its outline represents the hidden pin. Keep the answer for Kitchen, including its original node and edge IDs. The input from Order desk to Barista stays dim. The input to Kitchen and the exits to Pickup and Delivery stay bright. Expand to see the pin back on Kitchen.
- **The group.** Pin Prep itself with a separate group action. Emphasize the frame when open or its compact rectangle when folded. Show incoming arrows 5 and 9 and outgoing arrows 7 and 11, plus their outside neighbors. Dim the contents and internal arrows when open. This asks which connections cross the boundary. It gives no permission to enter through one member and leave through another. Escape clears this pin and leaves the fold alone.
- **Two members.** Compare Kitchen with Pack order, then fold Prep. Keep both endpoint names and the single one-hop choice. Outline Prep once. Nothing travels inside a closed group. Repeat from Barista to Kitchen. There is no path. The same compact outline now accompanies a different answer. Expand to recover the original endpoints in each case.

## Can folding invent a path?

Use the second example in the dark palette.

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
subgraph Clients
  web
  phone
  partner
end
subgraph Static
  cdn
  files
end
subgraph Access
  bal
  auth
end
subgraph Jobs
  queue
  jobs
  events
end
subgraph Data
  db
  backup
end
```

Fold Access. Web app reaches Balancer. The arrow into Accounts starts at Auth. No arrow gets you from Balancer to Auth. Comparing **Web app → Accounts** must report **No path** whether you fold before or after choosing the pair. Keep the two outlines and dim every arrow. Searching the visible diagram would give a false answer.

Compare Mobile with Backup instead. Two entries into API gateway and two ways to continue to Database give four [paths](paths.md#four-paths-then-none). Choose path 4 through Auth, Queue and Worker. With Access folded, fold Jobs separately. Keep the original six hops and the chosen route. Hide Queue → Worker and Queue → Analytics. Keep the arrows into and out of Jobs lit. The compact Access box must stay fixed when Jobs folds. Folding Jobs first and Access second gives the same drawing. Reopen either group alone. The other must stay folded. Open it too and recover the original comparison.

## Drawing and interaction rules

1. Keep membership, labels, IDs, edge order and the full ordered graph for [Trace](trace.md) and [path comparison](paths.md). Folding is local view state. Static parse, layout and SVG requests stay unchanged throughout. Do not write collapse syntax into the source.
2. Replace the frame and members with one ordinary labeled rectangle inside the old frame, using the group ID and title. Keep the canvas, every outside node and every other open frame fixed. Reroute boundary arrows to the compact outline with attached ports and tips. Preserve direction and original arrow order, including parallel lanes. Omit internal arrows. Never invent a self-loop to represent a hidden hop.
3. Map emphasis to the visible representatives only after answering on the original graph. A hidden endpoint or pin takes precedence over intermediate emphasis. Preserve the [pin clock](pinned-flow.md#a-proposed-beat), chosen direction and route. Keep quiet previews and reduced motion free of pulses. Expansion must restore the exact original selection, scene and drawing at the same elapsed time. Clearing selection leaves folds intact.
4. Give each group separate named fold/expand and pin controls. Expose expanded and pressed states, visible focus, and status text naming the hidden pin or endpoints and the original choice. Use real buttons operable by click, tap and keyboard. Keep hidden members out of navigation. Keep focus on the toggle through the change. If a focused member disappears, move focus to its group control. Expansion alone never changes the pin.

## Evidence and limits

The [cases](../fixtures/flowchart/cases.json) extend the two #195 inputs with flat groups. Mermaid 11.17.2 observes their expanded static topology and rendering only. The [fold replay](protocol.md#fold-sample) is an Asrai proposal. Compare static SVG and Preview in the explorer. At 800 ms expect the folded café in All and the unreachable pair in services. Reject shifted neighbors, lost or detached arrows, obsolete targets, invented paths, changed choices, a reset beat or a partial restoration. Exercise both motion preferences.

The implementation PR must also exercise mounted controls with mouse, touch and keyboard, focus recovery, announcements, live motion changes, disposal, repeated folds and different reopening orders. Compare positions, source and export before, during and after. Report render cost, toggle latency, animation frame cost and runtime bytes under stated conditions. Measurements remain advisory.

Start with these flat groups, ordinary rectangles and simple directed arrows. [FC042](flowchart-extensions.md#fc042) authors an outgoing arrow on a frame. [FC044](flowchart-extensions.md#fc044) authors an isolated collapsed group. Preserve those contracts separately. This proposal covers neither a combination of those syntaxes nor new edge syntax. Review individual toggles before considering Fold all, Expand all or Reveal. Nested folding and automatic reflow can wait.

## Website impact

Decision: Extend a guide
Guide: Grouping
Try: Fold Prep during a trace and reveal the original branch through Kitchen without losing the pin.

Wait for engine acceptance and a compatible website pin before delivering the lesson.
