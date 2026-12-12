# Live Asrai test explorer

Run this from the repository root:

```sh
node docs/reviews/interactive/preview.mjs
```

Open [the local test explorer](http://127.0.0.1:4173/). Choose a case, then select **Validation**, **Model**, **Layout**, or **SVG**. The output pane shows what Asrai did. The expectations pane shows whether the response matched each check and gives reasons for mismatches. Layout draws the returned node bounds and edge paths. SVG displays the image returned by the engine and gives access to its markup.

A check mark means all expectations for that case or phase match. A cross means at least one differs. A dashed circle with a dash means there is no expectation. A clock marks pending checks, and an exclamation mark marks checks the explorer could not complete. A rejection can match an expectation, as the `invalid-direction` case demonstrates.

The catalog includes authored fixtures and seeded cases for specified features, including work in progress. The page checks for changes every two seconds while visible. Changes to trusted fixture data or candidate source appear without a rebuild. Restart the server after changing the evaluator or case generator code. **Refresh now** reruns the selected phase immediately.

Filter by **Animation** to inspect the fixture-defined times in the **Frame** phase. The case header shows the selected time in milliseconds. The output shows the returned SVG or rejection diagnostic. The expectations pane shows the expected frame state or diagnostic and the shared evaluator's verdict. For example, [Review at 1999 ms](http://127.0.0.1:4173/#case=frame-review-activation-1999ms&phase=renderFrame) has no active nodes. [Review at 2000 ms](http://127.0.0.1:4173/#case=frame-review-activation-2000ms&phase=renderFrame) expects Review to be active. A timestamp that the fixture samples more than once appears as one case and includes the checks from every occurrence.

## Play a storyboard

Open [Issue → Review → Merged](http://127.0.0.1:4173/#case=frame-authored-storyboard-0ms&phase=renderFrame). Press **Play**, then **Pause** to inspect the displayed time. Drag the slider or use the arrow keys to step by one millisecond. Play resumes from that position. At 3000 ms the three checks hold and **Replay** starts at zero.

The explorer samples elapsed time and waits for each candidate response before requesting another frame. Slow adapters can skip intermediate times. At a fixture timestamp such as 1000 ms, playback and manual inspection share the same checks, including repeated samples. Between samples the explorer labels the frame **Preview only**. These frames use the bounded adapter and have no expectation or acceptance verdict. The case link keeps the last selected fixture sample. The slider ends at the greatest sample time. Diagnostic cases have no timeline.

## Candidate selection

The explorer reads fixtures, policy and generated cases from the checkout that starts it. Run it there and point it to a separate product worktree for trusted review. For ordinary local development it defaults to the same checkout.

```sh
node docs/reviews/interactive/preview.mjs 4175 --candidate "/path/to/candidate"
```

The server binds to loopback and uses the shared evaluation engine. It runs the candidate adapter in a fresh bounded process per request and inspects SVG with the trusted pinned browser.

Feature PRs use the same explorer to capture the related cases after trusted evaluation passes. The capture command checks the candidate and contract digests before opening the site, waits for the visible checks to match, and prints the table and screenshot links for the PR. [Feature PR workflow](../../github-workflow.md#generate-pull-request-evidence)

To capture all fixed-time frames, evaluate the animation suite from the trusted checkout and pass its report to the same capture command. The suite writes a screenshot per fixture and timestamp under `docs/reviews/animation/` in the candidate checkout. For a feature PR, evaluate the selected capability with `--capability FC016` and pass that report to capture. Feature screenshots go under the corresponding capability directory, such as `docs/reviews/FC016/`.

```sh
npm run evaluate -- --suite animation --candidate "/path/to/candidate"
node docs/reviews/interactive/capture.mjs --candidate "/path/to/candidate" --report artifacts/evaluation/report.json
```

## Browser verification

```sh
npm run reference:install
npm run reference:browser
node docs/reviews/interactive/verify.mjs
```

The browser check covers desktop and mobile views, live candidate updates, Layout and SVG, and consistency with the engine. It verifies that the candidate cannot replace the explorer’s fixtures, policy or generator.

The controlled playback check compares a scrubbed and played frame at 1000 ms, inspects an intermediate preview, pauses, resumes, replays and releases a stale response after a newer seek. It saves the paused view under `artifacts/explorer-frames/paused-1000ms.png`.

The browser check also uses a test candidate to show Review inactive at 1999 ms, active at 2000 ms, and visibly failing when it stays inactive at 2000 ms. It checks a structured source rejection and exercises standard capture with passing reports for the full animation suite and FC016. The two passing boundary captures, the mismatch screenshot, and the reports are saved under `artifacts/explorer-frames/`.
