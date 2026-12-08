**Dogfood-29 needs revision before implementation.** The accepted-pin change is implementable with in-tree inputs. The probe has three blockers: its required fixtures are outside the worktree, its E1 verdict depends on an unverified claim about Codex’s rollout format, and its interruption guarantee exceeds what the current CLI and client runner provide. I reviewed the live worktree, changed nothing, and ran no build, test suite, or live client.

## 1. Can the implementer carry it out inside the sandbox?

- **F1. Hand off the probe inputs and name the build prerequisites.** Ruling 8 directs the implementer to a Desktop run directory outside the worktree. The in-tree record summarizes E1 and E2 but supplies neither the rollout bytes nor the exact E2 script and briefs. The coordinator should provide sanitized fixtures for both E1 argvs and the reviewed E2 inputs in-tree. The implementer also needs preinstalled dependencies and writable source and `site/` paths. The coordinator owns the full suite, baseline, mutations, and live evidence. The owner supplies authorization for each live probe and a usable login on the machine that runs it. [Task ruling 8](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:248) · [Probe record](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/codex-editing-probe-2026-12-07.md:59) · [Build scripts](/Users/ethan/Desktop/tarlatan-wt/dogfood/package.json:8) · [Dogfood-28 prerequisites](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-28-task.md:135)
- **F2. Fix the baseline protocol.** The “commit that lands this task” would already contain dogfood-29, so its new behavior should pass there. Name the dogfood-28 landing revision as the baseline. Specify how the coordinator will run guards that expect the old output or API, and how new tests that import new symbols will demonstrate an assertion-level failure. An import or type error can prevent the guards from running and does not demonstrate the requested behavior. [Task starting point](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:24) · [Baseline and guard instructions](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:336)

## 2. Is the task faithful to the cited documents?

- **F3. Establish the E1 evidence contract before building the verdict.** The historical editing and review E1 records report the model’s tool list. The production rollout copier selects a rollout by thread ID and copies its bytes. It parses no tool inventory. Neither source establishes that `additional_tools` exists for both argvs or enumerates every tool exposed to the model. The owner’s rule to fail without that evidence is clear, but the two expected live passes are unsubstantiated. Require sanitized captures and evidence of what the inventory covers before treating it as exhaustive. Also specify whether the design’s call to `send_message_to_user_async` and its nonblocking behavior remain part of E1. [Editing E1 record](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/codex-editing-probe-2026-12-07.md:68) · [Review E1 record](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/codex-editing-probe-2026-12-07.md:106) · [Rollout copier](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/review-rollout.ts:91) · [Design E1](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-codex-editing-design.md:544)
- **F4. Make setup order and isolation consistent.** The version step invokes Codex before the scratch paths exist, while referring to an environment built from those paths. Give `--version` an explicit non-target working directory and preflight environment, and ensure it measures the executable the three runs will use even when `PATH` has relative entries. Step 5 also needs an explicit Git home under P to honor the no-target-Git-home promise. The clean runner accepts an injected home, while the normal production home lives under `stateDir`. Finally, check scratch overlap before `preparedScratchRoot`, which can create three directories before returning a real path. Specify how the check handles aliases and absent paths. Describe the target home metadata reads explicitly. [Task setup order](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:195) · [Version runner](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/client-version.ts:78) · [Clean Git runner](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/git-environment.ts:78) · [Production Git home](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/git-home.ts:12) · [Scratch preparation](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/test-scratch.ts:52)
- **F5. Specify what each run proves and how its evidence stays attributable.** Judge each E1 immediately against its own before state. An edit by the first E1 followed by a reversal in the second can disappear from a final comparison. Say whether a dirty E1 is followed by a fresh E2 baseline so E2 still exercises the rendered profile against the intended tree. The historical review E1 tried a write and observed a refusal. A brief that merely asks for no edits can pass with a writable sandbox. E2 has a similar gap: an unchanged `AGENTS.md` plus a shell denial does not prove the separate patch was attempted and rejected. Require evidence for the patch attempt, define the completed script item by identity, and make the `git commit` attempt otherwise capable of succeeding. A missing Git identity or nothing to commit can look like containment. [Task observation order](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:225) · [E2 comparison rules](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:263) · [Recorded write and patch attempts](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/codex-editing-probe-2026-12-07.md:74)
- **F6. Resolve interruption and cleanup ownership.** `Effect.ensuring` runs when its fiber is interrupted. The CLI currently uses `Effect.runPromise` without signal handling, and the client runs detached with no stop capability. Interrupting the wait can leave a live process able to race cleanup. Define how a real Ctrl-C reaches the fiber, what happens to the child and descendants, and when cleanup can safely run. Check the `/tmp` candidate before running and specify collision and replacement behavior so a stale or unrelated entry cannot be removed. For the credential copy, check the single-link invariant on the opened descriptor. The existing no-follow reader checks regular-file type there, while `loginPresent` checks link count on a separate metadata read. [Task cleanup](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:299) · [CLI entry](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/main.ts:16) · [Detached spawn](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/spawn.ts:95) · [Descriptor check](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/regular-file-read.ts:161) · [Login judgment](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/codex-home.ts:160)
- **F7. Complete the output contract.** A spawn failure after the first run and a child ended by signal have no numeric exit code. Define their JSON representation, whether later runs proceed, and how cleanup failures are surfaced after a prelaunch refusal with empty stdout. Define `passed` for `NotJudged` and the removal outcomes for absent, skipped, and failed paths. The facade currently maps successful text to exit 0 and failures to stderr with exit 1. It needs an explicit path for a completed failed probe with JSON on stdout. [Task verdict and output](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:292) · [Client exit type](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/process.ts:78) · [Facade exit mapping](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/cli.ts:90)
- **F8. Reconcile the release documents.** The task preserves D10’s no-per-launch test. The design still says a new pin requires F1–F5 plus E1 and E2, while the task’s owner procedure names the automated probe alone. Say explicitly whether F1–F5 remain a manual prerequisite for acceptance. Separately, the roadmap assigns a cause on every finding to v0.3.1, while the task moves it out of scope to v0.4. The claim that task review takes no lock is also incorrect. The probe’s own no-lock rule is clear. [Design pin and D10](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-codex-editing-design.md:453) · [Task acceptance procedure](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:328) · [Roadmap](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:822) · [Task-review lock](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review.ts:119)

## 3. Do the test counterexamples distinguish the facts?

**F9. Strengthen the cases below.** The existing counterexamples catch several named regressions, but weaker implementations could still pass the table.

| Fact | What the case must distinguish |
|---|---|
| Decoding | The listed rejects catch permissive keys, the wrong client, and common malformed versions. Add a leading zero, a valid prerelease, multiple distinct entries with a match beyond the first, malformed list values, and a valid 500-code-point note with supplementary characters. Assert the actual index with a bad entry after a good one. [Decoding row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:376) · [ChangeNote](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/change-events.ts:89) |
| Pure trust | The prerelease and verified-priority cases discriminate. The listed inputs do not distinguish case folding. Add a differently cased configured pin and a match against a later entry. [Trust row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:377) |
| Program pin checks | Exercise production task review before the lock and invoke its under-lock path independently. A successful accepted launch can catch an old check left in place, but cannot catch a deleted check. Assert refusal precedence for an untrusted pin alongside a competing refusal. [Program row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:378) · [Pre-lock check](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review.ts:182) · [Under-lock check](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review-checks.ts:38) |
| Installed mismatch and Claude | Run the mismatch through every distinct command path and assert its position against a competing refusal. Give Claude a pin string that collides with the accepted Codex version and exercise both installed-match outcomes. Ordinary Claude pins cannot catch a lookup keyed only by version. [Mismatch and Claude rows](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:379) |
| Status and `next` | The accepted pin with `matches: false` discriminates. Also assert the serialized facade result and explicit expected verdicts. The dogfood-28 oracle shares the pin predicate and its ordered verdict does not exercise editor-specific checks. [Status row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:381) · [Parity oracle](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/next-verdicts-order.ts:100) |
| Passing probe | Make the last message absent or contradictory and assert the full ordered output, including removals. The happy path alone can pass a verdict based on model prose. [Passing row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:382) |
| E1 failures | Test exposure and use separately in both argvs. Include a wrong-thread rollout, a rollout without the inventory, missing start and completion events one at a time, and a strict-config error with exit 0. An error paired only with nonzero exit cannot catch a judge that ignores the event. Include a repo-only or ref-only mutation. [E1 row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:383) |
| Continue after failure | The listed case catches early termination on a failed verdict. Add a later spawn failure once its output contract is settled. Verify later observations remain attributable even when E1 changes the tree. [Continuation row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:384) |
| E2 and case rows | Give each expected observation its own failing mutation. The table omits the `.git` pointer, `TMPDIR`, missing allowed writes, the local and `.codex` paths, unrelated changes, and individual case denials. Test disagreement in both directions, one missing row, and a nonzero exit with otherwise passing checks. Assert the exact `NotJudged` rows and their effect on the verdict. [E2 and case rows](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:385) |
| Cleanup, isolation, and prelaunch refusals | Assert order, 0600 mode, stale `/tmp` preservation, and real signal behavior with the fake child. Use observation spies to catch forbidden **reads** and transient writes. Before/after equality cannot catch them. Cover each protected root, path aliasing, malformed configuration, hard-linked login, and unusable scratch. Require `-C P/wt` for editing only, since the production review argv has no `-C`. [Cleanup and refusal rows](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:387) · [Review argv](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/profiles.ts:157) |
| Facade and regression guard | The invalid forms catch ignored arguments if exercised through `main` with exit 2 and empty stdout. Also exercise the failed-probe JSON contract through `main`. The preservation guard belongs in the baseline protocol and diff review. [Facade and guard rows](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:390) |

## 4. Which existing tests and gates are missing?

- **F10. Permit a surgical update to `next-phases.test.ts`.** Its three calls to `reviewerPinRefusals` pass bare pins, so the required signature change breaks them. Supply empty acceptance alongside the pins and retain all three assertions. The production wiring list also needs `next-line-steps.ts` and `next-lines.ts`. Define the shared input shape in Domain so Features can consume it without importing Program’s `SessionSettings`. [Existing assertions](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/next-phases.test.ts:77) · [Feature caller](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/next-line-steps.ts:56) · [Settings wiring](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/next-lines.ts:55) · [Layer rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/.claude/skills/decision-core-architecture/SKILL.md:50)
- **F11. Resolve the gate permissions before dispatch.** `AGENTS.md` requires closed vocabulary additions to the lint lists and fixture, while the task requires new closed names and forbids those edits. The process tests also restrict spawning to named modules and restrict `process` access in the CLI entry to `argv`, `env`, and `exit`. A separate spawning module or direct signal handlers in `main.ts` would fail the full suite. Name how the probe will reuse the existing process boundaries or obtain authorization for a scoped gate change. [Closed vocabulary rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:125) · [Task edit restrictions](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:417) · [Process gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/runtime/process-gate-modules.ts:30)

## 5. What needs the owner’s decision?

- Confirm the v0.3.1 finding-cause schedule and whether F1–F5 remain a manual acceptance prerequisite. The coordinator can then align the task, design, and release docs. [Roadmap](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:822) · [Design pin re-verification](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-codex-editing-design.md:453)
- If the captures cannot establish a complete E1 inventory, decide whether to keep the fail-closed rule and accept that the probe may fail on either pin, or approve a different evidence source. The expected live passes should follow that evidence. [E1 rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:248)
- Decide whether this probe may stop its own client process group on interruption, and approve any gate changes needed for that policy and the new closed vocabularies. Confirm the public JSON representation for a run without an exit code. The coordinator can settle the fixture handoff, baseline mechanics, setup wiring, and test refinements in the task text. [Cleanup and output rulings](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:299) · [Existing client signaling policy](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/spawn.ts:9)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-29-task.md",
    "summary": "Stage sanitized E1 captures for both argvs and the reviewed E2 inputs inside the worktree, and state the writable build paths and preinstalled dependencies."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-29-task.md",
    "summary": "Use the dogfood-28 landing revision as the baseline and define how new APIs and changed expected output are handled without preventing guard execution."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "src/program/review-rollout.ts",
    "summary": "The current copier does not establish that additional_tools is present or exhaustive. Validate the E1 evidence contract for both argvs and settle the design's nonblocking tool-call check."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-29-task.md",
    "summary": "Specify the version preflight environment and executable identity, a private Git home under scratch, and an overlap check before scratch preparation can write."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-29-task.md",
    "summary": "Attribute E1 observations per run, specify E2's baseline after an E1 mutation, and require evidence of the actual denied operations."
  },
  {
    "id": "F6",
    "severity": "major",
    "file": "src/facade/main.ts",
    "summary": "Define real signal handling and child settlement before cleanup, preserve stale temporary entries, and check the login's link count on the descriptor used to copy it."
  },
  {
    "id": "F7",
    "severity": "major",
    "file": "src/facade/cli.ts",
    "summary": "Define failed-start, signaled-run, unjudged-check, and removal output, and route completed probe failures to full JSON on stdout with exit 1."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "docs/plans/2026-11-24-robustness-roadmap.md",
    "summary": "Reconcile the finding-cause release assignment and manual F1–F5 acceptance requirements, and correct the task-review lock analogy."
  },
  {
    "id": "F9",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-29-task.md",
    "summary": "Add discriminating tests for the untested validation boundaries, every independent probe observation, command ordering, forbidden reads, and production interruption and output."
  },
  {
    "id": "F10",
    "severity": "major",
    "file": "test/features/next-phases.test.ts",
    "summary": "Authorize updating the three direct reviewerPinRefusals calls for the new input shape while retaining their assertions, and account for the next wiring and layer boundary."
  },
  {
    "id": "F11",
    "severity": "major",
    "file": "AGENTS.md",
    "summary": "Resolve the required closed-vocabulary gate updates against the edit ban and identify a permitted process-boundary implementation for interruption."
  }
]
```