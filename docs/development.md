# Working on Asrai

Choose [exploration, specification or implementation](github-workflow.md) in Codex. The commands below reproduce the checks behind those entry points.

## Choose the checks

[Start from current main](github-workflow.md#start-from-current-main) before setup. The planner fetches main and returns instructions with the selection. Add an issue number such as `node factory/plan.mjs 63` to check a named request. Use the fetched launcher if your checkout predates this command. Planning leaves the working tree alone. For work outside the engine, use the [checks for that issue](github-workflow.md#named-issues).

## Engine implementation checks

Use Node 24.13.1 (`.node-version`) and npm 11.10.0 (the validated lockfile generator). Commands below work from the repository root in PowerShell or a POSIX shell.

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run factory:next
```

Root installation has no dependencies and does not install Mermaid. Read the specs named in the generated task packet, implement its selected capability under `src/`, and add focused developer tests. Run the evaluation command from the packet. For example, FC001 uses:

```sh
npm run evaluate -- --capability FC001
```

Run `npm run evaluate` for the full milestone gap report. The command exits nonzero while selected product expectations fail. `npm test` reports engine, factory and developer test results.

See [flowchart scope](../specs/flowchart-core.md), the [request protocol](../specs/protocol.md) and [accepted capabilities](../specs/accepted.json) for the current behavior.

For live differential evaluation and SVG inspection, install the separate oracle:

```sh
npm run reference:install
npm run reference:browser
npm run reference:verify
node --test reference/tests/*.test.mjs
```

On Linux, Chromium system libraries may be needed: `npm exec --prefix reference -- playwright install --with-deps chromium`. Downloads are required for initial npm/browser installation, then the oracle serves local assets and blocks external browser requests. Node and the browser binary are pinned; native fonts are host-provided, so only compare visual artifacts within the same environment.

## Repository map

| Path | Responsibility |
| --- | --- |
| `src/` | Engine, adapter, parsing, layout, animation and SVG rendering |
| `reference/` | Isolated pinned Mermaid/Chromium environment and observed reference results |
| `specs/` | Scope, protocol, capability DAG, protected acceptance inputs and merge state |
| `fixtures/xy/` | Ordered bar examples and malformed input for the XY milestone |
| `fixtures/flowchart/` | Authored, independently oracle-verified examples and expectations |
| `evaluation/` | Shared engine, trusted contract loading and integrity, process boundary and checks |
| `factory/` | Work selection, agent handoffs, PR validation and the trusted merge gate |
| `website/` | Homepage, pinned engine build and browser tests |
| `tests/` | Implementation-owned developer tests, run by `npm test` |
| `docs/decisions/` | Small architecture decisions |
| `docs/discoveries/`, `docs/failures/` | Minimal findings and corrective-loop records |
| `docs/reviews/` | Live test explorer and screenshots referenced by feature PRs |
| `.github/workflows/` | Foundation/oracle CI and base-owned product acceptance |
| `artifacts/`, `.factory/` | Ignored local output and task packets |

`factory/workflow.json` maps stages to the repository skills in `.agents/skills/` and describes implementation handoffs. `npm run factory:status` shows the registry. `npm run --silent factory:queue` previews the [engine queue](github-workflow.md#engine-queue) from local files without touching task packets or issues. `npm run factory:next` selects one ready implementation and writes `.factory/task.json`. An empty queue clears any previous packet and exits with status 1. Only a successful selection on current `main` starts a build.

## Specification and evaluator changes

Use `/asrai-spec` for a chosen direction. Update the executable criteria and issue map together. Verify the pinned reference with the four reference commands above. Run `npm run acceptance:seal` after reviewing the protected diff, then `npm run check` and `npm test`. For explorer or shared engine changes also run `node docs/reviews/interactive/verify.mjs`. Show the proposed queue with `npm run factory:status` and test the selector. The owner reviews the proposal before implementation.

## Trusted feature review

Use a separate trusted checkout for feature review and keep reports there. Source digests cover the product source tree. The evaluator rejects symlinks and compares source and contract digests before and after the run.

```sh
node factory/ci-accept.mjs --candidate C:/path/to/candidate --base FULL_BASE_SHA --capability FC006 --mode review
```

Run from a clean trusted checkout against a committed candidate. The mode above checks builder output before the PR author adds the acceptance entry. CI checks the final candidate, requires the exact feature acceptance entry and checks the explorer evidence. [Feature PR workflow](github-workflow.md)

## Common failure actions

- **Acceptance integrity error:** inspect protected diffs. Restore accidental changes; proposed contract changes go through separate review. Do not reseal reflexively.
- **Browser executable missing:** install the pinned reference package and browser. Do not skip visual checks.
- **Oracle mismatch:** preserve input/observed/expected/version; investigate pin/config drift or a wrong assumption before changing expectations.
- **Candidate timeout/invalid response/permission denial:** inspect the product protocol and source boundary. Debug logs belong on stderr; reference/evaluator access is forbidden.
- **Product failure:** minimize the counterexample, add a developer regression, correct the implementation and rerun the selected capability plus accepted regressions.

Significant choices go in ADRs; failures/discoveries use the small templates in their directories. License selection remains an owner decision; publishing the repository does not assign a project license. See [ADR 0002](decisions/0002-github-workflow.md) for merge protections and the single-owner review model.
