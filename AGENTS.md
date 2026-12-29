# Asrai agent instructions

Asrai is an experiment in autonomous software production and an independent diagrams-as-code engine. The README is the product vision. The factory, executable specifications and evidence are the immediate investment. No Mermaid implementation code belongs in product code. Do not claim compatibility without a passing independent report.

## Choose the requested stage

Use the [workflow guide](docs/github-workflow.md) for both slash commands and plain-language requests. Start at the requested stage and stop at its review point. Reuse existing issues, studies and PRs.

For specification or implementation, [start from current main](docs/github-workflow.md#start-from-current-main) before acting. Read the returned instructions and use the plan from that same SHA. Discard both on failure or main movement. Never run candidate planning code.

The orchestrator [reconciles issues and the wiki](docs/github-workflow.md#keep-issues-and-the-wiki-current) on entry to specification or implementation and after observing a merge. Include [publication checklist #151](docs/github-workflow.md#reconcile-publication) even for closed origins and a current wiki. Keep exploration lightweight. Include architecture impact in each PR. Record [website impact](docs/github-workflow.md#website-impact) in feature specifications, issues and PRs. Review the decision independently and reconcile linked examples through verified publication. Keep delivery separate from engine acceptance.

Write [Understanding Asrai](https://github.com/Rfaering/Asrai/wiki) for the owner returning to the project. During upkeep, [revise the explanation in place](docs/github-workflow.md#writing-for-the-wiki) with worked examples, design trade-offs and limits. Keep commit history in Git and operational state in issues. Check the reading path independently before publishing substantive edits.

- [Explore](.agents/skills/asrai-explore/SKILL.md) (`/asrai-explore`) investigates a question. Give the owner evidence to choose, revise or park a direction. A chat answer can be the entire result.
- [Specify and break down](.agents/skills/asrai-spec/SKILL.md) (`/asrai-spec`) takes a chosen direction through executable examples, ordered capability issues and independent specification review. For engine changes prepare a factory PR for owner review. Other work can use reviewed issues alone.
- [Implement](.agents/skills/asrai-next/SKILL.md) (`/asrai-next`) runs one ready engine capability or a named issue such as `/asrai-next #63`. Fetch main and plan before setup. Follow [named issue checks](docs/github-workflow.md#named-issues) for non-engine work. Only for a ready engine capability, read `specs/flowchart-core.md`, `specs/protocol.md`, `docs/development.md` and `docs/decisions/0001-foundation.md`. Run `npm ci --ignore-scripts`, `npm run check`, `npm test` and `npm run factory:next` in the trusted checkout. Require a fresh matching `.factory/task.json`.

Only a specified capability with accepted dependencies can enter implementation. Keep new diagram types and future infrastructure outside product work until separately specified and authorized.

## Boundaries

- Product code lives in `src/`; developer tests can live in `tests/`. Keep parsing, semantic model, layout and SVG rendering separable by plain data. Introduce modules as capabilities need them; do not build speculative plugin systems, animation engines, applications or services.
- Product must not import Mermaid, the oracle, fixtures, evaluator, or factory. Third-party layout/text-measurement libraries may be proposed with an ADR, exact pins and independent acceptance. Do not copy Mermaid's parser, renderer, tests or algorithms. Treat public documentation and observed input/output as discovery evidence.
- Mermaid and Playwright are reference/evaluation tools only, installed separately under `reference/`. Do not inspect upstream implementation source to implement a capability. An evaluator may inspect public type declarations/package metadata to maintain the observation adapter. Record provenance for every imported fixture; current fixtures are authored here.
- The product adapter is the sole process boundary; stdout contains exactly one JSON response. Never consult acceptance data at runtime. Source order and generated identifiers must be deterministic.
- Run trusted review and evidence capture from a separate base checkout. It owns the fixtures, policy, accepted IDs, shared evaluator and pinned browser. The candidate contributes only its product source to check execution. The explorer uses the shared engine. Factory and evaluator code must not import the explorer or other documentation modules.

## Implementation and review

For every PR that changes the website, use Capture to record the built site and attach the video in the PR description. Follow [website demos](docs/github-workflow.md#website-demos) even for mixed changes. Verify playback before marking the PR ready.

Use GitHub issues for requested outcomes and PRs for the owner's verification. For a product feature, the controlling agent orchestrates separate builder and reviewer subagents, optionally delegates corrections to a fixer, and delegates opening or updating the feature PR to a separate PR author. Follow `factory/workflow.json` and the handoffs in `docs/github-workflow.md`. The reviewer verifies the final candidate using the trusted base after any source correction.

For engine features, the PR author includes the technical change, worked example, related tests, the independent review outcome and live test explorer screenshots at immutable PR-head URLs. The engine PR adds exactly one ID to `specs/accepted.json` and uses `Closes #N`. Merging records acceptance. The independent reviewer and orchestrator must each inspect the final explorer images and give the PR author separate findings. Calculate readiness from the specification state and accepted dependencies. Track development progress on the linked issue. Never enable native auto-merge.

Recheck engine screenshot links whenever the PR head or base changes. Follow [reviewed refresh](docs/github-workflow.md#refresh-screenshot-links) only for unchanged, independently verified source and PNGs. Repeat review and capture when evidence changes or cannot be verified.

Apply the [risk and handoff policy](docs/github-workflow.md#risk-and-handoff) to every PR. Propose a rating, obtain independent confirmation on the final diff and respect owner holds and higher ratings. Use only the trusted main checkout for transitions. Mark verified work ready and wait for fresh checks. Automatically merge authorized Minor work and [eligible Medium engine features](docs/github-workflow.md#two-visual-reviews) through the protected exact-head command. Medium automation requires two direct visual approvals in the trusted session. Leave other Medium and all High work to the owner. More restrictive owner or session instructions always prevail.

The builder works under `src/` and `tests/` and runs `npm run evaluate -- --capability FCxxx` for quick feedback. The reviewer runs the base-owned evaluator against the committed candidate. It covers the capability, its dependencies and accepted regressions. Keep machine reports under ignored `artifacts/` or in CI, and embed the explorer captures in the PR.

Keep specification, evaluator and factory changes in their own reviewed PRs. They include changes to the explorer, fixtures, reference, protected repository rules and toolchain. `specs/accepted.json` is feature merge state and is the only protected-path exception for product changes. The builder leaves it alone. CI compares it with the trusted base and only permits adding the evaluated capability. A contract problem returns to discovery with a minimal reproduction and then independent specification review. Verify the reference and reseal contract changes as instructed in `docs/evaluation.md`.

## Tests and definition of done

- Add focused developer tests for new behaviour and discovered bugs. The acceptance suite is independent; tests that only mirror implementation are insufficient.
- For engine features run `npm run check`, `npm test`, selected-capability evaluation and accepted regressions. For other work use the [checks by scope](docs/github-workflow.md#named-issues). For oracle/spec changes also run `npm run reference:install`, `npm run reference:browser`, `npm run reference:verify` and `node --test reference/tests/*.test.mjs`. Run `node docs/reviews/interactive/verify.mjs` for explorer or shared-engine changes.
- Correctness gates include acceptance/rejection, canonical semantics, finite bounded geometry, non-overlap, attached paths, safe SVG, labels, deterministic output and process limits. Quality/performance proxies are advisory unless the reviewed policy explicitly makes a budget hard. No pixel-match compatibility claims.
- Ready for the owner means the reviewer signed off on the candidate, trusted evaluation and regressions passed, and the PR shows the results and remaining limitations. Only the trusted handoff may perform an authorized automatic merge.
- On failure, classify it using `factory/workflow.json`, minimize the input, record the cause/correction and retry. After three attempts without improvement, record the blockage and report the decision needed. Keep the run scoped to one capability. Never weaken criteria or turn infrastructure failure into a skip/pass.

## Records

Use small ADRs under `docs/decisions/` for significant commitments. Use `docs/discoveries/` for observations/uncertainties and `docs/failures/` for failed iterations. Record reference version, command, input, actual/expected, source digest and conclusion. Keep the backlog as the source of work order; avoid parallel prose roadmaps. Do not commit, publish, send messages or change remote repository settings unless the task authorizes it.
