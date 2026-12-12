# Explore, specify and implement

Choose a stage from the Codex slash menu in an Asrai checkout. Each stage ends with a decision for the owner. Start with the work you already have, whether it is a conversation, a GitHub issue, a prototype or an approved specification.

| Stage | Example request | Owner decision |
| --- | --- | --- |
| General exploration | `/asrai-explore How should a handoff feel when it reaches Review?` | Try another version, park it or choose a direction |
| Spec and breakdown | `/asrai-spec Use the handoff in #68 and define two sequential transfers.` | Review the examples and merge or revise the proposed scope |
| Implementation | `/asrai-next` or `/asrai-next #63` | Review one draft PR for the next engine capability or a named issue |

These examples follow a completed study. [Prototype #68](https://github.com/Rfaering/Asrai/pull/68) showed the motion. [Spec PR #72](https://github.com/Rfaering/Asrai/pull/72) split it into two capabilities. [FC019](https://github.com/Rfaering/Asrai/pull/73) added timed node states. Its merge unlocked [FC020](https://github.com/Rfaering/Asrai/pull/76) for sequential marker travel. Replaying the specification request today returns that existing work.

## Explore a question

Compare options or try a small example. Show the observation, tradeoffs and recommendation. A quick answer can stay in chat. Consult relevant architecture as needed. Skip queue and wiki upkeep. Save reusable examples or prototypes under `docs/discoveries/` in a linked documentation PR. A chosen direction can go straight to specification.

## Specify and break down the work

For website, explorer, factory and documentation work, review the example, dependencies, checks and failure cases on the issue. Reuse an adequate issue. A separate proposal PR is needed only for repository changes. Mark a chosen, independently reviewed and unblocked issue ready.

For engine work, use the original issue or discovery to explain the desired outcome. Check existing specifications first. If one already covers the request, report its implementation status. For new work, link each implementation issue in one draft factory PR and show the capability IDs, priorities, prerequisites, examples and executable checks. Give each independently verifiable increment one issue. Keep those issues open until their feature PRs merge.

Review the specification independently, including rejection cases and evidence that the checks detect a wrong result. The owner merges the specification PR to put the approved work on `main`. See [development checks](development.md) and [evaluation and trust](evaluation.md).

## Implement one item

Fetch `origin/main` and run `node factory/plan.mjs` before creating worktrees or installing dependencies. Add the number for a named request, e.g. `node factory/plan.mjs 63`. Resume an existing PR at its first unfinished step. Never substitute another task.

- **No number** selects the lowest priority number with a merged specification and accepted dependencies. If empty, explain any blockers and mention ready work outside the engine. Stop there.
- **A mapped engine issue** must still be next. A successful plan leads to [trusted setup](development.md#engine-implementation-checks). Only a fresh, matching task packet authorizes the build.
- **An unmapped number** requires a live issue check. Keep support work outside the [registry](../specs/capabilities.json) and [accepted list](../specs/accepted.json).

### Named issues

Confirm an open issue in Rfaering/Asrai, a chosen outcome, concrete acceptance examples and satisfied prerequisites. Look for an existing PR. Require `stage:ready` to start or confirmed in-progress work to resume. Stop for a closed, ambiguous, deferred, blocked or discovery request. Explain the missing decision or dependency. Route unregistered engine behavior to specification. A label alone cannot authorize product changes.

| Scope | Checks before independent review |
| --- | --- |
| Website, e.g. [#63](https://github.com/Rfaering/Asrai/issues/63) | Follow the [website guide](../website/README.md). Run `npm ci --prefix website --ignore-scripts`, install its Chromium and run `npm test --prefix website`. Show the working and invalid examples. |
| Explorer, e.g. [#41](https://github.com/Rfaering/Asrai/issues/41) | Run factory checks plus `node docs/reviews/interactive/verify.mjs` with the pinned browser. Show the interaction and confirm verdict parity. |
| Factory or harness | Review protected diffs, reseal when required, run `npm run check`, `npm test` and accepted regressions. Use the [additional verification](development.md#specification-and-evaluator-changes) for specification, reference or shared engine changes. |
| Documentation | Check links, examples and consistency with the merged source. |

Use a separate candidate, keep `src/` and `specs/accepted.json` untouched and verify against the issue. Obtain independent review and resolve findings. Open a draft or update the linked PR. Watch its checks and leave the merge to the owner.

### Engine handoffs

| Step | Agent | Handoff |
| --- | --- | --- |
| Build | Builder | Commit source and focused tests. Summarize the changed interfaces, how to reproduce the behavior, and known limitations. |
| Review | Separate reviewer | Review the diff and tests. Run the trusted base against the committed candidate. Return findings, the reviewed source digest and the report path. |
| Fix, if needed | Fixer | Address the findings and commit corrections. Return the candidate to the reviewer for another review and run. |
| Publish | PR author | Follow the PR template. Use the approved report to capture the related tests in the explorer. Commit those screenshots and append the capability ID to `specs/accepted.json`. Open or update the feature PR with `Closes #N`. |

The orchestrator provides the issue, task packet, candidate worktree and trusted base revision at each handoff. For corrections it also provides the review findings. The PR author receives the final passing report and reviewer sign-off. When the trusted contract or candidate source changes, the reviewer checks the new candidate and the PR author refreshes the evidence before asking the owner to merge.

### Generate pull request evidence

1. In a clean checkout of the trusted base, install the pinned reference tools and browser with `npm run reference:install` and `npm run reference:browser`. The reviewer runs this against the committed builder branch:

   ```sh
   node factory/ci-accept.mjs --candidate /path/to/candidate --base FULL_BASE_SHA --capability FC006 --mode review
   ```

2. From the same base checkout, the PR author captures passing cases in the actual explorer:

   ```sh
   node docs/reviews/interactive/capture.mjs --candidate /path/to/candidate --report artifacts/trusted-acceptance/report.json
   ```

   Capture uses the same contract checkout and evaluation engine as the trusted review. It compares the report’s contract and source digests and waits for each related case and phase to pass in the explorer. It writes PNGs under `docs/reviews/FC006/` in the candidate and prints the **Related tests** and **Evidence** sections. A test can pass by correctly rejecting invalid input.

3. Append the ID to `specs/accepted.json`, commit the acceptance entry and screenshots, and push the candidate. Paste the generated Markdown into the PR, replacing `@EVIDENCE_COMMIT@` with the full PR head SHA. Add the technical changes, the worked source and result, the reviewer’s findings or sign-off, reproduction steps and limitations. CI independently reruns the checks and verifies that each related case and phase has an embedded PNG committed at the PR head.

4. Review the PR and the GitHub checks. The owner merges when satisfied, which closes the managing issue and records acceptance on `main`. Later work selection and evaluations use that merged acceptance list. Keep the issue stage current as the work starts, moves to review, and merges.

Changes to the explorer on the trusted base flow into later PR screenshots. CI verifies the links and PNG headers. The reviewer checks that the screenshots show the stated result and that the PR explains the change accurately.

## Pull requests

Use the [template](../.github/pull_request_template.md). For all work include the issue, outcome and limitations, architecture impact and evidence with reproduction steps. Combine changed interfaces, responsibilities and affected wiki pages in the impact paragraph. Explain why if no boundary changes. Use `Closes #N` only for completed work.

Engine changes use `implementation` and the selected ID. Add the fenced worked example, related tests, independent review and verification instructions above. For other changes use `Capability: none`. Protected changes including explorer work take `factory`, otherwise website changes take `website` and remaining changes take `documentation`.

## Keep issues and the wiki current

The orchestrator does this once on entry to specification or implementation, including empty queues, and after observing a merge. A merge between runs waits for the next such entry. Respect read-only requests.

1. Fetch main. Reconcile issue stages with merged PRs, the [issue map](../factory/github-issues.json) and accepted IDs. Preserve unrelated labels and human decisions. Set accepted engine issues to `stage:accepted`. Remove active stages from other completed issues. Check newly unblocked dependents, including named work. Set `stage:ready` only when specified and all prerequisites are satisfied. Leave deferred and discovery work alone. Use `stage:implementing` during work and `stage:review` for the PR. Resume existing PRs before changing stages.
2. Fetch `origin/master` in a separate clone of `https://github.com/Rfaering/Asrai.wiki.git`. Run `node factory/architecture.mjs <wiki-checkout>` from Asrai. If current, skip publication. Otherwise check the entire merged range, impact notes and passing evidence. Update affected [architecture pages](https://github.com/Rfaering/Asrai/wiki/Architecture), resolved findings and [workflow](https://github.com/Rfaering/Asrai/wiki/Factory-Workflow) with pinned source links. Separate approved specifications from shipped behavior. Preserve dated scores until a [full audit](https://github.com/Rfaering/Asrai/wiki/Refresh-the-Architecture-and-Workflow).
3. Advance the one `<!-- asrai-reviewed-main: FULL_SHA -->` marker in `Architecture.md` after verification. Change just the marker for a range without architectural impact. Review the clean wiki diff, commit and push without force. Reconcile concurrent edits before retrying. Verify published pages, refetch both refs and rerun the check.

Report any access, history or verification gap and continue independent work. Retry unresolved upkeep on the next eligible run. Restore missing or invalid markers from verified history and review the intervening range, or perform a full audit if there is no reliable baseline.

## Existing work and workflow changes

Keep existing issue numbers, PRs and accepted IDs. Pick up an open question with `/asrai-explore`, a decided outcome with `/asrai-spec`, or a ready capability with `/asrai-next`. Use the current issue stage labels to show progress. If a feature exposes an ambiguous requirement, return the smallest example to exploration or specification and review the contract separately.

The [stage definitions](../factory/workflow.json) and [repository skills](../.agents/skills/) are maintained together. To change a handoff, update them in one factory PR with a worked example and verification. The existing npm commands also work from a terminal. The [foundation decisions](decisions/0002-github-workflow.md) describe owner control of merges.
