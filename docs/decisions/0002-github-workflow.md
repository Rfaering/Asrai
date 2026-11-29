# ADR 0002: issues for intent, PRs for readable evidence

Status: revised for owner review on 2026-11-29.

Use the public `Rfaering/Asrai` repository, GitHub feature/bug/factory issue forms and one issue per initial capability. Keep the machine-readable capability DAG and executable criteria authoritative for technical readiness/acceptance; issues hold intent, discussion and visible work stage. Add deterministic draft export and stable issue links, not a background synchronization bot that overwrites human edits.

Use one feature PR with a technical explanation, a worked example, a table of related checks and screenshots captured from the live test explorer. A separate reviewer runs the trusted evaluation and records findings before the PR author publishes. Keep full machine reports in CI or local output.

Separate product features from contract changes using the base policy. Put the product changes and one acceptance-list entry in the same feature PR. Merging that PR closes the issue, records acceptance and enables downstream capabilities. Keep the acceptance list outside the contract seal and check each proposed entry against the trusted base.

Require PRs and automated checks on main, resolve review conversations, disable force pushes/deletion/auto-merge, and identify protected ownership. A sole owner cannot approve their own agent-authored PR as an independent second person, so do not configure a review count that makes every PR unmergeable. The owner deliberately merges; agents do not. Separate identities, additional reviewers and externally pinned organization workflows remain possible future improvements.

No hosted coding agent, model API secret, GitHub App credential or automatic issue executor is introduced. The owner can direct agents through issues/chat now, with a reviewable PR as the output of each bounded task.
