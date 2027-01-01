# Asrai website

## Café orders

Hover or Tab to **Order desk** for a quiet look at three incoming and four outgoing connections. Click, tap or press Enter to pin it. **Trace** → **Downstream** follows twelve other steps. **Compare paths** previews a destination on hover or focus. Choose **Pickup** to lock both routes, then switch between Barista and Kitchen. Both go through Pack order. Escape returns to the pinned trace. A second Escape unpins it. Pulses indicate direction and stop with reduced motion.

**Compare paths to Pickup** goes straight to the two routes. Swipe across the diagram on a phone. Choose the percentage to fit the whole drawing. **Reset view** clears selection and restores automatic zoom. Changing the diagram theme also resets the view and swaps the preset Order desk fill. Customized colors stay as written.

In **Edit source**, rename Receipt to Bill. Change `icon bar coffee` to `icon bar whisk` and follow the diagnostic back to the error. Correct it or choose **Reset example**. Editing and visiting Guides release the current viewer. Returning from Guides restores the draft with a fresh view. Without JavaScript, the build shows the same 20 steps as a scrollable static diagram.

## Animations

Open **Animations** for the [storyboard examples](site/animations.html). The page shows Issue → Review → Merged even without JavaScript. **Two handoffs** opens on a static diagram. Press Play to watch both transfers and the checks draw, then hold the completed workflow through 6.2 seconds. **Simple steps** keeps the original three-second example with a single linear move and instant state changes. [Playback issue](https://github.com/Rfaering/Asrai/issues/81) · [Approved milestone brief](https://github.com/Rfaering/Asrai/pull/61)

Pause holds the current frame. Drag the timeline or use the arrow keys to inspect a time, then resume there. Replay starts from zero. Switching examples stops playback and resets the timeline. Reduced motion advances in one-second steps and includes the exact end. Seeking still works at individual milliseconds.

## Edit and replay

Edit the storyboard to pause the animation. **Replay edit** starts the current draft at zero. Seeking previews that same draft at the selected time. The preview always ends at 6200 ms for Two handoffs and 3000 ms for Simple steps, even if a cue is scheduled later.

- In **Two handoffs**, change `review(Review)` to `review(Peer review)`. Replay to see the new label during both transfers.
- In **Simple steps**, change `at 2000ms activate review` to `at 1800ms activate review`. Review becomes active at 1.800 seconds. Replace `review` in that cue with `missing`, then replay. Select the diagnostic location to return to the mistake, correct it and replay again.

The browser keeps a separate draft for each example, including invalid source. **Reset example** restores only the selected storyboard. Reloading discards both drafts. Edits stay in the page and never go to a server. [Editor issue](https://github.com/Rfaering/Asrai/issues/63)

## Flowchart guides

Open **Guides** or append `#guides` to the homepage URL. The four shareable links are `#guides/decisions`, `#guides/animation`, `#guides/grouping` and `#guides/styling`. Decisions and Grouping each have five examples, Animation has two and Styling has three. Guides require JavaScript.

Edit a source block to update its diagram. For example, change “Add frosting and candles” to “Add strawberries” at the end of Decisions. Remove the closing parenthesis to see a diagnostic, then restore it. **Reset** affects only that step. **Copy** copies the current draft or selects it for manual copying when clipboard access fails. Navigating among guides and the homepage retains drafts in memory until reload.

In **Draw an optional route**, change `-.->` to `-->` and back. Remove the final `>` to leave a dotted line (`-.-`). In **Emphasize the main route**, change `==>` to `===`. The line stays thick. In both examples, compare the section after the fork with the thin, solid arrow to **Let it cool**. Remove `bake[Back to the oven]` on line 2 to clear that preview and show a diagnostic. Restore the destination and press **Reset** to bring back the arrowhead.

In **Grouping**, follow one order through the café counter. In **Record the order**, change `[(Order book)]` to `[Order book]` to compare a cylinder with a box. In **Hand over the receipt**, rename “Printed receipt” to “Gift receipt”. The arrow from Pay still meets the left edge of the document. Remove the closing parenthesis from the cylinder or the final brace from the document on line 3. Restore the missing character, then reset that example. The other draft stays intact.

[Guide content](site/guides.mjs) supplies the stories, examples, exercises and playback windows. The guide uses the same pinned browser engine as the homepage, calling `render` for static drafts and `renderFrame` for animation. The [presentation code](site/guide-diagram.mjs) keeps the engine’s measured labels, diamond outlines and curved branches. It wraps text in fixed-size rounded steps and moves the cake return arrow above the first row to avoid crossing the No branch. Short rows in a single group can shrink to fit a phone while the labels grow within their shapes. Wider diagrams scroll horizontally. These guide adjustments use the returned SVG and scene. They leave the source and engine unchanged.

Each parcel animation starts paused and runs for 5500 ms. Playing one pauses the other. Editing, navigating or hiding the tab also pauses playback. In **Complete the delivery**, try moving the second departure from 2700ms to 3500ms, then seek to 3200ms to see the longer wait.

To leave Depot ready for another parcel, change `at 4400ms complete depot over 300ms` to `at 4400ms deactivate depot over 300ms`. At 4.550 seconds Depot is halfway back to idle. At 4.700 seconds the fade is complete. Play to the end to see checks on Shop and Home only. **Reset** and replay to see all three checks again.

To follow the parcel by color, **Reset** the first example and edit its two moves. Keep the cues between them.

```text
  move shop -> depot from 300ms to 1900ms with handoff highlight amber
  move depot -> home from 2700ms to 4400ms with handoff highlight green
```

Press **Play**. At 1.300 seconds the parcel and the arrow to Depot are amber. At 3.763 seconds the parcel and the arrow to Home are green. Each arrow turns gray again on arrival. The checks appear at the same times as before.

**Follow a bent route** has its own editor and player below the straight delivery. Press Play and watch the parcel leave Depot, turn down before Locker and turn right into Home. At 3.763 seconds it should be between the bends. Remove `routed` from the second move to see the diagnostic at `depot`. **Reset** restores the bent route and keeps the first example’s edits and position.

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

The [café](site/cafe.mjs) mounts the pinned engine’s `mountViewer` for the [editable example](site/cafe-source.mjs). The viewer owns hit targets, keyboard input, path choices, motion and drawing. The [site layout](site/cafe-viewer.mjs) keeps the native layer and targets together when zooming. It uses the open shadow root to arrange controls and activate the viewer’s own buttons for the shortcut. Check that structure when updating the pin. A group frame can start an arrow in static drawings only. The editor uses the static renderer for that case and for diagnostics.

The website calls `execute(request)` from the pinned `src/index.mjs`, using protocol version 1. The build sends `render` for both script-free examples. Playback and seeking send `renderFrame` with the current draft and an integer `timestampMs`. The engine owns parsing, layout, easing, checks and marker geometry. The website owns drafts, diagnostics, the clock and controls. It renders diagnostics as text, clears rejected previews and displays only a successful engine SVG. Animations maps the sampled fill to the dark palette and fits labels between the marker ports. Review the fill endpoints and SVG selectors when changing the pin. [Protocol](../specs/protocol.md) · [Worked storyboard](../specs/animation-storyboard.md) · [Timed handoffs](../specs/animation-handoffs.md)

For [routed handoffs, deactivation and highlights](../specs/animation-review-loop.md), the guides preserve the engine colors and scope both start and end markers to their own preview. The animation page maps amber and green to brighter shades on the dark canvas. Both editors preserve the selected edge, arrowhead and ball across seeks.

## Verify

```sh
npm exec --prefix website -- playwright install chromium
npm test --prefix website
```

The tests serve the production build at a repository-style path and compare the requested engine modules with the Git pin. Chromium checks the [café](test/cafe.test.mjs) on desktop and touch screens, including quiet previews, locked paths, both themes, edits and navigation. The [storyboard tests](test/animations.test.mjs) check intermediate paint, both transfers, partial checks, pause and seek parity, replay, stale results and failure recovery. They also check the static fallback, short viewports and reduced motion on the mobile browser clock. Set `WEBSITE_SCREENSHOTS=artifacts/website` to capture desktop, mobile and intermediate frames. Paths are relative to `website/`. The Actions run uploads these as `homepage-browser-evidence`.

Editor coverage includes the 1799/1800 ms boundary, marker clearance, error recovery, stale responses, independent drafts and inert markup. Captures include the edited label and completion, the timing boundary and the unknown-node diagnostic.

The [guide checks](test/guides.test.mjs) visit all fifteen examples under `/Asrai/`, exercise direct links and browser history, and verify edits, diagnostics, clipboard fallback, timing and phone layouts. Guide captures use the same screenshot directory and a `guide-` prefix.

To try the shared engine, paste this into the first **Styling** editor.

```text
flowchart LR
bar[Barista] <--> food[Kitchen]
style bar fill:#ffeecc
icon bar coffee
icon food chef
```

Check both tips, the tinted Barista and the space between each icon and label. Replace `coffee` with `whisk` to see a line 4 error, then restore it or press **Reset**. This editor shows a static diagram. Try interactive exploration on the [café homepage](https://github.com/Rfaering/Asrai/issues/205).

Try [both route highlights](https://github.com/Rfaering/Asrai/issues/102) above. Replace `green` with `purple` to check the diagnostic at line 9, column 67 and the cleared preview. Restore `green`, then **Reset** to replay the original delivery without highlights. Browser tests also cover the [bent delivery](https://github.com/Rfaering/Asrai/issues/98) and [Depot fading to idle](https://github.com/Rfaering/Asrai/issues/100).

## Deploy

The [Asrai website workflow](../.github/workflows/website.yml) builds and verifies the site on a website pull request. After owner review and merge, the owner can select GitHub Actions as the repository's Pages source and run the workflow on `main`. Leave **Publish to GitHub Pages** unchecked for a build-only run. When ready to publish, check it to deploy the verified `website/dist/` artifact to the `github-pages` environment. The workflow reports the deployed URL on the deployment job. Relative asset URLs support the default repository subpath. [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
