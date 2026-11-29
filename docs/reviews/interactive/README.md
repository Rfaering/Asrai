# Live Asrai test explorer

Run this from the repository root:

```sh
node docs/reviews/interactive/preview.mjs
```

Open [the local test explorer](http://127.0.0.1:4173/). Choose a case, then select **Validation**, **Model**, **Layout**, or **SVG**. The output pane shows what Asrai did. The expectations pane shows whether the response matched each check and gives reasons for mismatches. Layout draws the returned node bounds and edge paths. SVG displays the image returned by the engine and gives access to its markup.

A check mark means all expectations for that case or phase match. A cross means at least one differs. A dashed circle with a dash means there is no expectation. A clock marks pending checks, and an exclamation mark marks checks the explorer could not complete. A rejection can match an expectation, as the `invalid-direction` case demonstrates.

The catalog includes authored fixtures and seeded cases for specified features, including work in progress. The page checks for changes every two seconds while visible. Changes to trusted fixture data or candidate source appear without a rebuild. Restart the server after changing the evaluator or case generator code. **Refresh now** reruns the selected phase immediately.

The explorer reads fixtures, policy and generated cases from the checkout that starts it. Run it there and point it to a separate product worktree for trusted review. For ordinary local development it defaults to the same checkout.

```sh
node docs/reviews/interactive/preview.mjs 4175 --candidate "/path/to/candidate"
```

The server binds to loopback and uses the shared evaluation engine. It runs the candidate adapter in a fresh bounded process per request and inspects SVG with the trusted pinned browser.

Feature PRs use the same explorer to capture the related cases after trusted evaluation passes. The capture command checks the candidate and contract digests before opening the site, waits for the visible checks to match, and prints the table and screenshot links for the PR. [Feature PR workflow](../../github-workflow.md#generate-pull-request-evidence)

## Browser verification

```sh
npm run reference:install
npm run reference:browser
node docs/reviews/interactive/verify.mjs
```

The browser check covers desktop and mobile views, live candidate updates, Layout and SVG, and consistency with the engine. It verifies that the candidate cannot replace the explorer’s fixtures, policy or generator.
