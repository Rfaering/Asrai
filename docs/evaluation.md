# Evaluation and trust

## Workspace boundary

Run evaluation and screenshot capture from a trusted contract checkout. That checkout owns the evaluator, fixtures, seed and process limits, accepted capability IDs, pinned browser and explorer. Pass a separate product checkout as `--candidate` for review. The candidate supplies `src/adapter.mjs` and its source tree. Candidate fixtures, generators, policies and tooling are ignored. Local development can omit `--candidate` to exercise the current checkout.

The CLI and explorer call the same evaluation engine. It executes the adapter in bounded, fresh processes, compares responses with authored and seeded expectations, and uses the pinned browser to inspect SVG. The CLI selects a capability and its dependencies plus accepted regressions. The explorer can inspect any specified case, a phase at a time.

For [FC055](../specs/quiet-focus.md), the pinned browser sends raw events through the [viewer replay boundary](decisions/0004-viewer-input.md). Each history starts at rest. The preview phase compares the static model and scene, checks inert XML, resolves tip paint and exercises pointer, keyboard, Escape, transfer and both motion preferences. The explorer displays one checked sample per case. Review its paired static image as well. A replay failure cannot earn a pass from the static render.

For [FC056](../specs/pinned-flow.md), the same Preview phase sends click, touch and Enter histories to `previewPin`. Compare the quiet samples in `focus-cafe` and `focus-services` with the corresponding `pin-` cases at 800 ms. Chromium measures the static paths by length, independently of the product. The evaluator checks the pulse circles and compares the remaining XML with the quiet one-hop drawing. The separate viewer binding still needs real input, clock and disposal tests in the implementation PR.

For [FC057](../specs/trace.md), compare the same diagrams in Focus and Trace. The Preview phase uses `previewTrace` with scripted view changes and the raw activation events in the [protocol](../specs/protocol.md#trace-sample). Check the ordered response, matching paths, colors, pulse positions and return to Focus. In `trace-cycle` the shortcut stays dim while both repeated arrows remain visible. Inspect the mounted controls separately in the implementation PR.

For [FC058](../specs/paths.md), Preview compares `previewPaths` with the original Trace before and after choosing an endpoint. Authored edge sequences decide which paths belong. The [fixture test](../evaluation/tests/paths.test.mjs) independently enumerates the small graphs, including 16 and 32 paths. Compare the two lanes in `paths-cycle`, the shared tail in `paths-cafe` and the unlit arrows in `paths-limit`. A successful static render cannot pass the endpoint exercise. Live controls and status announcements still need mounted tests.

For [FC059](../specs/fold.md), compare two views of the same grouped input. The [fold exercise](../evaluation/lib/fold.mjs) checks the projected boxes, keyboard targets, visible arrow indices and SVG against the expanded drawing and unselected folded controls. Route answers always refer to the original graph. Check Prep with both café branches and Access with an unreachable endpoint. A synthetic shortcut through Access must fail even if every visible arrow attaches correctly. Verify real controls separately in the implementation PR.

| Checks | Rule |
| --- | --- |
| Validation and Model | Match acceptance or rejection, structured diagnostics, and canonical graph semantics or ordered XY pairs |
| Layout | Require finite, contained bounds, node and edge coverage, attached paths, and direction where specified. For [XY bars](../specs/xy-bar.md), check the shared zero baseline and heights against the explicit scale |
| SVG | Inspect the drawn SVG for safety, geometry, visible labels, accessibility, and agreement with the scene |
| Determinism and benchmark | Compare fresh render responses and enforce per-request time and output limits. Median timing and geometry quality metrics are advisory |
| Infrastructure | A check that cannot run blocks evaluation. The explorer marks it unavailable |

`npm run evaluate -- --capability FC005 --candidate /path/to/checkout` writes `artifacts/evaluation/report.json` in the trusted checkout. Omit the capability to evaluate the whole current milestone. The report records the source and contract digests, the selected checks, results, reference provenance, and execution environment.

## Merge gate and evidence

1. **Trusted evaluation.** CI runs the evaluator from the base parent of GitHub’s test merge against the PR head. It protects the contract and requires the feature PR to append exactly its next ready capability to `specs/accepted.json`. The contract seal covers the check inputs. The report’s contract digest also covers the accepted IDs used for regression selection.
2. **Explorer capture.** From the same trusted checkout, the PR author uses the reviewer’s passing report. Capture checks the source and contract digests and waits for the related expectations to pass in the actual explorer. It produces one PNG per distinct feature case and phase. CI checks that the PR embeds each expected file at the PR head and that the committed files have PNG signatures.
3. **Independent review.** The reviewer checks the technical explanation and scope. The reviewer and orchestrator each inspect the final screenshots and record their findings. A correct link and file signature establish coverage and revision, while screenshot content and authorship require review. Follow the [risk and handoff policy](github-workflow.md#risk-and-handoff) for merge authority.

The PR contains the feature test table and explorer screenshots. The CI report is the machine result. Merging records acceptance, which makes the capability part of future regression runs. [Feature PR workflow](github-workflow.md)

## Protecting the contract

A factory or specification PR can change the evaluator, fixtures, reference and explorer under owner review. Verify the pinned reference, run the relevant checks, and update the contract seal. Product feature PRs change the accepted list without resealing. A local seal detects changes to the checkout. GitHub’s required checks and owner review protect changes to the contract.

The adapter process receives read permission for its source directory, a small environment and no filesystem write or child-process permission. The harness rejects source symlinks. Node permissions provide an engineering guardrail. Running hostile public submissions requires OS-level isolation and egress controls.

Preserve minimized counterexamples. A specification issue returns to contract review. A product mismatch goes to the fixer and back to the reviewer. An infrastructure failure needs correction before evaluation can pass.
