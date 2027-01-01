# Asrai website

## Café orders

Hover or Tab to **Order desk** for a quiet look at three incoming and four outgoing connections. Click, tap or press Enter to pin it. **Trace** → **Downstream** follows twelve other steps. **Compare paths** previews a destination on hover or focus. Choose **Pickup** to lock both routes, then switch between Barista and Kitchen. Both go through Pack order. Escape returns to the pinned trace. A second Escape unpins it. Pulses indicate direction and stop with reduced motion.

**Compare paths to Pickup** goes straight to the two routes. Swipe across the diagram on a phone. Choose the percentage to fit the whole drawing. **Reset view** clears selection and restores automatic zoom. Changing the diagram theme also resets the view and swaps the preset Order desk fill. Customized colors stay as written.

In **Edit source**, rename Receipt to Bill. Change `icon bar coffee` to `icon bar whisk` and follow the diagnostic back to the error. Correct it or choose **Reset example**. Editing and visiting Guides release the current viewer. Returning from Guides restores the draft with a fresh view. Without JavaScript, the build shows the same 20 steps as a scrollable static diagram.

## Flowchart guides

Open **Guides** or follow `#guides`. Each example has a direct link and one diagram. Use **Next**, **Back** or the example menu to navigate. Open **Edit source** to see the whole example, including any theme settings. **Copy** copies that text or selects it if the clipboard is unavailable. Each example keeps a local draft through navigation, including rejected edits. Reloading starts over.

- **Decisions** (`#guides/decisions`) starts with the café. Pin Order desk and compare the paths to Pickup. Remove ` --> pickup[Pickup]` from the source. The old selection clears and the shortcut becomes unavailable. Reset, then use **Next** for the six cake exercises. In example 6, change “Add frosting and candles” to “Add strawberries”. Follow the return arrow from Bake back to the toothpick test.
- **Grouping** (`#guides/grouping`) has five exercises. In [Record the order](http://127.0.0.1:4173/#guides/grouping/2), change `[(Order book)]` to `[Order book]`. The arrow still reaches Pay. In the next example, rename “Printed receipt” to “Gift receipt”. Remove the last brace to see the diagnostic. Reset to restore the wavy document.
- **Styling** (`#guides/styling`) opens on a palette comparison. Follow the lemonade stand from a shared palette to a single tint, then explore labels and icons at the café.

## Compare one change

The button beside **Edit source** switches between two versions of the example. Open the editor to see exactly what changed. The shortcut disappears on a custom draft so it cannot overwrite your edits. **Reset example** brings it back.

| Example | What to try | What to look for |
| --- | --- | --- |
| [Tint just one step](http://127.0.0.1:4173/#guides/styling/5) | Remove and restore the tint. Try `#gggggg` on line 3. | Mix changes color. Sale, the outlines and all three arrows stay put. An invalid color clears the drawing. |
| [A longer label](http://127.0.0.1:4173/#guides/styling/6) | Use the long label, then remove its closing bracket. | Order desk grows from 133 to 554 units with one 16-unit line. Swipe to follow the arrows. Restore the bracket to recover. |
| [Café icons](http://127.0.0.1:4173/#guides/styling/7) | Hide and show the icons. Replace `coffee` with `whisk`. | Both boxes shrink by 44 units without icons. Barista stays tinted. The unknown icon reports line 4. |
| [Check cake](http://127.0.0.1:4173/#guides/decisions/7) | Remove and restore the cooling branch. Delete only its target. | Two tips meet the left edge 12 units apart. Removing the branch leaves one. A missing target gives a diagnostic on line 3. |

Mix and Barista start on a light canvas. Switching to dark exchanges their preset fills for darker shades. A custom fill stays as written. For instance, try `#758785` on Barista in both themes. It preserves the icons and geometry, but the label has lower contrast than either preset.

The standalone player and the parcel examples are retired from this website. Old `animations.html` links lead to the homepage. `#guides/animation` opens the guide index. Without JavaScript the homepage still shows its static café. The [earlier website](https://github.com/Rfaering/Asrai/tree/c53bc3c28ff13fb7e5739fd56e3161cce4b53e6d/website) preserves the examples. The [engine storyboard contract](../specs/animation-storyboard.md) and its tests are unchanged.

## Compare diagram styles

Start with **Default** to see Asrai’s original colors. Switch to **Cobalt**, **Apricot** or **Orchid** to compare the same ten steps with different fills, borders, text and connectors. Try the sun or moon to compare light and dark canvases. Changing a palette or canvas on this comparison retains the zoom and scroll position and clears the old selection.

Rename Mix to Stir. The recipe follows you between palettes. Edits to the settings block stay with that palette and canvas. Finish a missing closing `---` before switching. **Reset example** restores the shared recipe and the selected palette’s settings. The choice lasts for the page session and leaves the product default unchanged.

## Build and preview

Use Node.js 24.13.1 and a Git checkout with the full engine commit from [engine.json](engine.json). Run these commands from the repository root.

```sh
npm ci --prefix website --ignore-scripts
npm run build --prefix website
npm run preview --prefix website
```

Open [the local homepage](http://127.0.0.1:4173/). Rebuild after changing source files. The static output is in `website/dist/`. Set `PORT` to override the preview port.

## Engine interface

[engine.json](engine.json) pins the homepage and guides to the merged revision after FC042. The merge and reviewed head share the same `src/` Git tree, `b4d67fc6853f5203fc41061723506e128515cd15`. The build exports the pinned Git blobs under `src/` as browser modules in `dist/engine/`. It requires the Git object locally and leaves the working-tree engine files alone. The generated site serves the pin in `engine.json`. [Merged engine change](https://github.com/Rfaering/Asrai/pull/237) · [Independent acceptance report](https://github.com/Rfaering/Asrai/actions/runs/53191054458/job/164720564519)

The [shared editor](site/diagram.mjs) mounts the [pinned viewer](https://github.com/Rfaering/Asrai/blob/54c666bca37d4896c7cbb2eeb97601a3ddf77695/src/viewer.mjs) for both the homepage and the examples. Navigation and editing detach the previous viewer. The engine owns layout, SVG, selection, route counts and motion. The [site controls](site/diagram-viewer.mjs) arrange the viewer’s native controls and keep its targets aligned while zooming. Check its open shadow root structure when changing the pin.

The [palettes](site/palettes.mjs) use supported `themeVariables` in the diagram source. The website does not redraw paths, change arrowheads or resize individual labels. The engine can draw arrows leaving a group frame in static SVG only. Try `flowchart TB` with `Counter --> Pickup` and a group named Counter. The editor labels the static result and offers an alternative. Rejected drafts clear the preview and show a diagnostic.

## Verify

```sh
npm exec --prefix website -- playwright install chromium
npm test --prefix website
```

The [homepage checks](test/cafe.test.mjs) and [guide checks](test/guides.test.mjs) serve the production build at a repository-style path. They cover the pin, script-free homepage, all 19 examples, retired links, zoom, touch, keyboard, reduced motion, route selection, theme colors, marker references, group shapes, copying, editing and recovery. Set `WEBSITE_SCREENSHOTS=artifacts/website` to save browser evidence relative to `website/`. The Actions run uploads it as `homepage-browser-evidence`.

## Deploy

The [Asrai website workflow](../.github/workflows/website.yml) builds and verifies the site on a website pull request. After owner review and merge, the owner can select GitHub Actions as the repository's Pages source and run the workflow on `main`. Leave **Publish to GitHub Pages** unchecked for a build-only run. When ready to publish, check it to deploy the verified `website/dist/` artifact to the `github-pages` environment. The workflow reports the deployed URL on the deployment job. Relative asset URLs support the default repository subpath. [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
