---
name: asrai-next
description: Implement the next ready Asrai engine capability or a named ready issue such as /asrai-next #63 through independent review and risk-based handoff.
---

# Implement one item

During merged-work upkeep, follow the [wiki reader standard](../../../docs/github-workflow.md#writing-for-the-wiki). Trace the merged behavior through the affected chapters and verify the worked examples. Identify the reader impact in the PR so the next review can find it.

Use [current main](../../../docs/github-workflow.md#start-from-current-main) in Rfaering/Asrai. Read the returned instructions before [merged-work upkeep](../../../docs/github-workflow.md#keep-issues-and-the-wiki-current) on entry and after observing a merge.

## Choose before setup

Accept no argument or one explicit issue number. Run `node factory/plan.mjs` or `node factory/plan.mjs 63` for `#63` from a trusted checkout. Use the fetched launcher for older checkouts. Stop on failure. Repeat for the same request before setup and publication. If main moved, reload all four instructions and reconcile the new plan before acting. Never infer a different target from a failed lookup.

- **empty** or **stop** — Explain the queue, dependencies, accepted work or higher priority item. For an empty queue, mention ready support issues by number if available. Stop before creating a worktree, installing dependencies or running tests.
- **inspect-issue** — Read the live issue and its prerequisites. Follow [named issue checks](../../../docs/github-workflow.md#named-issues) only for clearly scoped, ready work outside the engine. A missing registry entry alone grants no permission to build.
- **engine** — Follow the trusted process below. A named capability must still be next on main. Read the [engine queue](../../../docs/github-workflow.md#engine-queue) for context. Never assign or reconcile `stage:ready` or `stage:blocked` for mapped engine issues. Stop for human holds or unclear blocks without skipping ahead. Preserve implementation, review and acceptance tracking.

For both routes, check the managing issue and linked PRs before building. Resume matching work in place. If already reviewed at the current base and head with passing checks, resume any unfinished risk and handoff steps. Respect an existing PR's review state. Never start a second item.

Carry [website impact](../../../docs/github-workflow.md#website-impact) from feature issue to PR. Fill gaps in older issues on pickup. Have the independent reviewer check the final behavior against the decision. For new or extended examples, reconcile one linked website issue before PR handoff. Website delivery records its origin instead. Reconcile [publication checklist #151](../../../docs/github-workflow.md#reconcile-publication) on entry and after merges, including closed origins, independently of engine acceptance and wiki status.

## Named work outside the engine

Use a separate candidate based on the planned main SHA. Track the issue stage, implement the agreed example and focused tests, run the checks for that surface, and obtain independent review. Resolve findings. Keep `src/` and `specs/accepted.json` untouched. Before publishing, recheck the issue, dependencies, base and existing PRs. If anything changed, re-plan the same issue and reverify before proceeding. Use the short PR format.

## Engine capability

1. Make a clean, detached worktree at the planned main SHA. Read the required specifications. Run `npm ci --ignore-scripts`, `npm run check`, `npm test` and `npm run factory:next` in order. Require a fresh successful `.factory/task.json` matching the planned capability and issue. Use this checkout for trusted evaluation and evidence. On mismatch, fetch and re-plan without switching targets.
2. Use a separate candidate for the builder. Track implementation and review on the issue.
3. Coordinate the builder, independent reviewer, and PR author as separate agents. Pass the issue, task packet, candidate checkout, and trusted base SHA at each handoff. The builder commits source and focused tests. The reviewer evaluates the committed product source with the trusted base, including dependencies and accepted regressions, and returns a sign-off, report path, and source digest. Send corrections back through review. When resuming a PR that already carries acceptance and evidence, use a clean, committed checkout of the corrected source and tests on the trusted base for pre-PR review. The published product source must match the reviewed digest.
4. Recheck `origin/main` before publishing. If `main` moved, rerun selection on the new base. If the same capability is still next, incorporate the new base into the candidate, then repeat trusted review and refresh evidence under step 5. If the capability was merged or the queue now selects different work, report the new state and finish this run. Search again for a matching open PR immediately before publishing. If one appeared during this run, resume it from its current head and preserve its branch and review state.
5. Hand the approved report to the separate PR author for explorer captures, the single acceptance entry and immutable head URLs. The reviewer checks changed boundaries and the author records the architecture impact. The reviewer and orchestrator each inspect the actual final images independently. Give the author separate findings for the PR. Repeat both reviews on evidence or revision changes. On any head or base change, recheck all links before handoff. For an existing PR with unchanged source and PNGs, use [reviewed refresh](../../../docs/github-workflow.md#refresh-screenshot-links) only after renewed independent verification. Otherwise repeat capture and review.

## Finish either route

For every PR that changes the website, follow [website demos](../../../docs/github-workflow.md#website-demos). Use Capture to record the built site and attach the video under `## Demo` in the PR body. Have the reviewer verify playback against the current head before handoff.

Open a draft PR with `Closes #N` or update the matching PR. Verify the published head and watch checks through completion. Resolve recoverable failures using the repo workflow. Report the PR, independent review, checks and any remaining blockers. Follow [risk and handoff](../../../docs/github-workflow.md#risk-and-handoff). Obtain independent confirmation on the final revision. Respect holds. Mark verified drafts ready and check the new run. Use the protected exact-head command for authorized Minor work and [eligible Medium engine features](../../../docs/github-workflow.md#two-visual-reviews). For the latter, obtain both agents’ direct visual approvals on the final digest and use the explicit visual option after fresh ready checks. Never infer approval from the PR. Escalate uncertainty or design choices. Reconcile observed merges and leave other Medium and all High work open.
