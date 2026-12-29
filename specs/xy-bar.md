# XY001 · One vertical bar series

This proposed [#141](https://github.com/Rfaering/Asrai/issues/141) contract covers the first item in [#140](https://github.com/Rfaering/Asrai/issues/140). It uses the XY bar milestone, priority 100 and no engine dependencies. The [owner's ordering](https://github.com/Rfaering/Asrai/issues/195) defers XY001 and its website example. Its checks remain available. A reviewed queue change and selection on main must precede implementation. Acceptance requires a later feature PR.

## Authoring

```text
xychart
  x-axis [Mon, Tue, Wed]
  y-axis 0 --> 10
  bar [3, 7, 5]
```

Use these four lines in this order, with the displayed punctuation and spacing. Support three distinct unquoted ASCII word labels (letters only) and three single digits 1–9 in a single unnamed vertical series. Each position pairs one label and value. For this example Tuesday is highest. Editing only 7 to 4 makes Wednesday highest without moving the scale.

The [authored cases](../fixtures/xy/cases.json) also vary order and pairings. Reject a missing middle number (`bar [3, , 5]`) on validation with an `ASRAI_SYNTAX` error on line 4. Unequal list lengths, quoted categories, zero or ten as data, decimals, automatic or other ranges, other orientations, configuration and additional series are outside this increment. A zero baseline is required for every positive value.

## Protocol v1

Use the existing [operations](protocol.md) and status envelope. Successful validation returns `accepted: true`, `diagramType: "xychart"` and no diagnostics. Parse returns this ordered model.

```json
{
  "type": "xychart",
  "orientation": "vertical",
  "domain": [0, 10],
  "bars": [
    {"label":"Mon","value":3},
    {"label":"Tue","value":7},
    {"label":"Wed","value":5}
  ]
}
```

Layout and render each return a scene. For example, with a 200-unit scale the heights are 60, 140 and 100.

```json
{
  "width":340, "height":260, "tenY":20, "zeroY":220,
  "bars":[
    {"label":"Mon","x":60,"y":160,"width":40,"height":60},
    {"label":"Tue","x":160,"y":80,"width":40,"height":140},
    {"label":"Wed","x":260,"y":120,"width":40,"height":100}
  ]
}
```

Use finite top-left SVG units within a positive canvas up to 10,000 per side. The two tick positions are inside the canvas, at least 10 units apart. Keep bars contained and separated left to right with each dimension at least one unit. For each value `v`, check both `y + height = zeroY` and `y = zeroY − v × (zeroY − tenY) / 10` within 0.01 unit. This catches an incorrect scale even if all ratios between bars are correct.

## Drawing and evidence

Render returns the scene and deterministic inert SVG. The browser applies the shared safety checks and then measures a small, flat SVG vocabulary for this first case. It sorts by position and checks the same geometry independently, including agreement with the returned scene within 0.01 unit.

- Use one SVG root with namespace, numeric width and height, matching `viewBox="0 0 W H"` and `role="img"`. Give it a direct `title` with the ordered pairs joined by comma and space, e.g. `Mon: 3, Tue: 7, Wed: 5`.
- Use three filled `rect` elements with x, y, width and height. Two horizontal `line` elements span all three bars at 0 and 10 with stroke width 1–2. Use five `text` elements. Center the endpoint numbers vertically within 3 units of their rules on the left. Center each category within 2 units of its bar below zero. Keep text boxes at least 8 units high, fully contained and disjoint.
- Use direct children and simple presentation attributes only. Each text element uses a single x and y position for the whole label. Text supports fill, font-size, font-family, text-anchor and dominant-baseline. Use opaque fills and strokes distinguishable from white (at least one RGB channel at most 230). No groups, transforms, hidden marks, extra shapes or active content. The [browser checks](../reference/tests/xy.test.mjs) use fixed test responses to challenge these rules.

## Reference and scope of comparison

The [public XY syntax](https://mermaid.js.org/syntax/xyChart.html) and pinned Mermaid 11.17.2 informed these independently authored examples. Run `npm run reference:verify` to parse and measure the rendered reference. The observer derives values from bar tops and scale ticks, with no chart database access. On Chromium 159.0.8154.6 in the original probe the ticks were 451 units apart. The rectangles extended 8 units below the zero tick. The owner chose a true zero baseline in Asrai. Reference padding, colors and pixel dimensions are observations only.

## Website impact

Decision: Add an example
Story: Compare café orders on Mon, Tue and Wed, then change Tuesday from 7 to 4.
Skill: Read and edit one vertical bar series against a fixed zero baseline.
Gap: The flowchart guides do not teach quantitative comparisons.
Follow-up: #142
