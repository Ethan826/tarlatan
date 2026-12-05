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
the append that records its intent, and `tl await [<opId>] [--timeout
<seconds>]` blocks, reading the log read-only, until that operation's
end record is in the log, then prints the operation's result as the
launch prints it; it ends with a typed failure when the operation can no
longer end on its own. For an operation ended by this release whose
launch exited 0, `await`'s stdout equals the launch's; a launch that
fails after its end is committed (the ledger settle, design section 2)
exits 1 while `await` prints the result, and an end recorded before this
release prints its cost as `CostUnrecorded` (ruling 8).

This task was reviewed with `tl task review` (run
`task-review.mxavjrp2-5o7rl8` on 1009b88, ten findings, six major). The
rulings and tests below answer each finding; the coordinator's calls
among them are marked and go to the owner with this revision. The
design's two sentences that disagreed with its own slack and timeout
rules were amended (finding F5).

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
parsed in `src/facade/cli-arguments.ts` and its siblings, dispatched in
`src/facade/cli.ts` (`executed`, `:111`) and printed by
`src/facade/cli-print.ts`; `status`'s production reads are
`src/program/status-reads.ts:88-100` (`statusReads`), over
`openLogReader` (`src/runtime/state-read.ts`), whose `versionedFrom`
reads in a fresh transaction on every call; the strict decimal count
parser is `RoundCountWord` (`src/facade/cli-owner-arguments.ts:56-64`).

### Input domain

Project logs at format 1 to 4 holding: step attempts and task reviews
ended, still running, crashed with no end record, ended by the owner
(`step-ended`), and launched by a release before this one (no
`LauncherRecorded`); a `LauncherRecorded` with or without a start time;
incomplete attempts of earlier closed sessions. A state directory with
no project log. Process listings in which the launcher is listed alive,
listed as a zombie (state beginning with `Z`), listed with the same pid
and another start time (inside and outside the slack, earlier and
later), or not listed; listings that fail to read or to decode, once or
repeatedly. `opId` arguments that name a step attempt, a task review, an
id that appears only on another event, or nothing in the log;
`--timeout` values of every shape, given once or twice. The time zone
of the coordinator's shell, of the launcher's and of the machine
changing between the launch and `await`.

Out of scope (do not build): a detached launch; any change to what the
ledger charges, to `status`'s process evidence for client leaders (it
keeps reading `Launched`'s local-time text) or to `next`; reading cost
from a `.streaming` file; Linux pid namespaces (v0.4.0); bounding a
single `ps` or log read by the timeout (ruling 7).

### Owner rulings for this task (do not reopen)

1. **The listing.** `processListingArgs` becomes `-A -o
   pid,pgid,stat,lstart,command`; `ProcessRow` gains `state`, the
   `STAT` column's text (non-empty, no spaces). `ReadProcesses` takes
   the zone it renders start times in: the local zone (today's
   environment, exactly `LC_ALL=C`), which `status` and the client
   leader's start reading keep using, or UTC (exactly `LC_ALL=C` and
   `TZ=UTC0`), which only the launcher record and `await` use. The
   decoder's header pattern and row pattern gain the column; a row whose
   state is empty fails the whole listing, as any undecodable row does.
   No new process module (plan, "Global constraints").
2. **Epoch seconds.** Format converts a UTC `lstart` text to whole epoch
   seconds by its fields alone, never through the process's time zone;
   a text that is not a valid calendar time (a 31st of November, an hour
   of 24) does not decode. Comparing a listed launcher with the recorded
   one is in Features: alive when the listing holds a row with the
   recorded pid, its start within `startTimeSlackSeconds` (2) of the
   recorded one inclusive in either direction, and a state not
   beginning with `Z`.
3. **The event.** `LauncherRecorded { opId, pid, startedAt }` in Domain,
   `pid` a `ProcessId`, `startedAt` optional whole epoch seconds (absent
   when the UTC listing failed, did not decode, did not list the pid, or
   listed a start that does not decode). It needs format 4:
   `formatFourEvents` gains it, so a launch now raises a log to 4 at its
   intent. The pid is the `tl` process's own (`process.pid`, read in
   Runtime and passed through a capability), and its start comes from
   exactly one UTC listing taken before the intent's append.
4. **Where it is recorded.** For a step, in batch I right after
   `Intended`; for a task review, in the same append as
   `TaskReviewIntended`, right after it (so the task review's appends
   are intent, launcher, then launch). A failed listing records the
   event without `startedAt` and never fails the launch. A launch
   refused before its intent takes no launcher listing and records
   nothing.
5. **The command.** `tl await [<opId>] [--timeout <seconds>]`, a new
   `AwaitOperation { opId: Option<OpId>, timeoutSeconds:
   Option<seconds> }` in `cli-commands.ts`. `--timeout` takes a word
   read as `RoundCountWord` reads a count (decimal digits, no sign, no
   leading zero, no fraction) from 1 to 604,800 (seven days), the
   coordinator's call. A value outside that, a missing value, a repeated
   flag, an unknown flag or a second positional argument is a usage
   error (exit 2, nothing on stdout). `--follow` is not accepted.
   `executed` in `cli.ts` is at its declaration budget; dispatching
   `await` through a new helper, or splitting `executed`, is in scope.
6. **The reader** (finding F1). `await` settles its configuration and
   opens the log as `statusReads` does: `openLogReader` with the busy
   timeout, read-only, no lock, nothing created or written, a log
   stamped newer than this release refused with its failure. Unlike
   `status`, it never builds a context over one snapshot: every log read
   in rules 7 and 8 is its own `versionedFrom(0)` call on that reader,
   so each sees every transaction committed before it starts. A state
   directory with no project log fails with `AwaitStateMissing {
   stateDir }`, exit 1, creating nothing (the coordinator's call,
   finding F4: a wrong configuration is not "nothing running").
7. **Selection and the loop** (design section 2; findings F3, F4).
   - Explicit `opId`: it must be the `opId` of an `Intended` or a
     `TaskReviewIntended` in the log, else `AwaitOpNotFound { opId }`.
     Then, in this order and with no listing taken: an end record
     (`Finished` with the `ReportRecorded` of the same `opId` for a
     step, `TaskReviewRecorded` for a task review) prints the result,
     exit 0; a `StepEndedByOwner` gives `AwaitEndedByOwner { opId }`,
     exit 1; no `LauncherRecorded` or one without `startedAt` gives
     `AwaitLauncherUnknown { opId }`, exit 1, unless `--timeout` is
     given, in which case the loop runs without launcher checks and
     takes no listing at all.
   - No `opId`: the candidates are the incomplete step attempts of the
     open session (an `Intended` of that session with no `Finished` and
     no `StepEndedByOwner`; an attempt of an earlier closed session
     never counts, even under a reused tranche id) and the incomplete
     task reviews (no `TaskReviewRecorded`), each with a
     `LauncherRecorded` holding `startedAt`. With no such candidate,
     `AwaitNothingRunning` with no listing taken. Otherwise exactly one
     UTC listing: a failure gives `AwaitLivenessUnavailable { reason }`;
     the candidates alive in it are kept; none is `AwaitNothingRunning`,
     several is `AwaitAmbiguous { opIds }` in log order, one is awaited.
   - The loop, starting at once and then every `awaitPollMillis`
     (2,000): read the log; an end record prints and exits 0; an owner's
     end gives `AwaitEndedByOwner`; then (unless rule 7's first bullet
     dropped launcher checks) one UTC listing: gone (not listed, start
     outside the slack, or a zombie) means one more log read, whose end
     record or owner's end is handled as above, and otherwise exit 1
     with `AwaitLauncherGone { opId, next }`, where `next` is `["tl
     status", "tl step-ended <opId> --grant <grantId>"]` for a step and
     `["tl task status <taskPath>"]` for a task review, `taskPath` from
     its `TaskReviewIntended`; a failed listing, a read or a decode
     failure, counts toward `awaitPsFailureLimit` (5) consecutive
     failures, reset by a successful listing, after which
     `AwaitLivenessUnavailable { reason }` carries the fifth failure's
     reason. A failed log read, first or second, ends `await` with that
     failure, exit 1.
   - The timeout (the coordinator's call, finding F3): its deadline is
     the `Clock` time when the loop starts plus the given seconds. It is
     checked after each round's reads; the sleep before the next round
     is the poll interval or the time left, whichever is shorter. So an
     end record read in the round that reaches the deadline wins, and a
     round already under way is never interrupted: a hung `ps` or a log
     read waiting on a busy database can outlast the deadline, which the
     README states. At the deadline: `AwaitTimedOut { opId,
     timeoutSeconds, launcher }`, `launcher` one of three tagged classes
     `LauncherAlive`, `LivenessUnknown` (the last listing failed) or
     `LauncherUnchecked` (the `--timeout` case of rule 7's first
     bullet). Tagged classes, not a closed vocabulary of strings, so no
     lint list changes (finding F10).
   - Time and sleep come from Effect's `Clock`, so a test drives the
     loop with `TestClock`. The constants `awaitPollMillis`,
     `awaitPsFailureLimit` and `startTimeSlackSeconds` and the await
     failures live in Domain (the coordinator's call).
8. **The printed result.** For a step, `AttemptRecorded` rebuilt from
   the log: `opId`, `grantId` from `Intended`, `outcome` from the
   `Finished`, `rawPath` and `handoffPath` from the `ReportRecorded`,
   and `cost` from the `StepCostRecorded`, each of the awaited `opId`.
   For an end recorded before this release, with no `StepCostRecorded`,
   `cost` is `{ "_tag": "CostUnrecorded" }`, the value `status` shows
   for it (dogfood-20 ruling 6), so `AttemptRecorded.cost` widens to
   admit it; a launch never prints it (the coordinator's call). For a
   task review, its `TaskReviewRecorded` event as `task review` prints
   it. Both are printed by the function in `cli-print.ts` that prints
   the launch's result, not a copy of it.
9. **The carried test gap** (dogfood-20 review 5 F1, finding F6). A test
   runs the production `status` command through the facade on a log
   with one costed Claude attempt and asserts the printed JSON's
   `report.costs.attempts[0].cost` and `report.costs.totals.claude`
   against literal JSON written in the test from the recorded values,
   not values computed by the code under test.
10. **Test evidence as in dogfood-19 and -20.** The implementer writes
    each test before its code but cannot run Vitest: the session's check
    commands are `bun run docs` and `bun run check`. The owner runs the
    full suite after each step (it includes the real `/bin/ps` tests and
    the CLI subprocess tests, which the editing sandbox cannot run), and
    each reviewer judges by reading whether a test fails on its
    counterexample.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The listing decodes the `stat` column: rows with `Ss`, `R+`, `Z` and `Z+` decode with that state; a header without `STAT` fails; a valid row followed by a row with no state fails the whole listing. | Ignoring the column; dropping the bad row and keeping the good one. |
| A UTC `lstart` text decodes to its epoch seconds (`Thu Jan  1 00:00:00 1970` to 0, a 2026 date with a one-digit day padded by a space, 29 February 2028); `Mon Nov 31 10:00:00 2026` and an hour of 24 fail. The test runs with `process.env.TZ` set to `Asia/Kolkata`. | Parsing through the local zone; rolling an impossible date over. |
| Runtime: the UTC mode runs `ps` with exactly `{ LC_ALL: "C", TZ: "UTC0" }` and the local mode with exactly `{ LC_ALL: "C" }`, through the existing environment probe. With the real `/bin/ps` (finding F2): the test spawns `/bin/ps -o lstart= -p <own pid>` itself with child environments `TZ=America/Los_Angeles` and `TZ=Asia/Kolkata` and asserts the two texts differ, proving `ps` honors a child's `TZ`; then the production UTC listing's start of the test's own process, decoded, is within 2 seconds of `Date.now() / 1000 - process.uptime()`. | A `ps` mode that drops `TZ=UTC0`, which the control catches on a UTC host too; reading the local text as UTC. |
| Liveness: the recorded pid with a start 2 seconds earlier and 2 seconds later, state `S`, is alive; 3 seconds earlier and 3 later is not; the right start with state `Z` or `Z+` is not; another pid with the right start is not. | A zombie read as alive; equality without slack; slack in one direction only. |
| Batch I's single append holds `Intended` then `LauncherRecorded` with the attempt's `opId`, the injected pid and the decoded start; the task review's intent append holds `TaskReviewIntended` then `LauncherRecorded`, and its launch append follows. Exactly one UTC listing is taken, before that append. A listing that fails to read, one that does not decode, one without the pid and one whose start does not decode each give `LauncherRecorded` without `startedAt` and the launch runs on. A launch refused before its intent takes no launcher listing and appends nothing. | A separate append; failing the launch on a `ps` failure; probing before the refusal checks; a local-zone listing. |
| A log at 1, 2 and 3 is raised to 4 by a batch I holding `LauncherRecorded`: the raised version is visible inside the inserting transaction, and an append made to fail after its first row (a trigger, as `test/runtime/project-log-coordinator.test.ts` plants one) leaves rows and version unchanged. A log at 4 holding the event with and without `startedAt`, reopened through the production reader, decodes both equal to what was appended. | Raising outside the transaction; a decode that drops or invents `startedAt`. |
| A1: with the launcher alive, a fake log holding the step's `Finished` but no `ReportRecorded` of its `opId` (a `ReportRecorded` of another op present), and a decoy client exit in the step's `Launched`, `await` has printed nothing after several `TestClock` polls and is still running; once the `ReportRecorded` is appended it prints and exits 0. | Ending on `Finished` alone, on another op's report, or on the client's exit. |
| A2: the launcher gone, the fake log returns no end on the first read and the end record on the second, which the test asserts comes after the listing: prints the result, exit 0. Gone with no end on either read: `AwaitLauncherGone` with the step's `next` (with its `opId` and `grantId`) or the task review's (`tl task status` with its recorded task path). Gone with an owner's end on the second read: `AwaitEndedByOwner`. A log failure on the second read ends with that failure. | Deciding gone on the first read; one `next` for both kinds. |
| A3: a launcher listed as a zombie with the recorded pid and start is gone. | Waiting on an unreaped launcher. |
| A4: with no `opId`, a log holding a crashed task review with a start time (not listed), a task review with no `startedAt`, an incomplete attempt of an earlier closed session whose recorded pid and start are listed alive under the same tranche id, and one open-session attempt whose launcher is alive, selects that attempt with exactly one listing. With it removed, `AwaitNothingRunning`. A live task review as the only candidate is selected. Two alive, whose ids sort in the reverse of log order, give `AwaitAmbiguous` in log order. A failed selection listing gives `AwaitLivenessUnavailable`. With no candidate holding a start, `AwaitNothingRunning` and the fake `ps` (which fails if called) is not called. | Counting unknown liveness; picking the first; sorting the ids; counting a closed session; letting a broken `ps` hide "nothing running". |
| A5: an operation with no `LauncherRecorded`, or without `startedAt`, is refused with `AwaitLauncherUnknown` and no wait. With `--timeout 3`, it waits with no listing taken, ends with `AwaitTimedOut { launcher: LauncherUnchecked }` once `TestClock` reaches 3 seconds and not at 2.9; when its end record appears at 2 seconds it prints and exits 0 with no listing taken. Five consecutive failed listings, with distinct reasons and one of them a decode failure, end with `AwaitLivenessUnavailable` and the fifth's reason; four failures, a success, then four failures do not end it. With the launcher alive and `--timeout 3`, `AwaitTimedOut { launcher: LauncherAlive }` at 3 seconds; with the last listing failed, `LivenessUnknown`. | An endless wait; the counter not reset; a timeout rounded to whole polls; an end at the deadline lost to the timeout. |
| An `opId` that appears only on an orphan `Launched` with no intent, or nowhere, gives `AwaitOpNotFound`. An ended step and an ended task review are printed, and an owner-ended step gives `AwaitEndedByOwner`, each with the fake `ps` never called. A failed first log read ends `await` with that failure, exit 1, stdout empty. | Waiting on an id not in the log; listing processes before reading the end. |
| The printed result: for two step launches with different outcomes and costs through the injected client, each launch's stdout equals `await`'s stdout for its own `opId`, byte for byte; likewise for one task review. An end recorded with no `StepCostRecorded` prints `cost: { "_tag": "CostUnrecorded" }` with no listing taken. | A field joined from another op; a second printer. |
| The production reader (finding F1): on a real log in a temporary state directory, `await <opId>` through the production wiring, with a launcher record for the test's own process, sees an end appended by a second connection holding the project lock after `await` began, and prints it; a log stamped 5 is refused with its failure; a state directory with no log gives `AwaitStateMissing` and leaves the directory as it was. | Reading one cached snapshot; creating a log. |
| CLI: `await`, `await <opId>`, `await --timeout 5`, `await <opId> --timeout 5` and `await --timeout 604800 <opId>` parse to the stated `opId` and `timeoutSeconds`; `--timeout` with `0`, `-1`, `1.5`, `05`, `x`, `604801`, no value, twice, `--follow`, an unknown flag and two ids each exit 2 with stdout empty. Through the facade, a failing `await` exits 1 with stdout empty and the failure on stderr. | Accepting zero or a leading zero; the last of two flags winning. |
| The carried gap: ruling 9's test. | A printed schema that drops `costs`. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above, `src/domain/project-event.ts`,
   `src/domain/store-version.ts`, `src/program/status-context.ts`,
   `src/program/task-status.ts`, and their tests,
   `test/runtime/project-log-levels.test.ts`,
   `test/runtime/project-log-coordinator.test.ts` and the `ps` tests
   under `test/format/` and `test/runtime/`.
3. Test-first (ruling 10). Run `bun run docs` and `bun run check`. Put
   new cases in focused test files; the 250-line limit applies to tests
   too.
4. Documentation: the Domain README (the event, the await failures and
   constants), the Format and Features READMEs (the `stat` column, the
   UTC start, liveness), the Runtime README (the two zones), the Program
   README (where the launcher is recorded, the reader, the loop and its
   timeout's limits), `src/facade/README.md` (the `await` command, its
   output and exit codes, `AttemptRecorded.cost`'s new case, and the
   format paragraph: a launch's or task review's intent now raises a log
   to 4), `docs/how-it-works.md` where it describes what a launch
   records and how a coordinator waits, and the CHANGELOG under
   "Unreleased": a `tl await` entry, and the existing format-4 entry
   corrected to say the intent's append, not the end batch, now raises a
   log to 4 (finding F5). The coordinator runs the comment-loss check
   (`bun run comments`) after the session.

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected (findings F8, F9):
  the encoded-event golden fixture (`test/domain/events-encoding.test.ts`)
  gains a `LauncherRecorded` row; the format classification test
  (`test/domain/store-version-format.test.ts`) classifies it as 4 and
  its count of format-4 events becomes two; the exhaustive hold
  inventory (`test/features/holds-property.test.ts`) lists it as
  hold-neutral; `test/runtime/project-log-levels.test.ts`'s isolated
  `TaskReviewIntended` test stays a format-3 test; the task-review
  environment test (`test/program/task-review-environment.test.ts`)
  expects five appended events with `LauncherRecorded` between the
  intent and the launch; the listings with the old header in
  `test/program/status-evidence.test.ts`,
  `test/program/session-status.test.ts` and
  `test/program/session-harness-build.ts`, and the row builder in
  `test/features/process-evidence.test.ts`, gain the state column with
  their local-time assertions kept; the callers of `readProcessesAt` in
  `test/runtime/child-ending.test.ts`, `test/runtime/output-bound.test.ts`
  and `test/runtime/client-start.ts` pass a zone; and the tests that
  compare a whole batch I, the `ps` decoder's fixtures and header, and
  the listing's arguments and environment.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI. No new
  closed vocabulary of strings: new variants are tagged classes.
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
