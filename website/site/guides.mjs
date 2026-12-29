function delivery(route, handoff) {
  return `animated-flowchart LR
  shop(Shop) --> depot(Depot) --> ${route}

animation {
  at 0ms activate shop
  move shop -> depot from 300ms to 1900ms with handoff
  at 1900ms complete shop over 300ms
  at 1900ms activate depot
  move depot -> home from 2700ms to 4400ms with ${handoff}
  at 4400ms complete depot over 300ms
  at 4400ms activate home
  at 4900ms complete home over 300ms
}`;
}

export const guides = [
  {
    slug: 'decisions',
    name: 'Decisions',
    summary: 'Draw two answers, compare routes and loop back for another check.',
    title: 'Is the birthday cake ready?',
    intro: 'Use the toothpick test to decide whether to bake the cake longer. Try two ways to draw the trip back to the oven, then add a second check.',
    steps: [
      {
        title: 'Draw both answers',
        explanation: 'Start with `flowchart LR` to read from left to right. Braces `{ }` make a decision diamond. Put each answer between `|` marks on its arrow.',
        exercise: 'The toothpick comes out clean. Follow “No” to the next step. Change “Let it cool” to “Take it out”.',
        source: `flowchart LR
  wet{Wet batter?} -->|Yes| bake[Bake longer]
  wet -->|No| cool[Let it cool]`,
      },
      {
        title: 'Draw an optional route',
        explanation: 'A few crumbs cling to the toothpick. You might bake the cake a little longer. Here the dotted arrow `-.->` replaces `-->|Yes|` to show that choice.',
        exercise: 'Change `-.->` to `-->` and back. Then remove just the `>` to leave a dotted line (`-.-`). The “No” arrow stays solid.',
        source: `flowchart LR
  wet{Bake longer?} -.-> bake[Back to the oven]
  wet -->|No| cool[Let it cool]`,
      },
      {
        title: 'Emphasize the main route',
        explanation: 'This time the toothpick is covered in wet batter. Use `==>` to make the trip back to the oven stand out.',
        exercise: 'Change `==>` to `===`. The arrowhead disappears. Compare the thick line to the thin “No” arrow.',
        source: `flowchart LR
  wet{Wet batter?} ==> bake[Back to the oven]
  wet -->|No| cool[Let it cool]`,
      },
      {
        title: 'Check again after five minutes',
        explanation: 'Name the toothpick check `test`. Writing `bake --> test` takes you back to that same step. The question stays on the page even when you follow the loop.',
        exercise: 'Follow Yes on the first check and No on the next. Change the wait from 5 to 3 minutes.',
        source: `flowchart LR
  test[Check the toothpick] --> wet{Wet batter?}
  wet -->|Yes| bake[Bake for 5 more minutes]
  bake --> test
  wet -->|No| cool[Let the cake cool]`,
      },
      {
        title: 'Finish the birthday cake',
        explanation: 'Add a beginning and an ending. Parentheses `( )` give those steps rounded corners. Chain arrows on one line to connect the timer, the check and the question.',
        exercise: 'Follow Yes once, then No. Change “Add frosting and candles” to “Add strawberries”. The loop stays the same.',
        source: `flowchart LR
  timer(The timer rings) --> test[Check the toothpick] --> wet{Is there wet batter on it?}
  wet -->|Yes| bake[Bake for 5 more minutes]
  bake --> test
  wet -->|No| cool[Let the cake cool] --> party(Add frosting and candles)`,
      },
    ],
  },
  {
    slug: 'animation',
    name: 'Animation',
    summary: 'Show when a step changes and move a parcel between stops.',
    title: 'Where’s my parcel?',
    intro: 'Follow a parcel from the shop to your door. Compare the straight route with one that turns twice after the depot. Press Play or drag either slider to follow the parcel.',
    steps: [
      {
        title: 'Complete the delivery',
        explanation: 'In the `animation` block, each `move` sets a departure and arrival time. `with handoff` eases the parcel between stops. Each `complete` cue draws a check `over 300ms`.',
        exercise: [
          'Move the second departure from 2700ms to 3500ms to make the parcel wait longer.',
          'Or change `complete depot` to `deactivate depot` at 4400ms. Depot fades back to idle. Only Shop and Home finish with checks.',
          'To follow the parcel by color, press Reset. Add `highlight amber` after `with handoff` on the first move and `highlight green` on the second. Press Play. The parcel matches each arrow until it arrives, then the arrow turns gray again.',
        ].join('\n\n'),
        durationMs: 5500,
        source: delivery('home(Home)', 'handoff'),
      },
      {
        title: 'Follow a bent route',
        explanation: 'Depot now has two destinations. The parcel is going to Home, so `with routed handoff` makes it follow the arrow down before Locker and then turn right into Home.',
        exercise: 'Pause between the bends at 3.763 seconds. Remove `routed` from the second move to see why it matters. Reset restores the bent route.',
        durationMs: 5500,
        source: delivery('locker(Locker)\n  depot --> home(Home)', 'routed handoff'),
      },
    ],
  },
  {
    slug: 'grouping',
    name: 'Grouping',
    summary: 'Put related steps together and nest smaller groups inside them.',
    title: 'How does a café order reach you?',
    intro: 'Follow an order from the counter to the kitchen. See what the cashier keeps, what the customer takes away and which stations prepare the order.',
    steps: [
      {
        title: 'Put the counter steps together',
        explanation: 'Open a group with `subgraph` and close it with `end`. In `front [Counter]`, the first word is the group’s ID. The words inside the brackets are its heading.',
        exercise: 'Change the heading from “Counter” to “Front desk”. The two steps stay together.',
        source: `flowchart LR
  subgraph front [Counter]
    order[Order] --> pay[Pay]
  end`,
      },
      {
        title: 'Record the order',
        explanation: 'The cashier writes down the order before you pay. Inside `Counter`, the cylinder `[(Order book)]` shows where the café keeps that record.',
        exercise: 'Change `[(Order book)]` to `[Order book]`. Compare the two boxes, then press Reset to bring back the curved lid and base.',
        source: `flowchart LR
  subgraph front [Counter]
    order[(Order book)] --> pay[Pay]
  end`,
      },
      {
        title: 'Hand over the receipt',
        explanation: 'What does the cashier give you after you pay? Follow the arrow from the Pay box to the receipt. The wavy edge comes from `shape: doc`.',
        exercise: 'Change “Printed receipt” to “Gift receipt”. Look for the new label on the same sheet of paper inside Counter.',
        source: `flowchart LR
  subgraph front [Counter]
    order[Order] --> pay[Pay] --> slip@{ shape: doc, label: "Printed receipt" }
  end`,
      },
      {
        title: 'Pass the order to the kitchen',
        explanation: 'Go back to the two steps in the first diagram and add a Kitchen group. After both groups close, write `pay --> cook` to join two steps across the boundary.',
        exercise: 'Find the one arrow that crosses from the counter to the kitchen. What has to happen before cooking starts? Rename “Pay” to “Pay at counter”.',
        source: `flowchart LR
  subgraph front [Counter]
    order[Order] --> pay[Pay]
  end
  subgraph back [Kitchen]
    cook[Cook] --> pack[Pack]
  end
  pay --> cook`,
      },
      {
        title: 'Split the kitchen into stations',
        explanation: 'Nest two smaller groups inside `Kitchen`. Each inner group needs its own `end`. Both the sandwich and the drink must reach the pickup point.',
        exercise: 'Rename the drinks station “Coffee bar”. The kitchen still contains both stations.',
        source: `flowchart LR
  subgraph front [Counter]
    order[Order] --> pay[Pay]
  end
  subgraph back [Kitchen]
    subgraph food [Sandwiches]
      cook[Toast]
    end
    subgraph drinks [Drinks]
      brew[Brew]
    end
  end
  pay --> cook --> pickup(Pickup)
  pay --> brew --> pickup`,
      },
    ],
  },
  {
    slug: 'styling',
    name: 'Styling',
    summary: 'Choose colors for steps, labels and arrows.',
    title: 'Design a lemonade stand',
    intro: 'Keep the same three steps and change their appearance. Start with a splash of lemon yellow, then match the text, outlines and arrows.',
    steps: [
      {
        title: 'Give the steps a fill',
        explanation: 'Place a settings block between two lines of `---` before the chart. Set `theme` to `base`, then use `primaryColor` to fill every step. Keep the quotes around the color.',
        exercise: 'Change `#fff095` to `#ffcfde` for pink lemonade.',
        source: `---
config:
  theme: base
  themeVariables:
    primaryColor: "#fff095"
---
flowchart LR
  a(Squeeze) --> b[Mix] --> c(Serve)`,
      },
      {
        title: 'Make the labels easy to read',
        explanation: 'Keep the same fill. `primaryBorderColor` outlines the steps, and `primaryTextColor` changes the words inside them. Use a darker color for text on a light fill.',
        exercise: 'Try `#194234` for the text. Which version is easier to read?',
        source: `---
config:
  theme: base
  themeVariables:
    primaryColor: "#fff095"
    primaryBorderColor: "#8f600e"
    primaryTextColor: "#54370c"
---
flowchart LR
  a(Squeeze) --> b[Mix] --> c(Serve)`,
      },
      {
        title: 'Tie the palette together',
        explanation: 'Add `lineColor` to make the arrows and their tips match the rest of the design. The links and step positions stay exactly the same.',
        exercise: 'Make mint lemonade. Try `#c9efbc` as the fill and `#215c3a` for the outline and text.',
        source: `---
config:
  theme: base
  themeVariables:
    primaryColor: "#fff095"
    primaryBorderColor: "#8f600e"
    primaryTextColor: "#54370c"
    lineColor: "#397449"
---
flowchart LR
  a(Squeeze) --> b[Mix] --> c(Serve)`,
      },
    ],
  },
];
