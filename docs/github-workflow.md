# Explore, specify and implement

Choose a stage from the Codex slash menu in an Asrai checkout. Each stage ends with a decision for the owner. Start with the work you already have, whether it is a conversation, a GitHub issue, a prototype or an approved specification.

| Stage | Example request | Owner decision |
| --- | --- | --- |
| General exploration | `/asrai-explore How should a handoff feel when it reaches Review?` | Try another version, park it or choose a direction |
| Spec and breakdown | `/asrai-spec Use the handoff in #68 and define two sequential transfers.` | Review the examples and merge or revise the proposed scope |
| Implementation | `/asrai-next` | Review one working capability and merge or request changes |

These examples follow a completed study. [Prototype #68](https://github.com/Rfaering/Asrai/pull/68) showed the motion. [Spec PR #72](https://github.com/Rfaering/Asrai/pull/72) split it into two capabilities. [FC019](https://github.com/Rfaering/Asrai/pull/73) added timed node states. Its merge unlocked [FC020](https://github.com/Rfaering/Asrai/pull/76) for sequential marker travel. Replaying the specification request today returns that existing work.

## Explore a question

Compare options or try a small example. Show the observation, tradeoffs and recommendation. A quick answer can stay in chat. Save reusable examples or prototypes under `docs/discoveries/` in a linked documentation PR. A chosen direction can go straight to specification.

## Specify and break down the work

Use the original issue or discovery to explain the desired outcome. Check existing specifications first. If one already covers the request, report its implementation status. For new work, link each implementation issue in one draft factory PR and show the capability IDs, priorities, prerequisites, examples and executable checks. Give each independently verifiable increment one issue. Keep those issues open until their feature PRs merge.

Review the specification independently, including rejection cases and evidence that the checks detect a wrong result. The owner merges the specification PR to put the approved work on `main`. See [development checks](development.md) and [evaluation and trust](evaluation.md).

## Implement one ready capability

The selector chooses the lowest priority number among specified capabilities whose dependencies are accepted on `main`. It reads the [registry](../specs/capabilities.json) and [accepted IDs](../specs/accepted.json). GitHub issues track intent and progress. Website, explorer and factory work stays on its own issues.

Resume a matching PR if it exists. Otherwise use a separate candidate worktree. If the queue is empty, explain blocked dependencies or point to exploration and specification. Stay within the selected stage.

### Agent handoffs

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

## Existing work and workflow changes

Keep existing issue numbers, PRs and accepted IDs. Pick up an open question with `/asrai-explore`, a decided outcome with `/asrai-spec`, or a ready capability with `/asrai-next`. Use the current issue stage labels to show progress. If a feature exposes an ambiguous requirement, return the smallest example to exploration or specification and review the contract separately.

The [stage definitions](../factory/workflow.json) and [repository skills](../.agents/skills/) are maintained together. To change a handoff, update them in one factory PR with a worked example and verification. The existing npm commands also work from a terminal. The [foundation decisions](decisions/0002-github-workflow.md) describe owner control of merges.
