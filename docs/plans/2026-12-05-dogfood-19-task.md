# Dogfood-19: quiet launches, `--follow`, and dogfood-18's follow-ups

## Task

Slice A of [the coordinator plumbing plan](2026-12-04-coordinator-plumbing-plan.md),
which implements sections 1 of [the design](2026-12-04-coordinator-plumbing-design.md)
(approved by the owner on 2026-12-04), and three of the follow-ups the
owner filed after dogfood-18 ([the roadmap](2026-11-24-robustness-roadmap.md),
"Follow-ups from dogfood-18"). Read the design's sections "Intent" and
"1. Output", and the plan's "Global constraints" and "Slice A", first;
they are inside this worktree. This task was reviewed with `tl task
review` (run `task-review.mxaiis9g-38so5y`, eleven findings); the
rulings and tests below answer each, and the plan records the two places
this task departs from it (finding F3).

Today a launch passes every line of the client's stream to Program's
`show` capability, which production writes to stdout
(`src/program/production-capabilities.ts:87`, `Console.log`), and then
prints its result as JSON. The two places that pass the stream are
`launchAndShow` (`src/program/attempt-run.ts:108-134`) and the task
review's output loop (`src/program/task-review-record.ts:92-100`). After
this task, stdout holds only the result.

### Input domain

The commands `implement`, `review`, `correct` and `task review`, with or
without `--follow`, in any order with their other flags; a client stream
of any length, lines that are not UTF-8 included; a launch refused at
any point before its intent is appended, and one that fails after. For
the follow-ups: a configuration whose ledger directory cannot be
searched; a state directory with no project log; a task with two
findings left unsettled.

Out of scope (do not build): `tl await`, the launcher record and cost
(slices B and C); a `--follow` for `retry`, `back-up` or `step-ended`,
which launch nothing; the lint rule for variadic functions passed
point-free as callbacks (the fourth dogfood-18 follow-up): a lint change
is the coordinator's work, outside this session.

### Owner rulings for this task (do not reopen)

1. **Stdout is the result alone** (finding F2). For the four commands,
   the client's lines are never written to stdout. On success, stdout
   is exactly one JSON document, formatted as the printer formats it
   today (`src/facade/cli-print.ts:12`, two-space indentation, so it
   spans several lines): `AttemptRecorded` with ruling 4's fields, or
   the task review's `TaskReviewRecorded`. On a command failure stdout
   is empty and the failure goes to stderr with exit 1; on a usage
   error stdout is empty and the exit is 2 (`src/facade/cli.ts:66`), as
   today.
2. **`--follow` writes the stream to stderr.** With `--follow`, each
   line goes to stderr as it arrives, exactly as `shown`
   (`attempt-run.ts:104-105`) renders it today, the non-UTF-8 notice
   included. The choice is made where Program builds its production
   capabilities: `show` stays a unary function of one line, and is a
   stderr writer when the command was given `--follow` and a no-op
   otherwise, so no caller passes it point-free to a variadic API
   (dogfood-18 R1). `launchAndShow` and the task review's loop do not
   change what they call. The Facade parses the flag and passes it to
   Program's builder; it decides nothing else. Each line reaches stderr
   as it arrives, before the client exits, never collected to the end.
   The published raw file keeps every byte as today, a line that is not
   UTF-8 included.
3. **The announcement.** Once the batch holding the operation's intent
   is appended (`Intended`, in `recordIntent`,
   `src/program/attempt-intent.ts:38-63`; `TaskReviewIntended`, at
   `src/program/task-review.ts:112-114`), the command writes one line
   to stderr, whatever `--follow` says: the JSON object
   `{"_tag":"Launching","opId":"<opId>"}`, through a new capability
   `announce: (opId: OpId) => Effect.Effect<void>`. Nothing is
   announced for a launch refused before that append.
4. **`AttemptRecorded` gains `rawPath` and `handoffPath`**, the paths
   the attempt's `ReportRecorded` names, beside `opId`, `grantId` and
   `outcome` (`src/program/attempt.ts:71-78, 150-154`). It is Program's
   result, not a log event; the log does not change. `TaskReviewRecorded`
   as printed does not change.
5. **`task ruling add` runs on the recorded target** (owner,
   2026-12-05, the coordinator's recommendation). It settles its target
   as `step-ended` does, with `exitTarget`
   (`src/program/production-target.ts:194-210`): with a binding, the
   recorded target, whose layout `checkedTargetLayout` still checks, the
   recorded ledger's directory included; with no binding (first use,
   when the command creates the log), the configured layout, the
   configured ledger directory included. So a configured ledger
   directory that differs from the recorded one, or whose ancestor
   cannot be searched, does not stop it once a binding exists, and
   neither does a configuration naming another target; a recorded
   ledger directory whose ancestor cannot be searched still stops it,
   as it stops `step-ended` (finding F4; the coordinator's reading of
   the ruling, told to the owner). It still opens only the log and the
   lock, never the ledger or git's HOME, and still inspects the task
   file before anything else, as dogfood-18 owner ruling 1 requires.
6. **`tl next` with no project log** lists exactly one command, `task
   ruling add` (the command that can create the log), as a
   `JudgedCommand` for `AddTaskRuling` with its verdict, in the text and
   JSON forms `next` uses for it elsewhere (`src/domain/next.ts:95`,
   `src/format/next.ts:124`); the missing-log paths stay in the report.
   It holds for a state directory that does not exist and for one that
   exists with no log; it still exits 0, writes nothing to stderr and
   creates nothing (finding F10).
7. **Test evidence as in dogfood-18.** The implementer writes each test
   before its code but cannot run Vitest: the session's check commands
   are `bun run docs` and `bun run check`. The owner runs the full suite
   after each step, and each reviewer judges by reading whether a test
   fails on its counterexample.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A successful `implement` through the CLI over a fake client printing three lines: exit 0; the whole of stdout decodes as one `AttemptRecorded`; stderr holds exactly one `Launching` line, whose `opId` is the result's, and none of the three lines (finding F5). | Today's echo on stdout; the stream on stderr without `--follow`; a second announcement or another op's id. |
| The same with `--follow`: stdout unchanged; stderr holds the `Launching` line, then the three lines in order, compared entry by entry, a non-UTF-8 line shown as today's notice; the raw file holds that line's original bytes. | Writing the stream to stdout; dropping the notice; the stream before the announcement; a raw file re-encoded. |
| With `--follow`, a fake client that prints one line and then waits until the test has seen that line on the stderr sink before it exits: the test finishes (finding F5). | Collecting the lines and writing them after the client exits. |
| The same facts for `review`, `correct` and `task review` (one test each, sharing fixtures). | A command left on the old path. |
| Parsing (finding F6): `--follow` is accepted before and after the other flags of each of the four commands, and for `task review` before, between and after `--include <file>` pairs, the task file still the first word that is not a flag or a flag's value, as today; the parsed command carries `follow: true`, and `follow: false` without it; `--follow` twice is a usage error, as a repeated `--waive` is; `--follow` on any other command (`status`, `retry`, `back-up`, `step-ended`, `next`) is a usage error. | A flag read only in one position; a flag accepted and ignored. |
| A launch refused before its intent (a hold, `HeadMoved`, a task review refused for a missing login): no `Launching` line, empty stdout, the refusal as today and exit 1. | Announcing before the checks. |
| For both intent paths, the intent's append fails (an injected log whose append fails): no `Launching` line, empty stdout, exit 1. Then the append succeeds and the client fails to start (the existing start-failure fixture, `test/program/task-review-environment.test.ts:45`, and its step counterpart): exactly one `Launching` line with the intent's `opId`, empty stdout, the existing diagnostic and exit 1 (finding F7). | Announcing before the append; announcing only once the client started. |
| `AttemptRecorded.rawPath` and `handoffPath` equal the paths of the `ReportRecorded` whose `opId` is the result's, read back from the log, and both files exist as published (finding F8). | The `.streaming` path; the two paths swapped; another attempt's report. |
| `task ruling add` with a binding whose recorded ledger directory is searchable and a configuration whose ledger directory's parent has mode 000 (the suite runs as a non-root user; the fixture restores the mode on cleanup): the ruling is appended to the recorded log (finding F9). | Resolving the configured ledger directory. |
| `task ruling add` with a binding and a configuration naming another, searchable, target: the ruling is appended to the recorded target's log, and the other target's state is untouched. | Comparing the configured target with the binding. |
| `task ruling add` with no binding still creates the log on first use, as `test/program/production-task-ruling.test.ts:71` does today. | Requiring a binding. |
| `tl next` and `tl next --json`, for a state directory that does not exist and for one that exists with no log: exit 0, empty stderr, the missing-log paths, exactly one judged command, `AddTaskRuling`, with its verdict, and nothing created (finding F10). | `NextStateMissing` with no command; listing a command that needs a log. |
| `session open` through the CLI with two findings unsettled names both ids on stderr (`test/program/production-open-check-output.test.ts`, beside `headsDifferWithUnsettled`, which settles one of two). | Printing only the first unsettled id. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above, `src/facade/cli.ts`,
   `src/facade/cli-step-arguments.ts`, `src/facade/cli-task-arguments.ts`,
   `src/program/session-context.ts`, `src/program/production-status.ts`,
   `src/features/next.ts`, and their tests.
3. Test-first (ruling 7). Run `bun run docs` and `bun run check`, the
   session's check commands. Put new cases in focused test files; the
   250-line limit applies to tests as well.
4. Documentation: `src/facade/README.md` (the command list gains
   `[--follow]`; what a launch prints), `docs/how-it-works.md` where it
   says what a launch shows, the Program README for `show` and
   `announce`, and CHANGELOG lines under "Unreleased" (CLI: a launch's
   stdout, `--follow`, the announcement, the two new fields; `next` with
   no log; `task ruling add`). The coordinator, not the session, runs the
   prose review of the changed READMEs and `bun run comments -- --rev
   <base>` after the step, since the session has neither the skill's
   tools nor that command (finding F1).

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected (finding F11): tests
  that read a launch's stdout and expect the stream there (the shared
  CLI harness, `test/program/production-harness-run.ts:24`); the
  missing-state goldens of `next` (`test/facade/next.test.ts:118` and
  the formatter's tests); the parser's expectations for the four
  commands, which gain `follow`; the usage text, which gains
  `[--follow]`; any assertion on the escape of a non-UTF-8 line that
  read it from stdout.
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
