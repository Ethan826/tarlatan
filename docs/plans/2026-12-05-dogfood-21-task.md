# Dogfood-21: `tl await` and the launcher record

## Task

Slice C of [the coordinator plumbing plan](2026-12-04-coordinator-plumbing-plan.md),
which implements section 2 ("`tl await`") of
[the design](2026-12-04-coordinator-plumbing-design.md), approved by the
owner on 2026-12-04, and the test gap of dogfood-20's review 5 that the
owner's standing rule overruled and carried here
([the roadmap](2026-11-24-robustness-roadmap.md), "Carried to
dogfood-21"). Read the design's section 2 and its "Adversarial review",
and the plan's "Global constraints", "Review Focus" and "Slice C",
first; they are inside this worktree.

Today a coordinator that backgrounds a launch learns its `opId` from the
`Launching` line on stderr (dogfood-19) but has no way to wait for the
step's end except polling the state directory. After this task, every
launch and every task review records the `tl` process that runs it in
the batch that records its intent, and `tl await [<opId>] [--timeout
<seconds>]` blocks, reading the log read-only, until that operation's
end record is in the log, then prints the JSON the launch printed; it
ends with a typed failure when the operation can no longer end on its
own.

This draft has not yet been reviewed with `tl task review`. The rulings
below marked "coordinator's call" are proposals for the owner to
confirm with the review's findings.

The code: batch I is built and appended in
`src/program/attempt-intent.ts:40-66` (`recordIntent`), and the
operation is announced right after it (`announce`); the task review's
`TaskReviewIntended` is appended alone in
`src/program/task-review.ts:122-125`; the process listing is
`src/runtime/processes.ts` (`readProcessesAt`, `processListingArgs`,
`processListingEnvironment`), decoded by `src/format/ps.ts`
(`decodePs`, `startTimeOf`) into `ProcessRow`
(`src/domain/process.ts`); `status` reads processes through
`context.capabilities.readProcesses` (`src/program/status.ts:103`) and
judges a client leader with `processEvidence`
(`src/features/process-evidence.ts`); the format levels are in
`src/domain/log-format.ts` (`formatFourEvents`); the step's printed
result is `AttemptRecorded` (`src/program/attempt.ts:78-88`, built at
`:160-164`); the CLI's commands are in `src/facade/cli-commands.ts`,
parsed in `src/facade/cli-arguments.ts` and its siblings, and run in
`src/facade/cli.ts`; `status`'s read-only production wiring is
`src/program/production-status.ts`.

### Input domain

Project logs at format 1 to 4 holding: step attempts and task reviews
ended, still running, crashed with no end record, ended by the owner
(`step-ended`), and launched by a release before this one (no
`LauncherRecorded`); a `LauncherRecorded` with or without a start time.
Process listings in which the launcher is listed alive, listed as a
zombie (state beginning with `Z`), listed with the same pid and another
start time (inside and outside the slack), or not listed; listings that
fail to read or to decode, once or repeatedly. `opId` arguments that
name a step attempt, a task review, another event's id, or nothing in
the log; `--timeout` values that are positive integers, zero, negative,
fractional or not numbers, given once or twice. The time zone of the
coordinator's shell, of the launcher's and of the machine changing
between the launch and `await`.

Out of scope (do not build): a detached launch; any change to what the
ledger charges, to `status`'s process evidence for client leaders (it
keeps reading `Launched`'s local-time text) or to `next`; reading cost
from a `.streaming` file; Linux pid namespaces (v0.4.0).

### Owner rulings for this task (do not reopen)

1. **The listing.** `processListingArgs` becomes `-A -o
   pid,pgid,stat,lstart,command`; `ProcessRow` gains `state`, the
   `STAT` column's text (non-empty, no spaces). `ReadProcesses` takes
   the zone it renders start times in: the local zone (today's
   environment, exactly `LC_ALL=C`), which `status` and the client
   leader's start reading keep using, or UTC (exactly `LC_ALL=C` and
   `TZ=UTC0`), which only the launcher record and `await` use. The
   decoder's header pattern and row pattern gain the column; a row whose
   state is empty fails the listing, as any undecodable row does. No new
   process module (plan, "Global constraints").
2. **Epoch seconds.** Format converts a UTC `lstart` text to whole epoch
   seconds; a text that is not a valid calendar time (a 31st of
   November, an hour of 24) does not decode. Comparing a listed launcher
   with the recorded one is in Features: alive when the listing holds a
   row with the recorded pid, its start within
   `startTimeSlackSeconds` (2) of the recorded one inclusive, and a state
   not beginning with `Z`.
3. **The event.** `LauncherRecorded { opId, pid, startedAt }` in Domain,
   `pid` a `ProcessId`, `startedAt` optional whole epoch seconds (absent
   when the UTC listing failed, did not decode or did not list the pid).
   It needs format 4: `formatFourEvents` gains it, so a launch now raises
   a log to 4 at its intent. The pid is the `tl` process's own
   (`process.pid`, read in Runtime and passed through a capability), and
   its start comes from one UTC listing taken before the intent's
   append.
4. **Where it is recorded.** For a step, in batch I right after
   `Intended`; for a task review, in the same append as
   `TaskReviewIntended`, right after it. A failed listing records the
   event without `startedAt` and never fails or delays the launch beyond
   the one listing. A launch refused before its intent records nothing.
5. **The command.** `tl await [<opId>] [--timeout <seconds>]`, a new
   `AwaitOperation { opId: Option<OpId>, timeoutSeconds:
   Option<positive int> }` in `cli-commands.ts`. `--timeout` takes a
   whole number of seconds from 1; zero, a negative, a fraction, a
   non-number, a repeated flag or a second positional argument is a
   usage error (exit 2, nothing on stdout). `await` opens the state as
   `status` does: read-only, no lock, nothing written, and a log stamped
   newer than this release refused.
6. **Selection** (design section 2). An `opId` given must be an
   `Intended` or a `TaskReviewIntended` in the log, else
   `AwaitOpNotFound { opId }`. With none: the candidates are the
   incomplete step attempts of the open session (an `Intended` with no
   `Finished` and no `StepEndedByOwner`) and the incomplete task reviews
   (a `TaskReviewIntended` with no `TaskReviewRecorded`) whose
   `LauncherRecorded` has a start time and is alive in one UTC listing
   taken for the selection. None is `AwaitNothingRunning`; several is
   `AwaitAmbiguous { opIds }` in log order; a failed listing is
   `AwaitLivenessUnavailable { reason }`. An operation already ended is
   printed at once, with no listing taken. An operation with no
   `LauncherRecorded`, or one without `startedAt`, is refused with
   `AwaitLauncherUnknown { opId }` unless `--timeout` is given; with it,
   `await` waits on the end record alone and ends at the timeout.
7. **The loop** (design section 2, steps 1 to 4), every
   `awaitPollMillis` (2,000): read the log, each read its own read
   transaction; an end record (`Finished` with its `ReportRecorded` for
   a step, `TaskReviewRecorded` for a task review) prints the result and
   exits 0; a `StepEndedByOwner` exits 1 with `AwaitEndedByOwner {
   opId }`; then the launcher check: gone means one more log read, whose
   end record or owner's end is handled as above, and otherwise exit 1
   with `AwaitLauncherGone { opId, next }`, `next` naming `status` and
   `step-ended` for a step and `task status` for a task review; a failed
   listing counts toward `awaitPsFailureLimit` (5) consecutive failures,
   reset by a successful one, after which `AwaitLivenessUnavailable {
   reason }` carries the last failure; then the timeout, `AwaitTimedOut
   { opId, timeoutSeconds, launcher }`, `launcher` one of
   `LauncherAlive`, `LivenessUnknown` (the last listing failed) or
   `LauncherUnrecorded` (rule 6's `--timeout` case). A failed log read
   ends `await` with that failure, exit 1. The loop's time and sleep come
   from Effect's `Clock`, so a test drives it with `TestClock`.
   Coordinator's call: the three constants live in Domain beside the
   await failures, named as here.
8. **The printed result.** For a step, `AttemptRecorded` rebuilt from
   the log: `opId`, `grantId` from `Intended`, `outcome` from
   `Finished`, `rawPath` and `handoffPath` from `ReportRecorded`, and
   `cost` from `StepCostRecorded`. Coordinator's call: for an end
   recorded before this release, with no `StepCostRecorded`, `cost` is
   `{ "_tag": "CostUnrecorded" }`, the value `status` shows for it
   (dogfood-20 ruling 6), so `AttemptRecorded.cost` widens to admit it;
   the launch itself never prints it. For a task review, the
   `TaskReviewRecorded` event as `task review` prints it. Printed through
   the same printer as the launch, so the bytes are equal.
9. **The carried test gap** (dogfood-20 review 5 F1). A test runs the
   production `status` command's printing path (the facade's encoder,
   not Program's report) on a log with a costed attempt and checks the
   printed JSON holds `costs` with that attempt's cost and totals.
10. **Test evidence as in dogfood-19 and -20.** The implementer writes
    each test before its code but cannot run Vitest: the session's check
    commands are `bun run docs` and `bun run check`. The owner runs the
    full suite after each step, and each reviewer judges by reading
    whether a test fails on its counterexample.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The listing decodes the `stat` column: rows with `Ss`, `R+`, `Z` and `Z+` decode with that state; a header without `STAT`, or a row with no state, fails the listing. | Ignoring the column; a lenient decode that drops the row. |
| A UTC `lstart` text decodes to its epoch seconds (`Thu Jan  1 00:00:00 1970` to 0, a 2026 date with a one-digit day padded by a space, a leap day); `Mon Nov 31 10:00:00 2026` and an hour of 24 fail. | Parsing in the local zone; accepting an impossible date by rolling over. |
| Runtime: the UTC mode runs `ps` with exactly `{ LC_ALL: "C", TZ: "UTC0" }` and the local mode with exactly `{ LC_ALL: "C" }`; with the real `/bin/ps`, the UTC listing's start of the test's own process, decoded, is within 2 seconds of `Date.now()/1000 - process.uptime()`, run once with the test's `process.env.TZ` set to `America/Los_Angeles` and once to `Asia/Kolkata` (design finding 3, the plan's "two zones" test). | Passing tarlatan's environment through; reading the local zone's text as UTC (off by hours). |
| Liveness: the recorded pid with a start 2 seconds off and state `S` is alive; 3 seconds off is not; the right start with state `Z` or `Z+` is not; another pid is not. | A zombie read as alive; equality without slack; slack applied one way only. |
| Batch I holds `Intended` then `LauncherRecorded` with the attempt's `opId`, the injected pid and start; the task review's intent append holds `TaskReviewIntended` then `LauncherRecorded`; both counted at the injected log's `append`. A failing UTC listing gives `LauncherRecorded` without `startedAt` and the launch runs on. A launch refused before its intent appends no `LauncherRecorded`. | A separate append; failing the launch on a `ps` failure; recording before the refusal checks. |
| A log at 1, 2 and 3 is raised to 4 by a batch I holding `LauncherRecorded`, inside that append; a log at 4 holding it, reopened through the production reader, decodes it equal to what was appended. | Raising outside the transaction; a decode that drops `startedAt`. |
| A1: `await` exits 0 only after the end record is in the fake log; with the launcher alive and no end record over several polls it prints nothing. | Ending on the client's stream or on the launcher's exit alone. |
| A2: the launcher gone and no end record on the second read gives `AwaitLauncherGone` with the step's `next` (`status`, `step-ended`) or the task review's (`task status`); the launcher gone and the end record appearing on the second read prints the result and exits 0; an owner's end appearing on it gives `AwaitEndedByOwner`. | Deciding gone on the first read; one `next` text for both kinds. |
| A3: a launcher listed as a zombie with the recorded pid and start is gone. | Waiting on an unreaped launcher. |
| A4: with no `opId`, a log holding a crashed task review with a start time (its launcher not listed), a task review with no `startedAt`, and one step attempt whose launcher is alive, selects the step attempt; with the alive one removed, `AwaitNothingRunning`; two alive, `AwaitAmbiguous` listing both in log order; a failed selection listing, `AwaitLivenessUnavailable`. An incomplete attempt of an earlier closed session is never a candidate. | Counting unknown liveness as a candidate; picking the first. |
| A5: an operation with no `LauncherRecorded`, or without `startedAt`, is refused with `AwaitLauncherUnknown` and no wait; with `--timeout 10`, it waits and ends with `AwaitTimedOut { launcher: LauncherUnrecorded }` once `TestClock` passes 10 seconds, not before. Five consecutive failed listings end with `AwaitLivenessUnavailable` and the fifth's reason; four failures then a success then four more do not. With the launcher alive and `--timeout 6`, `AwaitTimedOut { launcher: LauncherAlive }` after 6 seconds. | An endless wait; the failure counter not reset; a timeout measured in polls. |
| An `opId` that is a `Launched`'s or nothing's gives `AwaitOpNotFound`; an operation already ended is printed with no listing taken (the fake `ps` fails if called). A failed log read ends `await` with that failure, exit 1, nothing on stdout. | Waiting on an id not in the log; listing processes before reading the end. |
| The printed result: for one step launch through the injected client, the launch's stdout and `await`'s stdout for its `opId` are equal bytes; likewise for one task review. An end recorded with no `StepCostRecorded` prints `cost: { "_tag": "CostUnrecorded" }`. | A field rebuilt from the wrong event; a different printer. |
| CLI: `await`, `await <opId>`, `await --timeout 5`, `await <opId> --timeout 5` parse; `--timeout 0`, `-1`, `1.5`, `x`, a repeated `--timeout` and two ids exit 2 with stdout empty. | Accepting zero; the last of two flags winning. |
| The carried gap: the production `status` printing path on a log with one costed attempt prints JSON whose `costs.attempts[0].cost` and `costs.totals` equal the recorded values. | A printed schema that drops `costs`. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above, `src/domain/project-event.ts`,
   `src/domain/store-version.ts`, `src/program/status-context.ts`,
   `src/program/task-status.ts`, `src/facade/cli-print.ts`, and their
   tests, `test/runtime/project-log-levels.test.ts` and the `ps` tests
   under `test/format/` and `test/runtime/`.
3. Test-first (ruling 10). Run `bun run docs` and `bun run check`. Put
   new cases in focused test files; the 250-line limit applies to tests
   too.
4. Documentation: the Domain README (the event, the await failures and
   constants), the Format and Features READMEs (the `stat` column, the
   UTC start, liveness), the Runtime README (the two zones), the Program
   README (where the launcher is recorded, the await loop),
   `src/facade/README.md` (the `await` command, its output and exit
   codes, `AttemptRecorded.cost`'s new case), `docs/how-it-works.md`
   where it describes what a launch records and how a coordinator waits,
   and CHANGELOG lines under "Unreleased": `tl await`, and that a
   launch's intent now moves a log to format 4. The coordinator runs the
   comment-loss check (`bun run comments`) after the session.

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: tests that compare a
  whole batch I or a whole task-review intent append, the `ps` decoder's
  fixtures and header, the listing's arguments and environment, and
  `formatFourEvents`.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit. Run no `git` yourself other than `git status` and
  `git diff`, except inside a test's own temporary repository; the git
  that the configured check commands run is theirs and allowed. Do not
  start `claude` or `codex`; never read or print a credential.
- Bash runs only the configured commands. Read and edit files in the
  worktree with Read, Edit and Write; a Bash refusal of such an action
  means use those tools. A refusal of the effect itself (a path outside
  the worktree, a protected path, a denied command's purpose) is a
  stop: quote it and stop. Do not delete files; list any file to delete
  in the handoff.

### Done when

- Every fact in the table has its test, written before its code.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.
