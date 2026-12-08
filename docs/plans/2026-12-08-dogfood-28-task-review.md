Dogfood-28 needs revision before implementation. The main blockers are the mismatch between status’s Codex home judgment and the commands’ judgments, the unresolved policy for a new production HEAD read, and a parity helper that cannot compare several of the requested outcomes. I reviewed the live worktree and changed nothing. The test and gate findings below are from source inspection.

## 1. Can the implementer carry it out inside the sandbox?

- **F1.** The implementation and tests can use in-tree inputs. The session harness supplies a fake client and a stand-in login, and the task-review fixture supplies path inspection and an injectable uncommitted-worktree read. The implementer’s sandbox still needs writable source and `site/` paths, preinstalled dependencies, and permission for the git reads made by the authorized build commands. Dogfood-27 explicitly allowed `check`’s internal git calls. Dogfood-28 drops that exception while `check` still invokes `git ls-files`. Restore the exception and name the prerequisites. The coordinator owns the full suite, base and mutation runs. Specify the base revision, require the new cases to fail and the guards to pass on that base, and map each mutation to its test as dogfood-27 did. The owner supplies the rulings in question 5 and authorization for any live task review. [Session harness](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/session-harness-build.ts:100) · [Task-review fixtures](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/task-review-fixtures.ts:56) · [Build scripts](/Users/ethan/Desktop/tarlatan-wt/dogfood/package.json:8) · [Prose gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/tools/prose/check.sh:14) · [Dogfood-27 execution rules](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-27-task.md:222)

## 2. Is the task faithful to its sources?

- **F2.** The release timing conflicts with both cited records. The roadmap and assisted-cycle record put the shared phase table before the release. Dogfood-28 attributes its deferral to v0.4 to a later owner decision. Record that superseding decision in the roadmap and link it from the task. R9 itself is quoted accurately. [Dogfood-28](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-28-task.md:5) · [Roadmap](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:812) · [Assisted-cycle record](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-19-assisted-cycle-plan.md:3953)
- **F3.** Ruling 2 points to a judgment that can produce the wrong verdict. Status refuses a missing home directory. `review` tries to provision it before checking the login. With a valid login and only `home/` absent, the command can proceed while the proposed `next` judgment refuses. Ruling 3 also omits `CodexHomeRefused` from task review’s pre-login check. That command rejects unsafe existing entries, permits absent directories at that check, and reports missing login for an absent root. Specify the two command-specific judgments over the same read-only observation, with directory creation covered by the agreed presumption. [Dogfood-28](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-28-task.md:75) · [Program home preparation and status judgment](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/codex-home.ts:131) · [Task-review login judgment](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review-checks.ts:77)
- **F4.** Ruling 4 needs production wiring and a rule for unavailable prerequisites. Dogfood-14 ruling 1 still says `next` reads what `status` reads through the same functions. The new HEAD read can run where status deliberately skips git because the target, layout, or git home is unusable. In those cases production close may stop during the setup this task presumes. Specify when the pinned reader is available and what the line shows when it is unavailable. Include the production status wiring in scope. [Dogfood-14 ruling 1](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-01-dogfood-14-task.md:31) · [Status’s skip conditions](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/status-checks.ts:16) · [Production status wiring](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/status-reads.ts:164) · [Close’s reader](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/handoff.ts:219)
- **F5.** The departure input has no corresponding `next` line. `nextCandidates` emits a flagless `Review`, and its displayed client comes from the schedule. The command accepts an explicit client departure. Define whether the task means parity only for the review actually displayed or also calls for candidates with departure arguments. The latter changes the public output and needs a ruling. [Candidate construction](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/next.ts:99) · [Displayed schedule](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/next-schedule.ts:22) · [Command client selection](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/review.ts:84)

## 3. Do the counterexamples distinguish the facts?

| Fact | What the test must distinguish |
|---|---|
| **F6. Codex review** | The stated collisions catch ignoring the pin and appending login to a rule refusal. Add an unverified pin behind `CheckRequired` to catch moving the pin ahead of the log phase. Exercise unsafe home plus missing login, provisionable absence, and a fully passing Codex reviewer. Name the first, between, and gate schedule cases so a fix wired to only one slot fails. [Launch order](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/attempt.ts:180) · [Home preparation](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/codex-home.ts:131) |
| **F6. Task review** | Pin plus restore hold distinguishes the first two steps. The restore counterexample works only when the fixture would also yield a later refusal. Add a verified pin with failing rules and missing login, an unsafe home with missing login, and an allowed control. The current row would pass an implementation that checks login before the rules whenever no restore is held. [Task-review rule order](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review-checks.ts:38) · [Login order](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review-checks.ts:77) |
| **F6. Close** | Moved HEAD with a failed or skipped check catches dependence on status’s HEAD. `WrongState` with moved HEAD can still pass if `next` reads early and discards the result. Assert zero dedicated reads on refusal, and include `CheckRequired` or `GateReviewOwed` as an earlier refusal. In an otherwise admissible close, give status a stale moved HEAD and the dedicated reader the base. Assert allowed and one dedicated read. Cover both `GitCommandFailed` and `GitOutputUndecodable`, and test the production wiring and read-only behavior on an eligible close. [Close phase order](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/handoff.ts:169) · [HEAD failure tags](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/handoff-git.ts:75) |
| **F7. Presumed line** | The exact goldens distinguish old wording, duplication, and placement. The prose still needs to account for restore precheck and the other unmodeled steps. Snapshot checks are undecided. The command also settles before later checks, and the existing facade docs name admission and waivers as gaps. Bound the parity promise and state which of those gaps the owner is adding to the presumed set. [Inventory](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/next-phase-inventory-2026-12-08.md:71) · [Facade exceptions](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/README.md:195) |
| **F6. Regression guard** | Existing gate tests protect ordinary log-phase behavior. Their held and moved-HEAD cases do not combine those states with a failing reviewer pin. The new collision case above is needed to kill that ordering mutation. Keep the existing exact reason arrays, including `WrongState` with `CheckRequired`. [Existing Program parity cases](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/check-gate-next-actual.test.ts:80) |

## 4. Which existing tests and gates need attention?

- **F8.** The required `agreesWithRun` comparison cannot pass as written for typed failures. `NextRefused` maps to `{ refused: [...] }`, while every non-`CommandRefused` error maps to `{ failed: String(exit) }`. That affects pin, home, login, and HEAD errors. Authorize a new helper or a surgical extension that compares the specified tags and continues to check exact ordered reasons and no append on refusal. [Parity helper](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/check-gate-next-parity.ts:44)
- **F9.** The existing all-lines oracle expects a single `allowed` result after its modeled log phase and still feeds status’s HEAD into finished close. Its contract needs a surgical update for the three changed lines while preserving assertions for all other lines. An injected HEAD reader may also require fixture updates. Name the three old wording literals explicitly. TypeScript checks existing test call sites, and TypeDoc treats undocumented or unexported API references as errors, so capability wiring must account for both. [Verdict oracle](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/next-verdicts-fixtures.ts:131) · [All-lines equality](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/next-verdicts-fixtures.ts:217) · [Facade literal](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/facade/next.test.ts:179) · [Format literal](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/next.test.ts:76) · [Escape-test literal](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/next-escapes.test.ts:105) · [TypeDoc gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/typedoc.json:14)

## 5. What needs the owner’s decision?

Confirm the release deferral if the later decision has yet to be recorded. Confirm the exception to dogfood-14’s read contract for close, including what happens when safe production wiring for the pinned reader is unavailable. Confirm the two provisional output decisions, namely representing a HEAD read failure under `NextRefused` in text and JSON, and the wording and coverage of the presumed set. Ask about departure candidates only if the slice is meant to add them. The remaining findings can be resolved by describing existing command behavior, specifying discriminating tests, and authorizing the necessary fixture edits. [Roadmap](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:812) · [Dogfood-14 read contract](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-01-dogfood-14-task.md:31) · [Provisional rulings](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-28-task.md:90) · [Verdict schema](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/next.ts:83)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-28-task.md",
    "summary": "State the writable build and dependency prerequisites, restore authorization for internal build git reads, and specify the coordinator's base and per-fact mutation protocol."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "docs/plans/2026-11-24-robustness-roadmap.md",
    "summary": "The cited roadmap and execution record still schedule the shared phase table before release. Record the superseding deferral to v0.4."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "src/program/codex-home.ts",
    "summary": "The status home judgment refuses provisionable absence while review can proceed. Task review also rejects unsafe existing home entries before it checks login. Specify both command-specific judgments."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "src/program/status-checks.ts",
    "summary": "Resolve the dedicated HEAD read against dogfood-14's read contract and define the verdict when target, layout, or git-home prerequisites preclude a safely wired pinned read."
  },
  {
    "id": "F5",
    "severity": "minor",
    "file": "src/features/next.ts",
    "summary": "Next emits a flagless review candidate. Clarify whether departed reviews are outside the displayed-line contract or require new candidates."
  },
  {
    "id": "F6",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-28-task.md",
    "summary": "Add phase-collision and positive controls for reviewer selection, pin and home ordering, and close's independent HEAD source. Assert zero dedicated reads on earlier refusal and cover production wiring."
  },
  {
    "id": "F7",
    "severity": "minor",
    "file": "research/next-phase-inventory-2026-12-08.md",
    "summary": "Reconcile the presumed-set wording and parity promise with restore precheck, settle, admission, and waiver gaps. Keep snapshots explicitly undecided."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "test/program/check-gate-next-parity.ts",
    "summary": "The mandated helper compares typed command failures as failed exit strings and next verdicts as refusal arrays. Authorize a tag-aware parity helper that preserves exact reason order and the no-append check."
  },
  {
    "id": "F9",
    "severity": "major",
    "file": "test/program/next-verdicts-fixtures.ts",
    "summary": "Authorize surgical updates to the all-lines oracle and any required capability fixture wiring. Enumerate the three existing wording assertions alongside the eight goldens."
  }
]
```