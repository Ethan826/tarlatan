## 1. Implementer sandbox

The implementation inputs are in the worktree. The probe record provides the observed results. The original scripts are outside the worktree and remain coordinator evidence. The coordinator must provision and verify the pinned tools, dependencies, usable temporary directories, readable Git metadata, and writable source, test, documentation, and `site/` paths. The implementer writes the tests and runs `bun run docs` and `bun run check`. The coordinator runs the full suite, base comparisons, mutations, and README humanizer. This reviewer’s read-only sandbox was sufficient for source inspection. Git returned the revision and clean status, with warnings that Xcode could not create an `/tmp/xcrun_db-*` cache file. I ran no test or build commands. [Dispatch prerequisites](docs/plans/2026-12-09-dogfood-33-task.md:154) · [Inherited division of work](docs/plans/2026-12-09-dogfood-32-task.md:121) · [Probe record](research/live/reviewer-tmpdir-probe-2026-12-09.md:3)

## 2. Fidelity to the cited documents and code

- **F1 — Interruption conflicts with the current process contract.** Ruling 2 requires cleanup on interruption after the client exits. The launcher deliberately leaves the detached client running when its consumer is interrupted. Both commands also append their launch event after spawning, so that append can fail while the process is alive. A scratch finalizer alone can remove a live client’s directory, and waiting for exit in the finalizer can delay interruption indefinitely. The shared success hook also serves Claude editing with configured tests. State the process-lifetime policy and which clients it covers before dispatch. [Cleanup ruling](docs/plans/2026-12-09-dogfood-33-task.md:96) · [Detached launcher](src/runtime/spawn.ts:1) · [Session launch append](src/program/attempt-run.ts:125) · [Task launch append](src/program/task-review-launch.ts:46) · [Claude editing cleanup hook](src/program/test-launch-admitted.ts:144)
- **F2 — The path rule promises more than the cited editor check.** The editor’s overlap helper compares case-folded text. Resolving `/var` aliases covers symlinks, while the cited containment module explicitly describes macOS firmlinks that survive realpath and require device/inode checks. Specify which identity checks apply to the uncreated stand-in’s existing ancestors and which checks apply to the actual directory before launch. Also define “nothing made.” `preparedScratchRoot` can create its parent, the root, and `removed/` before the proposed profile check. If refusal must leave those paths untouched, the task needs to put the relevant validation before preparation. [Profile ruling](docs/plans/2026-12-09-dogfood-33-task.md:68) · [Editor comparison](src/format/codex-editing-config.ts:159) · [Firmlink handling](src/domain/path-containment.ts:12) · [Scratch preparation](src/program/test-scratch.ts:59)
- **F3 — Task review has no pacing admission or waiver.** Identify the existing intent-and-launcher append as the task-review boundary if that is the intended point after which scratch creation can fail. Then specify the expected task log on failure. Qualify the `homeUnset` requirement to launches that reach scratch preparation. In production, omitting both `HOME` and `ledgerDir` already produces `ConfigUndecodable` during setup, including for ledgerless task review. A production fixture should set `ledgerDir` explicitly to exercise `homeUnset`. [Task-review admission contract](src/program/production.ts:148) · [Intent and launcher append](src/program/task-review.ts:125) · [`HOME` and ledger resolution](src/format/config-paths.ts:51)
- **F4 — Ruling 6 calls the probes E1/E2 while deferring part of the final-argv check.** P2 establishes the inline mechanism and the listed containment observations. The editing design defines E1/E2 on the final argv and calls for a review exec before shipping. The task schedules production output and rollout verification after landing, cites a nonexistent line in the prior-art note, and names only one live review even though session and task review use different last-message paths. Correct the citation and state which production paths the authorized live acceptance covers and when it occurs. [Ruling 6](docs/plans/2026-12-09-dogfood-33-task.md:141) · [P2 results](research/live/reviewer-tmpdir-probe-2026-12-09.md:18) · [Before-shipping check](docs/plans/2026-12-07-codex-editing-design.md:474) · [Prior-art row](docs/plans/2026-11-23-prior-art-lessons.md:13) · [Session output path](src/program/attempt-files.ts:45) · [Task staging output](src/program/task-review-launch.ts:69)

## 3. Test facts and counterexamples

| Fact | Assessment |
|---|---|
| Argv and refusal | Independent full argv expectations kill the listed flag and write-grant mutations. Refusal tests should assert `ProfilePathUnsafe` and the offending path, as a preparation error can also produce zero starts. Separate a realpath-resolved alias from a fixture that requires filesystem identity. [Tests table](docs/plans/2026-12-09-dogfood-33-task.md:186) · [Identity comparison](src/domain/path-containment.ts:139) |
| Environment | The built-in variable assertions distinguish wrong paths and inherited values. Two configured variables merely having distinct values permits two arbitrary paths. Assert both exact `<tmp>/cache/<NAME>` values, overriding inherited values, for both production entry points. The fake observes the client’s environment. Propagation into a Codex tool remains a live acceptance fact. [Environment ruling](docs/plans/2026-12-09-dogfood-33-task.md:112) · [Probe limits](docs/plans/2026-12-09-dogfood-33-task.md:144) |
| Lifecycle | **F5.** The success-only mutant is covered, but a finalizer that deletes scratch while the client is still running can pass the stated directory-absence check. Hold a client live during interruption and check exit-before-removal. Add failures before `mkdtemp` succeeds, in `lstat` after it succeeds, and during removal of a partly created directory. Assert the error path and cause, zero starts, and the session admission and waiver state. Also exercise editor preparation failure after scratch acquisition, where launch-file or profile publication can fail before the current hook is returned. [Lifecycle row](docs/plans/2026-12-09-dogfood-33-task.md:188) · [Acquisition steps](src/runtime/test-launch-files.ts:122) · [Editor preparation](src/program/codex-editing-launch.ts:132) |
| Decoder | An invalid element after a valid one is needed to distinguish first-element-only name validation. A later duplicate alone can pass an implementation that checks duplicates across the array while validating only the first name. Require the exact `reviewerCacheVariables[i]` diagnostic and place a malformed or reserved name at a later index. [Decoder row](docs/plans/2026-12-09-dogfood-33-task.md:189) |
| Briefs | Full independent goldens kill the wording mutations. Assert that each launch actually selects the expected variant. The current session renderer uses one shared denial paragraph, and the task renderer has a read-scope paragraph. Name where the new sandbox sentence goes so the test has a fixed placement to enforce. [Session renderer](src/format/brief.ts:158) · [Task renderer](src/format/task-review-brief.ts:138) |
| Claude unchanged | The hostile scratch-root fixture distinguishes accidental Codex preparation. Use an independent base brief, argv, and environment, and assert zero scratch-preparation calls or writes. A final-output comparison alone misses preparation whose result is discarded. [Claude guard](docs/plans/2026-12-09-dogfood-33-task.md:191) · [Client selection](src/program/review-clients.ts:94) |
| Regression guard | Byte equality distinguishes binding drift and persistent config changes. Seed a nonempty `config.toml` and observe writes during the launch, since rewriting the same bytes or restoring them before return also passes a final comparison. Keep historical argv fixtures as the baseline for the intended delta. [Guard row](docs/plans/2026-12-09-dogfood-33-task.md:192) · [Historical argv comparison](test/program/codex-model-review.test.ts:58) |

## 4. Existing tests and gates

**F6 — Ruling 8 misses existing callers, golden assertions, and the production harness.** `bun run check` type-checks the test sources. The direct argv calls in `codex-model-argv.test.ts` and `codex-home-config-toml.test.ts` need the rendered-profile input if it becomes required. `codex-model-review.test.ts` compares captured argv to v0.3.1 and checks which indexes differ. Its baseline must account for the profile delta while preserving the model-only assertion. `production-review.test.ts` derives its expected argv from the production builder, so it cannot serve as the independent oracle. The shared production CLI harness supplies no `HOME`, so existing successful Codex review fixtures will refuse before launch until it supplies a fixture-local home. Enumerate those changes and the exact task read-scope golden in the handoff allowance. [Check gate](package.json:8) · [Model argv unit test](test/domain/codex-model-argv.test.ts:32) · [Config isolation test](test/program/codex-home-config-toml.test.ts:60) · [Captured model argv](test/program/codex-model-review.test.ts:73) · [Production argv expectation](test/program/production-review.test.ts:84) · [Production harness environment](test/program/production-harness-run.ts:69) · [Task read-scope golden](test/format/task-review-brief.test.ts:44)

## 5. Owner decisions

The owner needs to decide what happens to a live detached Codex client when Tarlatan is interrupted or fails after spawn. Waiting, terminating the client, and deferring cleanup have different effects on command return and recovery. The owner also needs to authorize any additional live run and explicitly settle the acceptance timing if production validation moves after landing. The coordinator can fix the remaining task wording, fixture allowances, and test assertions within the existing rulings. [Detached-client contract](src/runtime/spawn.ts:9) · [Live-run and landing authorization](AGENTS.md:29)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "src/runtime/spawn.ts:9",
    "summary": "The cleanup ruling conflicts with the detached-client contract. Settle what happens to a live client on interruption or failure after spawn, and specify the scope of the shared cleanup change because Claude editing also uses the hook."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md:68",
    "summary": "Specify alias-safe containment for the uncreated stand-in and actual launch directory. The editor helper folds case, realpath leaves firmlinks, and root preparation can create directories before the claimed no-creation refusal."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md:89",
    "summary": "Task review has no pacing admission or waiver. Define its scratch-creation boundary and failure log, and qualify homeUnset to launches that reach scratch preparation after ledger-path resolution."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md:141",
    "summary": "Reconcile the P2 mechanism probes with the cited final-argv check before shipping. Identify the production session and task output paths covered by live acceptance, obtain owner authorization, and fix the prior-art citation."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md:186",
    "summary": "Strengthen the tests to observe exit-before-removal with a live interrupted child, acquisition failures and admission state, exact configured cache paths for both production commands, later-index name validation, and config writes during launch."
  },
  {
    "id": "F6",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md:162",
    "summary": "Expand the surgical test allowances for the remaining argv callers, captured model assertions, independent production expectation, task read-scope golden, and fixture-local HOME in the production CLI harness."
  }
]
```