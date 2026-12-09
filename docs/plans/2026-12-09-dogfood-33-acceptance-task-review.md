I request changes to the task brief before it is reused for implementation. The inline profile is supported by the probe record. The main gaps are the mismatch between the task and the live worktree, and lifecycle tests that need to distinguish a still-running client from one whose close was already reported.

## 1. Can the implementer carry it out?

Yes, once the coordinator verifies the listed prerequisites. The worktree contains the implementation inputs and the evidence needed from the probes. The original probe scripts are outside the worktree. The implementer writes the tests and runs `bun run docs` and `bun run check`. The coordinator provides the dependencies, tool versions, writable paths and usable temporary directory, then owns the full suite, base run, mutations, README review and live acceptance. The owner supplies live-run authorization and any applicable session waiver. I inspected the live source and base fixtures without running the suite or a live client. [Dispatch prerequisites](docs/plans/2026-12-09-dogfood-33-task.md#L221) · [Inherited division of work](docs/plans/2026-12-09-dogfood-32-task.md#L121) · [Probe record](research/live/reviewer-tmpdir-probe-2026-12-09.md#L3) · [Owner authorization](AGENTS.md#L29)

**F1. Replace the acceptance include.** Its third command takes a write destination directly from `$D33_PROBE_CACHE`, while the include merely asserts that the value is under `$TMPDIR`. It also asks for an exact dump of five environment values when ruling 6 calls for one configured cache path. I left the include commands unexecuted. For the authorized acceptance run, create and read the test file under `$TMPDIR`, compare the selected cache variable with its exact expected path, and report the comparison and readback. [Include file](</Users/ethan/Desktop/tarlatan-state/task-review.mxgpft1i-qc64yt.include-1:3>) · [Acceptance ruling](docs/plans/2026-12-09-dogfood-33-task.md#L199)

## 2. Does the task match its sources?

P2 supports the inline profile under `--ignore-user-config` and `--strict-config`, the writable scratch directory, the denied Codex home, and the unchanged tool inventory. Ruling 6 correctly limits what the original probes establish about production artifact collection. The later process probe separately observed a network denial and limitations that persist with writable scratch. Cite that evidence separately if the expanded brief is part of this slice. [P2 results](research/live/reviewer-tmpdir-probe-2026-12-09.md#L18) · [Probe limits in the task](docs/plans/2026-12-09-dogfood-33-task.md#L190) · [Later process probe](research/live/reviewer-process-probe-2026-12-09.md#L12)

**F2. Reconcile the task with the live worktree before dispatch.** The task excludes preserving incomplete findings and promises unchanged `status` output. The live changelog and status code preserve those findings and expose `findingsFile`. The live reviewer also gets a private `HOME`, `xcrun_db`, and additional denial text attributed to later owner rulings, none of which appears in this task’s environment and brief requirements. Point the implementer to the governing rulings and a matching baseline. If those changes are in scope, update the test facts, allowed diffs and compatibility statement to match. [Task scope](docs/plans/2026-12-09-dogfood-33-task.md#L55) · [Task environment and brief](docs/plans/2026-12-09-dogfood-33-task.md#L153) · [Unchanged-status promise](docs/plans/2026-12-09-dogfood-33-task.md#L190) · [Live changelog](CHANGELOG.md#L25) · [Live status field](src/program/status-incomplete-review.ts#L189) · [Live denial text](src/format/reviewer-denials.ts#L63)

## 3. Do the counterexamples distinguish each fact?

| Fact | Assessment |
|---|---|
| Argv and containment | Independent full argv comparisons distinguish the old flag, wrong grants and misplaced arguments. Separate stand-in and allocated-directory fixtures distinguish either check being omitted. The full recorded identity and prefix-sharing sibling cases distinguish worktree-only validation and a plain string-prefix check. [Task](docs/plans/2026-12-09-dogfood-33-task.md#L274) |
| Environment and allocation | Exact paths and conflicting inherited values distinguish overlay precedence and shared cache paths. The distinct-launch, mode and prefix assertions cover the allocation contract. Live tool execution needs the additional acceptance assertion in F5. [Task](docs/plans/2026-12-09-dogfood-33-task.md#L275) |
| Lifecycle | The cases distinguish success-only cleanup, early removal, partial allocation leaks and premature task-review intent. The row still needs the paired cases in F3 and F4. [Task](docs/plans/2026-12-09-dogfood-33-task.md#L276) |
| Configuration | The accepted length boundaries, non-array case, invalid elements after a valid one, and exact repeated index distinguish weak validation and incorrect diagnostics. [Task](docs/plans/2026-12-09-dogfood-33-task.md#L277) |
| Briefs | Full goldens plus launch selection distinguish changed placement, stale wording and selection of the wrong variant. The governing text needs to be settled under F2 before freezing the goldens. [Task](docs/plans/2026-12-09-dogfood-33-task.md#L278) |
| Claude | Independent expectations and zero scratch-preparation calls catch a Codex-only change leaking into Claude review, even if it leaves the resulting argv intact. [Task](docs/plans/2026-12-09-dogfood-33-task.md#L279) |
| Guards | The base diff, binding-byte comparison and observation of config writes during launch each catch the stated weaker implementation. A final-byte comparison alone would miss a transient rewrite. [Task](docs/plans/2026-12-09-dogfood-33-task.md#L280) |

- **F3. Separate append failure from interruption.** The lifecycle row puts a failed `Launched` or `TaskReviewLaunched` append under “Effect interruption at each point.” Drive a typed append failure with the child still live and no fiber cancellation. Assert that the original error returns promptly, the directory remains and one warning names it. Separately interrupt a fiber held in the start-time listing or wait. Cleanup that handles interruption correctly but removes scratch on an ordinary append failure would otherwise pass. [Cleanup ruling](docs/plans/2026-12-09-dogfood-33-task.md#L115) · [Lifecycle row](docs/plans/2026-12-09-dogfood-33-task.md#L276) · [Task-review append](src/program/task-review-launch.ts#L111)
- **F4. Require an early-close case that never awaits `running.exit`.** Report close while the start-time listing is held or just before the launched append fails. Assert that cleanup removes scratch without a retained-directory warning. The `RawOutputFailed` case alone can pass if close is tracked only through `running.exit`. The live worktree already contains session-path examples of this stronger check. Require equivalent evidence for the task-review path. [Runtime close reporting](src/runtime/spawn.ts#L208) · [Live early-close tests](test/program/review-tmpdir-outcomes.test.ts#L130) · [Lifecycle row](docs/plans/2026-12-09-dogfood-33-task.md#L276)
- **F5. Make the live acceptance evidence unambiguous.** Within the two authorized runs, require the task-review tool’s observed readback and verify that the configured variable equals `<tmp>/cache/<NAME>`. A non-empty report can echo the brief or print an inherited value. For both runs, verify the rollout belongs to the same operation and its published bytes match the recorded digest. An incomplete review can still leave a message and a rollout, so explicitly require the absence of the incomplete marker for these acceptance runs. [Acceptance criteria](docs/plans/2026-12-09-dogfood-33-task.md#L199) · [Task-review publication and classification](src/program/task-review-record.ts#L136) · [Rollout digest](src/program/review-rollout.ts#L81)

## 4. Which existing tests or gates are missing?

**F6. Name the additional surgical test edits in ruling 8.** At `fe5c0d1`, `test/program/production-review.test.ts:107` asserts an exact captured environment. Its current allowance mentions the argv oracle only. The two direct builder calls in `test/domain/profiles.test.ts:23` and `:118`, and the one in `test/program/review-environment-launch.test.ts:89`, also need the rendered-profile argument. Preserve the dash-prefixed brief and filtering assertions. The task-review denial golden at `test/format/task-review-brief.test.ts:69` asserts the superseded exception separately from the read-scope golden named in ruling 8. List these explicitly so the coordinator can audit the diff. The line references here are at the stated base. [Allowed edits](docs/plans/2026-12-09-dogfood-33-task.md#L229) · [Live production environment assertion](test/program/production-review.test.ts#L131) · [Live direct builder test](test/domain/profiles.test.ts#L133)

The existing module and declaration limits, process-entry gate, TypeDoc and TSDoc checks still apply. I found no reason in the stated task to change those gates. [Module limits](eslint.limits.rules.js#L55) · [Process-entry gate](test/runtime/process-entry-gate.test.ts#L73) · [Check commands](package.json#L7)

## 5. What needs the owner’s decision?

If the later rulings already govern this dispatch, the coordinator can cite them and reconcile the scope. If their authority or release scope is unsettled, the owner must decide whether this slice includes the private reviewer home, Xcode cache routing, and incomplete-findings and `status` changes. Keep the recorded cleanup, terminal-signal and two-run acceptance rulings. The remaining findings are task-text, test and evidence fixes. [Recorded owner rulings](docs/plans/2026-11-19-assisted-cycle-plan.md#L4181) · [Live follow-up changes](CHANGELOG.md#L25)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "task-review.mxgpft1i-qc64yt.include-1",
    "summary": "Replace the include commands with a scratch-local readback and an exact comparison for one configured cache variable. The current include uses an unverified environment value as a write destination and requests unrelated environment values."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md",
    "summary": "Reconcile the task and its baseline with later changes visible in the worktree. The live implementation adds a private HOME, xcrun_db, expanded denial text, incomplete-findings preservation and a status field. Cite the governing rulings and align the scope, tests and compatibility statement."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md",
    "summary": "Test a typed launch-record append failure while the client is live separately from fiber interruption. Both must return promptly and leave the directory with one warning."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md",
    "summary": "Require a lifecycle case where Runtime reports close but Program never awaits running.exit, including task review. Cleanup driven only by running.exit can pass the existing RawOutputFailed requirement."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md",
    "summary": "Within the two authorized acceptance runs, verify actual scratch readback, the exact configured cache path, the same-operation rollout and digest, and absence of the incomplete marker. Non-empty messages alone can coexist with unsuccessful acceptance."
  },
  {
    "id": "F6",
    "severity": "minor",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md",
    "summary": "List the exact production environment assertion, remaining direct argv callers and separate task-review denial golden in ruling 8 so their surgical updates can be audited against the base."
  }
]
```