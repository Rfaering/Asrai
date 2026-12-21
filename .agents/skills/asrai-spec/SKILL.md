---
name: asrai-spec
description: Break a chosen Asrai direction into reviewed examples, checks and ordered implementation issues.
---

# Specify and break down a direction

Run [merged-work upkeep](../../../docs/github-workflow.md#keep-issues-and-the-wiki-current) on entry and after observing a merge. Use the owner's chosen example, issue, discovery or conversation. A direct request with a clear outcome is sufficient. If the intended behavior is unresolved, identify the decision or smallest experiment needed and return it for review.

For each new feature, preserve any requested showcase and agree on alternatives with the owner. Record [website impact](../../../docs/github-workflow.md#website-impact) in the specification and managing issue. Replace the generated prompt, check the decision in independent review and revisit pending examples during upkeep. A website delivery links back to its origin once.

1. Start from current `origin/main`. Read [the workflow](../../../docs/github-workflow.md), the relevant specifications and [evaluation rules](../../../docs/evaluation.md). Check prior proposals and accepted capabilities. If a merged specification already covers the request, link it, report the implementation status and stop. For a partial match, scope the proposal to the gap. Reuse matching issues and open PRs.
2. For website, explorer, factory or documentation work, define the outcome, example, dependencies, verification and failure cases in the linked issues. Have an independent reviewer check the breakdown and architecture impact. Reuse an adequate existing issue. Link a separate proposal PR only if repository changes are needed. Report which issue can proceed with `/asrai-next #N` and stop. Keep these tasks outside the engine registry.
3. For engine work, specify observable behavior, boundaries, worked examples and failure cases. Split engine work only where each part can be verified independently. Give each capability an issue linked to the proposal, a unique ID, priority, dependencies and executable criteria. Show the breakdown on the proposal so the owner can see what unlocks what. Preview the [engine queue](../../../docs/github-workflow.md#engine-queue) with `npm run --silent factory:queue`. Never assign or refresh `stage:ready` or `stage:blocked` for mapped engine issues. Preserve human holds and active stages.
4. Update `specs/capabilities.json`, `factory/github-issues.json`, fixtures and the relevant specifications together. Mark a capability `specified` only with executable checks. Make the smallest necessary changes to the trusted evaluator, reference adapter and explorer. Keep product code and `specs/accepted.json` out of this PR. Distinguish proposed behavior from accepted behavior.
5. Follow [development checks](../../../docs/development.md) for specification changes, including reference verification and resealing. Demonstrate that checks catch incorrect behavior, run accepted regressions, and inspect `npm run factory:status` and `npm run factory:next` on the proposal. Treat the result as a preview. Record blocked dependencies or earlier ready work.
6. Have an independent reviewer check scope, examples, dependency order, evidence and architecture impact. Resolve findings, then open or update a separate draft factory PR with the issue links, worked example, checks and review outcome. Close only the issue the proposal completes. Keep implementation issues open.

Report the PR, the proposed order and what the owner needs to decide. Apply [risk and handoff](../../../docs/github-workflow.md#risk-and-handoff) to proposal PRs and stop for owner review of protected changes. Once merged, the selector on `main` determines what `/asrai-next` can implement.
