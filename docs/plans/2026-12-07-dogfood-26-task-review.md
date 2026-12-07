**Revise the task before handing it to the implementer.** Slice F is scoped correctly, including the deferral of the check gates to slice G. The main blockers are the missing holder-liveness protocol, the incomplete mapping from holder results to check outcomes, and an ambiguous waiver and status contract.

I reviewed the clean worktree at `fb0da9ff891464c0c12cb553a6994be7109813e2`. I changed nothing and ran no suites. `git status` returned the revision and clean status despite warnings that xcrun could not create its cache file.

## 1. Sandbox and ownership

The implementer can write the feature and its tests with worktree inputs. The owner’s `check.sh`, real target dependencies, and live clients are unnecessary for implementation. The task should explicitly assign execution of the real Git, CLI subprocess, and SIGKILL fixtures to the coordinator. The dogfood-21 precedent says the editing sandbox cannot run the CLI subprocess and real `ps` tests. It also distinguishes the permitted `bun run docs` and `bun run check` commands from the full suite. Repeat that distinction in the task and allow those checks by name. The prose gate itself calls `git ls-files`, so clarify that the restriction on direct Git commands does not prohibit Git inside an authorized check. [F1: Dogfood-26 task](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:152) · [Dogfood-21 verification](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-dogfood-21-task.md:207) · [Prose gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/tools/prose/check.sh:14)

The coordinator supplies the warning-free docs build, full suite, base and mutation evidence, and comment and prose sweeps. The design also calls for a live C8 case. Give that case an explicit coordinator checkpoint and obtain the owner’s authorization for any live client launch. The real session that replaces `check.sh` belongs to slice G. [F1: Design verification](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:467) · [Slice G](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-plan.md:214) · [Launch authorization](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:18)

## 2. Fidelity to the design and plan

- **F2 — C8 needs an observable holder identity.** `LauncherRecorded` identifies `tl`. The existing `await` loop checks that launcher, and `runTestGroup` keeps the detached holder PID inside Runtime. The process listing already has PGIDs, but the proposed records supply no way to associate a live holder or its remaining group members with a check and command after `tl` dies. Specify how the identity becomes observable before the command can run, how PID reuse and unavailable listings are handled, and how admission, status, and await share the decision. The holder kills its own group on channel close, so the SIGKILL test needs a controlled window that reliably witnesses the group alive after launcher death. [Task rulings 2–6](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:80) · [Await loop](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/await-loop.ts:132) · [Holder startup](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/test-group.ts:170) · [Process listing](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/processes.ts:37) · [Holder channel close](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/test-holder.ts:199)
- **F3 — The run contract omits real holder results and failure paths.** The holder can report `RunHolderDied`, `RunGroupSurvived`, or supervisor interruption. It can also report a command exit after the timeout signal was sent. Specify which outcomes can be recorded, when sequencing stops, and when cleanup is safe. A surviving group must prevent the next command and cleanup. Specify the two grace periods, duration semantics for timeouts and unstarted or skipped entries, which entries get output files, and what happens when publishing or cleanup fails. Include a kill after `CheckEnded` but before cleanup, which the interrupted-check rule currently misses. The holder writes to a file descriptor and supplies no command-output size cap. Name the buffering threshold the large-output test is meant to exceed. [Task rulings 4–5](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:97) · [Holder result types](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/test-holder.ts:75) · [Holder result construction](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/test-ending.ts:42) · [Group inputs](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/test-group-types.ts:24)
- **F4 — The name validator cited by both documents does not validate names.** `member-name.ts` looks up a tagged schema’s identifier. The existing test-command name grammar is in `test-command-words.ts`. State the grammar and the argv contract, including empty argv, an empty executable, and NUL-bearing words. Resolve how a configured command named `setup` is distinguished from the setup entry. Reusing the test-command name grammar would leave argv policy to this task, where configured commands may run Git. [Task rulings 1–2](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:72) · [Design configuration](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:274) · [Schema identifier lookup](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/member-name.ts:7) · [Test-command grammar](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/test-command-words.ts:9)
- **F5 — The export instruction needs the temporary-index runner and the full lock scope.** `pinnedGitWith` does not supply `GIT_INDEX_FILE`. The existing `snapshotGitWith` does. Name it for both export commands, and carry over the design’s project lock through admission, intent, run, and settlement. Keep normal target, snapshot, and held-restore refusals in scope. A check adds no hold of its own. [Task rulings 3–4](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:89) · [Design run](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:301) · [Temporary-index runner](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/git-environment.ts:138) · [Held-restore rules](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/command-rules-restore.ts:128)
- **F6 — Waive, status, and await need explicit contracts.** “Admitted in the states of ruling 3” leaves open whether waiver requires configured checks or is refused after a completed check, a prior waiver, or during a live check. Status omits the recorded argv the design says it shows, and “latest completed check or waiver” leaves nowhere to see an interrupted or other `NotRun` result. Specify what is shown when that result follows an older `Passed`, `Failed`, or waiver. Also specify waiver stdout, exit status for a recorded `Failed` or `NotRun`, what named await prints after a normal end or an interruption, and whether bare `tl await` keeps its current candidate set. [Task rulings 5–8](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:113) · [Design status and configuration](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:254) · [Design outcome and waiver](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:321) · [Bare await candidates](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/await-candidates.ts:54)
- **F7 — The incomplete-review proposal needs an explicit scope and marker grammar.** The design says task review is unchanged, while the session and task-review paths share findings decoding and classification. Specify whether the proposal amends that scope. Define the marker as a standalone line in the final reply outside quoted or fenced material, where it goes relative to the final JSON block, its precedence against existing signal and rate-limit outcomes, and whether an incomplete review may replace the findings draft. A verdict-only change can leave draft publication active. [Task ruling 11](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:145) · [Design interactions](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:477) · [Session draft publication](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/review-findings.ts:16) · [Task-review classification](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review-record.ts:153)

## 3. Test table

| Fact | Does the counterexample distinguish it? |
|---|---|
| Configuration | **Partly.** A silent default catches one failure. Assert absence of the whole block, both configured shapes, the `false` default and explicit `true`, and the exact path for each invalid nested field. Include the settled argv and name rules. [Task row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:162) |
| Events and outcomes | **Partly.** “Passed with a skipped command” distinguishes one classifier branch. Add literal encodings, the all-zero and setup/export failure controls, and SQLite format promotion from 1–4 and rollback of the intent batch, including its launcher row. A successful codec round-trip can coexist with a writer that fails to stamp the store. [Task row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:163) · [Existing rollback precedent](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/runtime/project-log-change.test.ts:71) |
| Real run | **Partly.** No `.git` and no ignored sentinel also pass on a copied worktree or an export of stale `HEAD`. Use a kept tree whose marker differs from `HEAD`, assert the observed marker, and check the real index stays intact. Verify the environment, stdin EOF, setup order, and that a command scheduled after `stopOnFailure` never executes. [Task row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:164) |
| C8 | **Yes, with a witnessed live group.** Synchronize on launch, prove the launcher is dead while the real group is alive, then prove the group is gone. Assert the log remains unchanged on the refusal, status and named await agree with the settled interruption contract, and cleanup happens before the next export. [Task row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:165) · [Design C8](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:281) |
| Admission | **Partly.** Wrong state and drift miss a project-wide `AlreadyChecked` rule or one that treats `NotRun` as completed. Pin opposite decisions for two trees, repeat after `Failed` and after `NotRun`, change the config after a completed check, and exercise both restore routes. Compare the log position on refusals and the session line and ledger across a successful run. [Task row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:166) · [Design restore and config rules](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:477) |
| Background child, large output, binary output | **Yes for byte preservation.** Assert descendant exit separately and distinguish cleanup after a parent exits early from a command that reaches its limit. Include a signaled command and a missing executable, both named in the input domain. [Task inputs and row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:57) · [Holder cleanup paths](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/test-lifecycle.ts:130) |
| Waive, await, follow, status | **Only for waiver drift.** Split this into four tests. Cover invalid notes and empty refusal stdout, an await started before a matching end with an unrelated end arriving first, output on stderr before the command ends and one final JSON document on stdout, and literal status before, during, and after a check, including a tree change and restore. A replay of output after exit can pass the current follow row. [Task row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:168) · [Note rules](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/change-events.ts:89) |
| Carried findings | **Yes for NUL and the held-tree witness.** Run real `tl change` to produce the patch, then inspect the review or correction brief, since `tl change` itself returns operation and path metadata. For the fitter, require measured work as well as a time bound, and exercise equal-size tie-breaking and the all-pointer refusal. For `correct`, spy on publication or compare state files before and after the refusal. Extend the generated caller property with an asserted held-versus-fresh witness. [Task row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:169) · [`tl change` result](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/change.ts:96) · [Current fitter](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/brief-budget.ts:107) · [C9 held branch](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/back-up-start-callers.ts:136) |
| Checklist | **Yes**, if both brief assertions pin the source of the items, the first-message instruction, and milestone reposts with both checkbox forms. Put numbering inside `- [ ]` lines so the watcher still recognizes them. [Task row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:170) · [Watcher behavior](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:697) |
| Incomplete review | **Yes for the empty-block regression only.** Add a valid nonempty block with the marker, a quoted or fenced occurrence without a real marker, and a recorded-flow assertion that the review is unusable and cannot advance the gate. Exercise both clients and any task-review path the owner includes. [Task row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:171) · [Current review verdict](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/role-verdict.ts:15) |

Also add a facade-level regression showing that **configured checks still do not gate `review` or `close --finished` in slice F**. The task makes this boundary explicit, but no row detects an implementer wiring the new result into those admissions early. [F8: Task scope](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:64)

## 4. Existing tests and gates

- **F9 — The existing-test exceptions are incomplete.** In addition to the listed literal updates, `denials.test.ts` pins the shared `stopRule` import, section placement, and exact wording. `task-review-brief.test.ts` independently pins the blanket stop rule and final-block position. The C9 change requires an explicit exception to extend the existing generated caller test and its coverage helpers. Permit surgical updates that preserve assertions. Include the new commands in the held-restore command inventory even though the existing array can stay green while omitting them. [Task edit rules](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:190) · [Denial structure assertions](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/denials.test.ts:137) · [Task-review assertions](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/task-review-brief.test.ts:42) · [C9 coverage test](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/back-up-start-property.test.ts:112) · [Restore inventory](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/command-restore.test.ts:72)
- **F10 — The process gate constrains stderr follow as well as spawning.** The entry module may access only `process.argv`, `process.env`, and `process.exit`. A direct `process.stderr.write` would fail even there. Specify whether follow promises byte-exact stderr or a display rendering, then identify the existing permitted output capability. If that contract requires a gate entry, name the entry for the owner as the task already directs. Keep the archived bytes exact either way. [Task output rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-26-task.md:117) · [Process-member gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/runtime/process-gate-modules.ts:61) · [CLI output precedent](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/cli.ts:89)

## 5. Owner decisions

The owner should settle the holder protocol if it needs a new durable record or process-gate entry, and decide the user-visible treatments of abnormal holder results and grace periods (F2–F3). Confirm the command name and argv policy, waiver eligibility and precedence, and the interruption and exit contracts (F4, F6, F10). Confirm whether the incomplete-review repair enters this slice, whether it covers `tl task review`, and what happens to its draft and any parsed findings (F7). The denial-routing wording itself already has an owner ruling. The runner correction, test evidence, and explicit test-edit exceptions can be fixed in the task text. [Process-gate escalation](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-plan.md:48) · [Denial ruling](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:406) · [Incomplete-review proposal](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:680)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-26-task.md",
    "summary": "Assign subprocess and live verification explicitly to the coordinator, distinguish permitted sandbox checks from the full suite, and identify the owner authorization needed for live client runs."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "src/program/await-loop.ts",
    "summary": "Specify how admission, status, and await identify the active holder and command after launcher death, and make the C8 fixture reliably witness the surviving group."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "src/domain/test-holder.ts",
    "summary": "Define how all holder results affect sequencing, recorded endings and durations, and safe cleanup, including surviving groups and a crash after CheckEnded."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "src/domain/member-name.ts",
    "summary": "Replace the reference to a tagged-schema identifier lookup with an actual command-name and argv contract, and distinguish a command named setup from the setup record."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "src/runtime/git-environment.ts",
    "summary": "Specify the existing temporary-index runner for both export commands and carry over the approved project-lock scope and admission invariants."
  },
  {
    "id": "F6",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-26-task.md",
    "summary": "Define waiver eligibility, status precedence and recorded argv, and the stdout and exit behavior of check, waive, and await for recorded and interrupted runs."
  },
  {
    "id": "F7",
    "severity": "major",
    "file": "src/program/review-findings.ts",
    "summary": "Confirm the incomplete-review scope, define a marker that distinguishes final reply prose from quoted material, and specify classification and findings draft behavior."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-26-task.md",
    "summary": "Strengthen the acceptance table with durable format promotion, kept-tree identity, run and output timing, restore and status cases, and a regression that Slice F adds no review or close gate."
  },
  {
    "id": "F9",
    "severity": "minor",
    "file": "test/format/denials.test.ts",
    "summary": "Authorize targeted updates to the shared denial and task-review assertions, the existing C9 caller property and coverage helpers, and the held-restore command inventory."
  },
  {
    "id": "F10",
    "severity": "minor",
    "file": "test/runtime/process-gate-modules.ts",
    "summary": "State the live stderr follow contract and identify a permitted output capability, since direct process.stderr access would fail the process gate."
  }
]
```