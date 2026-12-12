---
name: asrai-spec
description: Turn a chosen Asrai direction into a reviewed specification, executable acceptance cases and ordered implementation issues.
---

# Specify and break down a direction

Run the shared [architecture check](../../../docs/github-workflow.md#keep-the-architecture-wiki-current) before checking for existing coverage. Have the reviewer verify the PR's architecture impact, distinguishing specified behavior from shipped behavior.

Use the owner's chosen example, issue, discovery or conversation. A direct request with a clear outcome is sufficient. If the intended behavior is unresolved, identify the decision or smallest experiment needed and return it for review.

1. Start from current `origin/main`. Read [the workflow](../../../docs/github-workflow.md), the relevant specifications and [evaluation rules](../../../docs/evaluation.md). Check prior proposals and accepted capabilities. If a merged specification already covers the request, link it, report the implementation status and stop. For a partial match, scope the proposal to the gap. Reuse matching issues and open PRs.
2. Specify observable behavior, boundaries, worked examples and failure cases. Split engine work only where each part can be verified independently. Give each capability an issue linked to the proposal, a unique ID, priority, dependencies and executable criteria. Show the breakdown on the proposal so the owner can see what unlocks what.
3. Update `specs/capabilities.json`, `factory/github-issues.json`, fixtures and the relevant specifications together. Mark a capability `specified` only with executable checks. Make the smallest necessary changes to the trusted evaluator, reference adapter and explorer. Keep product code and `specs/accepted.json` out of this PR. Keep website and factory tasks on their own issues outside the engine queue.
4. Follow [development checks](../../../docs/development.md) for specification changes, including reference verification and resealing. Demonstrate that checks catch incorrect behavior, run accepted regressions, and inspect `npm run factory:status` and `npm run factory:next` on the proposal. Treat the result as a preview. Record blocked dependencies or earlier ready work.
5. Have an independent reviewer check scope, examples, dependency order and evidence. Resolve findings, then open or update a separate draft factory PR with the issue links, worked example, checks and review outcome. Close only the issue the proposal completes. Keep implementation issues open.

Report the PR, the proposed order and what the owner needs to decide. Stop for specification review. Once merged, the selector on `main` determines what `/asrai-next` can implement.
