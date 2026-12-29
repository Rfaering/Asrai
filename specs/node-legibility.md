# FC052 · Node spacing and legibility

[Node review #197](https://github.com/Rfaering/Asrai/issues/197) · [Visual reference #195](https://github.com/Rfaering/Asrai/issues/195) · [Executable cases](../fixtures/flowchart/cases.json) · [Acceptance](accepted.json)

## What changes when the label grows?

```text
flowchart LR
app[Mobile app] --> desk[Order desk] --> decide{Ready?} --> store[(Orders)]
other[Mobile app] --> desk
```

Replace only `desk[Order desk]` with `desk["Café Østerbro — Vérification des commandes à emporter"]`. Expect one wider desk with its full text on one line. Both Mobile app nodes still feed it. Keep their distinct IDs, the four arrows, the sloping sides of Ready? and the lid of Orders. Retain the diamond attachment guarantees of [FC051](flowchart-core.md#offset-diamond-attachments-fc051).

The designer can change the label without giving coordinates, adding a style directive or choosing a smaller font. Layout owns bounds and routes. Rendering paints the same scene in each context. Keep the existing source language, rejection rules and ordered graph. No icon, interaction, animation, group, new connector geometry or additional syntax belongs to this increment.

## Automatic examples

Both complete LR inputs come from the plain text blocks in #195. They have no hand positions. The other three fixtures are authored here. The pinned Mermaid 11.17.2 observations check recognition, topology and visible coverage. Spacing and paint are Asrai decisions. The prototype's positions and font files are outside the contract.

| Case | Expected observation | Primary explorer view |
| --- | --- | --- |
| `nodes-cafe` | All 20 nodes and 20 edges survive. Compare Mobile app and Order desk. Follow both branches to Pack order. | Light |
| `nodes-services` | 15 nodes and 17 edges. API gateway retains inputs from Auth and Balancer and outputs to Cache, Database and Queue. | Dark |
| `nodes-order` | The example above has five nodes including two distinct Mobile app labels. | Standalone |
| `nodes-long` | The desk grows by at least 160 units compared with the short control. Its label does not shrink. | Light |
| `nodes-author` | The four explicit FC015 colors override the matching roles in every context. Compare geometry to the plain short control. | Dark |

For each case, run validation, ordered parsing, layout, rendering and a fresh-process repeat. Review the primary export in the explorer and compare the other paints using the same source. The render check also evaluates both alternate exports. The [registry](capabilities.json) puts FC052 at priority 41 after FC010, FC015, FC028 and FC051. [FC053](connector-routing.md) reuses both complete inputs and all three paints for its connector review.

## Layout and measured type

- Keep finite boxes inside the scene. Require width at least 96 and height at least 56. Ordinary steps are 56–68 high around the prototype's 62. Leave a gap of at least 20 on at least one axis between every pair. Each arrow in these acyclic examples goes right with at least 20 units between boxes.
- Use one visible 16-unit text label per node, with fill only and no stroke. Give the root unitless width and height matching the viewBox and no transform. In pinned Chromium measure the actual text and shape rectangles at intrinsic size and at 75% (12 CSS pixels nominal type). At each scale require at least 16 horizontal and 12 vertical units of clearance on **each** side. Opposing margins may differ by at most 4 horizontally and 6 vertically. Scale these limits and the minimum 14-unit measured line height with the image. Keep positive width.
- Test the label rectangle with four extra units on all sides against the filled contour. Keep it below the cylinder lid. The diamond must be a four-vertex decision, even if a rectangle could fit the same label. The cylinder retains its curved body and elliptical top. Test semantic attachment in the scene and actual attachment in the drawing independently.
- Compare `layout` with the scene returned by `render`. Keep identical geometry and accessible title across paints. Emit inert, self-contained SVG with its own dimensions, viewBox, image role, nonempty title, visible text and local markers. Require repeatable output for each paint. No network resources, external fonts, scripts, stylesheets or hidden replacement text.

## Render contexts

Pass the optional `colorScheme` on a v1 static `render` request, outside the source. Use `"light"` or `"dark"` for the two studies. Ordinary steps in these views have soft corners of radius 12–18 and weight 600 labels. Keep the semantic shape `rect`. For an ordinary standalone export omit the field. Retain the existing square steps, regular weight and FC015 defaults while applying the same sizing and legibility checks. Each of the three results can be saved on its own. Use a fine 1–1.5 unit stroke on node outlines.

| Request | Canvas | Node | Text | Outline | Connector and tip |
| --- | --- | --- | --- | --- | --- |
| Light | #F4F6ED | #FFFFFF | #17271F | #A8BAAE | #798D82 |
| Dark | #10201C | #20352E | #F2F7EF | #52695F | #80988D |
| Omitted | #FFFFFF | #EFF6FF | #172B44 | #31577D | #475569 |

In the author control use #E8F4F1, #143D37, #246A60 and #54736E for node, text, outline and connector respectively. Keep the requested canvas. No other scheme values, automatic system theme detection or changes to timed rendering are specified.

## Failure examples and limits

A 96 × 48 step that shrinks Mobile app to 8 units fails even when its text fits. Moving Order desk to the right until it clips fails the drawing check. A square polygon with the decision's bounding box fails the outline check. A label that fits that box but crosses the diamond slope fails the contour check. Merging both Mobile app nodes fails the graph check.

These samples exercise the two requested graphs and a bounded edit. Font metrics vary by host. The thresholds catch clipping, crowding and scale changes. Independent visual review still judges optical balance, including normal and small sizes. No claim is made about arbitrary fonts, routing quality or other diagram types.

## Website impact

Decision: Extend a guide
Guide: Styling
Try: Change Order desk to a longer label and compare spacing and legibility without adding a style directive.
