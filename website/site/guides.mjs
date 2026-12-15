export const guides = [
  {
    slug: 'decisions',
    name: 'Decisions',
    summary: 'Draw both answers to a question and loop back for another check.',
    title: 'Is the birthday cake ready?',
    intro: 'Use the toothpick test to draw two possible outcomes, then show what happens when the cake needs another five minutes.',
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
    intro: 'Follow a parcel from the shop to your door. Start with one change of state, move the parcel, then put the whole delivery in motion.',
    steps: [
      {
        title: 'Light up the shop',
        explanation: 'Start with `animated-flowchart LR`. The `animation` block puts events on a timeline. `at 500ms activate shop` highlights the shop half a second after you press Play.',
        exercise: 'Press Play, then drag the slider back across the half-second mark. Preview through 2500 ms.',
        durationMs: 2500,
        source: `animated-flowchart LR
  shop(Shop) --> depot(Depot)

animation {
  at 500ms activate shop
  at 1800ms complete shop
}`,
      },
      {
        title: 'Send the parcel to the depot',
        explanation: 'Use `move` to select an existing arrow by its two names. The marker leaves the shop at `500ms` and reaches the depot at `2000ms`. The arrival cue lights up the depot.',
        exercise: 'Move the departure to 1200ms and replay. The parcel has less time to cover the same distance. Preview through 2800 ms.',
        durationMs: 2800,
        source: `animated-flowchart LR
  shop(Shop) --> depot(Depot)

animation {
  at 0ms activate shop
  move shop -> depot from 500ms to 2000ms
  at 2000ms complete shop
  at 2000ms activate depot
}`,
      },
      {
        title: 'Complete the delivery',
        explanation: 'Add a second stop. `with handoff` eases the parcel out of one rounded step and into the next. Use it on both moves and keep their time intervals separate. `over 300ms` draws a check gradually.',
        exercise: 'Move the second departure from 2700ms to 3500ms. Watch the parcel wait longer at the depot. Preview through 5500 ms.',
        durationMs: 5500,
        source: `animated-flowchart LR
  shop(Shop) --> depot(Depot) --> home(Home)

animation {
  at 0ms activate shop
  move shop -> depot from 300ms to 1900ms with handoff
  at 1900ms complete shop over 300ms
  at 1900ms activate depot
  move depot -> home from 2700ms to 4400ms with handoff
  at 4400ms complete depot over 300ms
  at 4400ms activate home
  at 4900ms complete home over 300ms
}`,
      },
    ],
  },
  {
    slug: 'grouping',
    name: 'Grouping',
    summary: 'Put related steps together and nest smaller groups inside them.',
    title: 'How does a café order reach you?',
    intro: 'Group the work at the counter, pass the order to the kitchen and show who handles each part of the order.',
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
        title: 'Pass the order to the kitchen',
        explanation: 'Add a second group. After both groups close, write `pay --> cook` to join two steps across the boundary.',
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
