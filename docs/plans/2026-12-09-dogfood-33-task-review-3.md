I request changes before dispatch. The main gaps are the cleanup tests around spawn and exit, two existing tests that conflict with the new behavior, and the session acceptance run’s ability to prove rollout collection.

## 1. Implementer sandbox

The worktree contains the implementation inputs, including the design, probe results, and inherited rules. The implementer can write the change and run `bun run docs` and `bun run check` once the coordinator verifies the tools, dependencies, Git metadata access, and writable paths listed in ruling 7. The coordinator owns the full suite, base comparison, mutations, README humanizer, and two live acceptance runs. The owner supplies the authorization for each live run. The original probe scripts are outside the worktree. The in-tree record is sufficient for implementation. [Dispatch and base](docs/plans/2026-12-09-dogfood-33-task.md#L195) · [Inherited division of work](docs/plans/2026-12-09-dogfood-32-task.md#L121) · [Probe record](research/live/reviewer-tmpdir-probe-2026-12-09.md#L3) · [Authorization](AGENTS.md#L29)

I observed a clean worktree at `fd37d62c92acc30b0113fc01c148fdd4ddf261da`. Git returned its results despite the cache diagnostic `couldn't create cache file '/tmp/xcrun_db-…' (errno=Operation not permitted)`. I changed no files and ran no builds, tests, or live clients.

## 2. Fidelity to the cited documents and code

- **F1 — The live session run needs an explicit collection check.** P2 supports the inline profile and the reported containment observations. Replaying captured session argv through `codex exec` can show that Codex wrote the last message and rollout. The replay bypasses Tarlatan’s handoff publication and rollout collector. Within the two authorized runs, specify how the coordinator will exercise the session collector and require the expected nonempty last message and matching rollout record. Task review can publish an empty last message, and session review can record a missing rollout, so command completion alone is insufficient. Give the task-review run a controlled containment check whose expected denial can coexist with the brief’s stop rule. [Live acceptance](docs/plans/2026-12-09-dogfood-33-task.md#L174) · [Probe results](research/live/reviewer-tmpdir-probe-2026-12-09.md#L27) · [Session collection](src/program/review-rollout.ts#L54) · [Task message publication](src/program/task-review-record.ts#L136)
- **F2 — Qualify “every exit” and define interruption at the CLI boundary.** The detailed ruling leaves scratch in place when a detached client may still be running. The summary still promises removal on every exit. The CLI awaits `Effect.runPromise` with no signal-to-interruption bridge. A Program fiber test can prove finalization and the warning for an Effect interruption, while a terminal Ctrl-C has no such guarantee under this entry point. Specify which behavior ships. [Task summary](docs/plans/2026-12-09-dogfood-33-task.md#L26) · [Cleanup ruling](docs/plans/2026-12-09-dogfood-33-task.md#L107) · [CLI entry](src/facade/main.ts#L1) · [Process gate](test/runtime/process-entry-gate.test.ts#L40)

## 3. Test facts and counterexamples

| Fact | Assessment |
|---|---|
| Argv and path refusals | Independent full argv comparisons kill the flag and write-grant mutations. **F3.** The refusal row can pass with either validation phase missing. Require a stand-in refusal with zero allocation calls, and a separate case where the stand-in passes but the allocated directory fails the identity check. In the latter case, assert allocation occurred, cleanup ran, and no client started. This distinguishes both a late-only check and a stand-in-only check. [Two checks](docs/plans/2026-12-09-dogfood-33-task.md#L83) · [Refusal row](docs/plans/2026-12-09-dogfood-33-task.md#L238) |
| Environment | Exact paths, inherited values, and a mode check during launch distinguish the listed weaker variants. The live runs must separately observe the variables in a Codex tool, since a fake client observes only the launch environment. [Environment and acceptance](docs/plans/2026-12-09-dogfood-33-task.md#L177) · [Environment row](docs/plans/2026-12-09-dogfood-33-task.md#L239) |
| Lifecycle | **F4.** A held client interrupted after `startClient` returns misses interruption during the post-spawn process listing and failure of the `Launched` or `TaskReviewLaunched` append. Also, the Runtime can observe the child close and return `RawOutputFailed` through `running.exit`. A cleanup implementation that marks exit only when that Effect succeeds leaks scratch in this case. Add these cases and assert prompt return, one warning when the child may still run, and cleanup after observed close even when raw output failed. [Spawn and listing](src/runtime/spawn.ts#L51) · [Close callback](src/runtime/spawn.ts#L134) · [Raw output failure](src/runtime/raw-output.ts#L55) · [Session append](src/program/attempt-run.ts#L124) · [Task append](src/program/task-review-launch.ts#L46) |
| Partial creation | **F5.** The row requires no directory even when removal of the partially made directory is injected to fail. Require absence after successful rollback. For failed rollback, assert zero starts, an attempted removal, and the actual allocated path and both causes in the diagnostic. The existing outer error wrapper uses the prefix path, which cannot identify the leftover directory by itself. [Lifecycle row](docs/plans/2026-12-09-dogfood-33-task.md#L240) · [Allocation and error wrapper](src/runtime/test-launch-files.ts#L122) |
| Decoder | **F6.** The malformed and reserved cases at later indexes kill first-element-only validation. A duplicate can only occur after its first occurrence. Specify that its diagnostic names the repeated index, such as index 2 in `["A", "B", "A"]`, and name duplicate acceptance as a counterexample. [Decoder row](docs/plans/2026-12-09-dogfood-33-task.md#L241) |
| Briefs | Full goldens plus a launch assertion distinguish placement, wording, and routing. Keep the explicit stop-and-marker behavior for a refused scratch write in both Codex expectations. [Brief ruling](docs/plans/2026-12-09-dogfood-33-task.md#L152) · [Brief row](docs/plans/2026-12-09-dogfood-33-task.md#L242) |
| Claude unchanged | The hostile scratch-root fixture and zero preparation calls distinguish a shared preparation step whose result gets discarded. The independent argv, environment, and brief expectations cover the observable behavior. [Claude guard](docs/plans/2026-12-09-dogfood-33-task.md#L243) · [Claude launch](src/program/review-clients.ts#L126) |
| Regression guard | Observing writes during launch catches same-byte rewrites. Apply that observation to both Codex commands, since they have separate launch paths and either could write the shared file independently. The target-binding byte check distinguishes a config-only change from binding drift. [Guard row](docs/plans/2026-12-09-dogfood-33-task.md#L244) · [Session launch](src/program/review-clients.ts#L109) · [Task launch](src/program/task-review-launch.ts#L67) |

## 4. Existing tests and gates

- **F7 — Allow the surgical update to the existing Claude editing interruption test.** It explicitly expects `harness.warned` to be empty and says the interruption warns nothing. Its injected `running.exit` interrupts without supplying exit evidence. Ruling 2 requires one warning naming the retained directory in that case. Preserve the interruption and directory assertions and replace the warning expectation. The same file calls `admittedTestLaunch` without a scope, so if acquisition becomes scoped, allow the fixture to give both calls a scope while retaining the existing assertions. [Existing interruption assertion](test/program/test-launch-kept-files.test.ts#L24) · [Direct acquisition calls](test/program/test-launch-kept-files.test.ts#L58) · [Allowed edits](docs/plans/2026-12-09-dogfood-33-task.md#L203)
- **F8 — Preserve the existing no-`HOME` production tests.** Adding a default `HOME` to the shared CLI harness changes the inputs to the existing unresolved-ledger status and exit tests. They rely on that harness omitting `HOME`. Keep the default local to launch fixtures that need scratch, or explicitly preserve the unset cases as surgical fixture updates. In particular, the existing exit test expects both commands to return `ConfigUndecodable` after removing `ledgerDir`. [Shared environment](test/program/production-harness-run.ts#L64) · [Status assertions](test/program/production-status-home.test.ts#L68) · [Exit assertions](test/program/production-exit-home.test.ts#L76)

## 5. Owner decisions

The owner needs to settle whether the cleanup warning is required for terminal signals or only for a command interrupted through Effect. Terminal-signal handling would extend the current CLI contract and require an approved change to its process boundary. The live runs also need the per-run authorization required by `AGENTS.md`. The coordinator can resolve the other findings within the recorded rulings. [CLI contract](src/facade/main.ts#L1) · [Allowed process members](test/runtime/process-entry-gate.test.ts#L78) · [Live-run authorization](AGENTS.md#L29)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md:183",
    "summary": "Define the live acceptance evidence for both review paths. Direct session argv replay bypasses Tarlatan's handoff and rollout collection, and command completion can coexist with missing artifacts."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "src/facade/main.ts:16",
    "summary": "Qualify the all-exits claim and settle whether interruption means Effect cancellation or terminal signals. The CLI has no signal-to-interruption bridge, and the process gate restricts signal handling."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md:238",
    "summary": "Test the two containment checks separately. Prove the stand-in refusal makes zero allocation calls and that an identity refusal on the allocated directory cleans it up before any client starts."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "src/runtime/spawn.ts:51",
    "summary": "Cover interruption during post-spawn listing, a failed launch append while the child may run, and RawOutputFailed delivered after observed close. These distinguish spawn and exit evidence from successful completion of the corresponding Effects."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md:240",
    "summary": "Separate successful partial-allocation rollback from failed rollback. The failed-removal case must identify the actual allocated path and both causes, without requiring the failed removal to leave no directory."
  },
  {
    "id": "F6",
    "severity": "minor",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md:241",
    "summary": "Give duplicate validation its own fixture and counterexample. A duplicate first occurs at a later index, and the diagnostic should identify that repeated position."
  },
  {
    "id": "F7",
    "severity": "major",
    "file": "test/program/test-launch-kept-files.test.ts:55",
    "summary": "Authorize the existing interruption assertion to expect the new retained-directory warning. Allow scope wiring for the direct acquisition fixture if the implementation requires it."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "test/program/production-harness-run.ts:69",
    "summary": "Keep fixture-local HOME scoped to commands that need scratch or explicitly preserve the unset inputs in the existing production status and exit tests."
  }
]
```