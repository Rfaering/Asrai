import { cafeSource } from './cafe-source.mjs';

export const guides = [
  {
    slug: 'decisions',
    name: 'Decisions',
    summary: 'Compare two café routes, then draw a decision and loop back to the oven.',
    steps: [
      {
        title: 'Two paths to Pickup',
        explanation: 'Pin Order desk and select Trace. Choose Compare paths, then Pickup to lock both routes.',
        exercise: 'Switch between 1 and 2. Barista and Kitchen both lead to Pack order. Why do two three-hop routes light up only five arrows? Press Escape to return to the trace.',
        source: cafeSource('dark'),
        compare: true,
      },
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
        explanation: 'Use parentheses around `Timer` to round the first step. Chain arrows to connect the timer, the toothpick test and the question.',
        exercise: 'Follow Yes once, then No. Change “Add frosting and candles” to “Add strawberries”. The loop stays the same.',
        source: `flowchart LR
  timer(Timer) --> test[Check the toothpick] --> wet{Wet batter?}
  wet -->|Yes| bake[Bake 5 min]
  bake --> test
  wet -->|No| cool[Cool on a rack] --> party[Add frosting and candles]`,
      },
      {
        title: 'Two arrows, one destination',
        fitSmall: true,
        explanation: 'Count the arrowheads touching the left edge of Check cake. Which one comes from Let it cool?',
        exercise: 'Remove the cooling branch and follow the remaining arrow. Open the source and restore the branch to see how both lines point to the same `check` step.',
        source: `flowchart LR
  bake[Back to the oven] --> check[Check cake]
  cool[Let it cool] --> check`,
        change: {
          apply: 'Remove cooling branch', undo: 'Restore cooling branch',
          from: '\n  cool[Let it cool] --> check', to: '',
        },
      },
    ],
  },
  {
    slug: 'grouping',
    name: 'Grouping',
    summary: 'Put related steps together and nest smaller groups inside them.',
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
        explanation: 'What does the cashier give you after you pay? Follow the arrow from Pay to the receipt. Use `shape: doc` for the wavy edge.',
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
    summary: 'Compare palettes, tint one step and give café stations their own icons.',
    steps: [
      {
        title: 'Compare diagram styles',
        explanation: 'Compare four palettes on the same recipe, in light or dark mode.',
        exercise: 'Pin Mix to see what goes into each glass. Rename Mix to Stir in the source, then change styles. The recipe stays yours.',
        palettes: true,
        source: `flowchart LR
  lemons[Lemons] --> squeeze[Squeeze] --> mix[Mix]
  sugar[Sugar] --> syrup[Make syrup] --> mix
  water[Water] --> chill[Chill] --> mix
  mix --> ice[Add ice] --> serve[Serve]
  mix --> mint[Add mint] --> serve`,
      },
      {
        title: 'Give the steps a fill',
        explanation: 'Place a settings block between two lines of `---` before the chart. Set `theme` to `base`, then use `primaryColor` to fill every step. Keep the quotes around the color.',
        exercise: 'Change `#fff095` to `#ffcfde` for pink lemonade.',
        source: `---
config:
  theme: base
  themeVariables:
    primaryColor: "#fff095"
    primaryTextColor: "#3d341b"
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
    lineColor: "#638672"
---
flowchart LR
  a(Squeeze) --> b[Mix] --> c(Serve)`,
      },
      {
        title: 'Tint just one step',
        explanation: 'Mix stands out from Sale. Remove the tint and watch the outlines and arrows stay in place.',
        exercise: 'Open the source and switch the tint on and off. The `style` line names just one step. Change `b` to `sale` on that line to move the color.',
        source: `flowchart LR
  a(Squeeze) --> b[Mix] --> c(Serve) --> sale[Sale]
  style b fill:#ffeecc`,
        tint: { light: '  style b fill:#ffeecc', dark: '  style b fill:#80481c' },
        change: {
          apply: 'Remove tint', undo: 'Tint Mix',
          from: '\n  style b fill:#ffeecc', to: '',
        },
      },
      {
        title: 'Make room for a longer label',
        explanation: 'Give Order desk a longer label. Watch the box grow while the letters stay the same size.',
        exercise: 'Follow the arrows from Mobile app to Kitchen. Open the source with the full name showing and try a label of your own inside the quotes. On a phone, swipe across the diagram to read the whole line.',
        source: `flowchart LR
app[Mobile app] --> desk[Order desk] --> kitchen[Kitchen]`,
        change: {
          apply: 'Use long label', undo: 'Use short label',
          from: 'desk[Order desk]', to: 'desk["Café Østerbro — Vérification des commandes à emporter"]',
        },
      },
      {
        title: 'Give each station an icon',
        fitSmall: true,
        explanation: 'Look for the cup at Barista and the chef hat at Kitchen. Hide the icons to see how much room each one takes.',
        exercise: 'Show the icons and open the source. Remove just `icon food chef`. Which box gets narrower? Barista keeps its tint because the `style` line is separate.',
        source: `flowchart LR
bar[Barista] --> food[Kitchen]
style bar fill:#b1e0cf
icon bar coffee
icon food chef`,
        tint: { light: 'style bar fill:#b1e0cf', dark: 'style bar fill:#35655a' },
        change: {
          apply: 'Hide icons', undo: 'Show icons',
          from: '\nicon bar coffee\nicon food chef', to: '',
        },
      },
    ],
  },
];
