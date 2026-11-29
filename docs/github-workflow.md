# Feature pull requests

The owner requests a feature by its GitHub issue. The orchestrator uses `npm run factory:next` to select the lowest-priority-number specified capability with accepted dependencies. It opens one candidate worktree and keeps the owner informed through one feature PR.

## Agent handoffs

| Step | Agent | Handoff |
| --- | --- | --- |
| Build | Builder | Commit source and focused tests. Summarize the changed interfaces, how to reproduce the behavior, and known limitations. |
| Review | Separate reviewer | Review the diff and tests. Run the trusted base against the committed candidate. Return findings, the reviewed source digest and the report path. |
| Fix, if needed | Fixer | Address the findings and commit corrections. Return the candidate to the reviewer for another review and run. |
| Publish | PR author | Follow the PR template. Use the approved report to capture the related tests in the explorer. Commit those screenshots and append the capability ID to `specs/accepted.json`. Open or update the feature PR with `Closes #N`. |

The orchestrator provides the issue, task packet, candidate worktree and base revision at each handoff. For corrections it also provides the review findings. The PR author receives the final passing report and reviewer sign-off. When the base or source changes, the reviewer checks the new candidate and the PR author refreshes the evidence before asking the owner to merge.

## Generate pull request evidence

1. In a clean checkout of the trusted base, install the pinned reference tools and browser with `npm run reference:install` and `npm run reference:browser`. The reviewer runs this against the committed builder branch:

   ```sh
   node factory/ci-accept.mjs --candidate /path/to/candidate --base FULL_BASE_SHA --capability FC006 --mode review
   ```

2. From the same base checkout, the PR author captures passing cases in the actual explorer:

   ```sh
   node docs/reviews/interactive/capture.mjs --candidate /path/to/candidate --report artifacts/trusted-acceptance/report.json
   ```

   This opens the explorer against candidate source and captures each distinct related case and phase after its checks match. It writes PNGs under `docs/reviews/FC006/` in the candidate and prints the **Related tests** and **Evidence** sections. Developer tests related to the change can also be named in the PR. A test can pass by correctly rejecting invalid input.

3. Append the ID to `specs/accepted.json`, commit the acceptance entry and screenshots, and push the candidate. Paste the generated Markdown into the PR, replacing `@EVIDENCE_COMMIT@` with the full PR head SHA. Add the technical changes, the worked source and result, the reviewer’s findings or sign-off, reproduction steps and limitations. CI compares the screenshot links and report digests with the evaluated PR.

4. Review the PR and the GitHub checks. The owner merges when satisfied, which closes the managing issue and records acceptance on `main`. Later work selection and evaluations use that merged acceptance list. Keep the issue stage current as the work starts, moves to review, and merges.

The live explorer supplies the visual evidence directly. Changes to the explorer on the trusted base flow into later PR screenshots through the same capture command. The base evaluator supplies the independent pass or fail verdict.

## Factory and specification work

A deferred capability needs a scoped specification and executable cases before it can enter the product queue. Changes to the contract, evaluator, explorer or factory go in a separate factory PR with a linked issue and concrete evidence. For these PRs, show the relevant tool output, worked examples, or website screenshots. Foundation and oracle checks verify this work. The owner reviews and merges the proposal.

The repository uses `stage:ready`, `stage:blocked`, `stage:deferred`, `stage:implementing`, `stage:review`, and `stage:accepted` to communicate issue progress. Feature readiness and regression inclusion come from the committed capability definitions and acceptance list. [Evaluation and trust](evaluation.md)
