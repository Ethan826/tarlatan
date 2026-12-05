# Dogfood-19: quiet launches, `--follow`, and dogfood-18's follow-ups

## Task

Slice A of [the coordinator plumbing plan](2026-12-04-coordinator-plumbing-plan.md),
which implements sections 1 of [the design](2026-12-04-coordinator-plumbing-design.md)
(approved by the owner on 2026-12-04), and three of the follow-ups the
owner filed after dogfood-18 ([the roadmap](2026-11-24-robustness-roadmap.md),
"Follow-ups from dogfood-18"). Read the design's sections "Intent" and
"1. Output", and the plan's "Global constraints" and "Slice A", first;
they are inside this worktree.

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

1. **Stdout is the result alone.** For the four commands, the client's
   lines are never written to stdout. Stdout holds exactly the JSON the
   command prints today (`AttemptRecorded`, or the task review's
   `TaskReviewRecorded`), on success; on failure, stdout is empty and
   the failure goes to stderr with exit 1, as today.
2. **`--follow` writes the stream to stderr.** With `--follow`, each
   line goes to stderr as it arrives, exactly as `shown`
   (`attempt-run.ts:104-105`) renders it today, the non-UTF-8 notice
   included. The choice is made where Program builds its production
   capabilities: `show` writes to stderr when the command was given
   `--follow` and does nothing otherwise. `launchAndShow` and the task
   review's loop do not change what they call. The Facade parses the
   flag and passes it to Program's builder; it decides nothing else.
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
   2026-12-05, the coordinator's recommendation). It is built as
   `step-ended` is, through a construction over the state directory's
   recorded target (`stepEndedProduction`,
   `src/facade/cli.ts:91-94, 172`), so the configured ledger directory
   is never resolved and a configuration naming another target does not
   stop it. It opens only the log and the lock, as dogfood-18 owner
   ruling 1 requires.
6. **`tl next` with no project log** lists `task ruling add` (the
   command that can create the log) in place of `NextStateMissing`'s
   empty answer, with the same text and JSON form `next` uses for it
   elsewhere; it still lists nothing that needs a log.
7. **Test evidence as in dogfood-18.** The implementer writes each test
   before its code but cannot run Vitest: the session's check commands
   are `bun run docs` and `bun run check`. The owner runs the full suite
   after each step, and each reviewer judges by reading whether a test
   fails on its counterexample.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A successful `implement` through the CLI over a fake client printing three lines prints exactly one line on stdout, which decodes as `AttemptRecorded`; stderr holds the `Launching` line and none of the three. | Today's echo on stdout; the stream on stderr without `--follow`. |
| The same with `--follow`: stdout unchanged; stderr holds the `Launching` line, then the three lines in order, a non-UTF-8 line shown as today's notice. | Writing the stream to stdout; dropping the notice; the stream before the announcement. |
| The same two facts for `review`, `correct` and `task review` (one test each, sharing fixtures). | A command left on the old path. |
| `--follow` is accepted before and after the other flags of each command, and twice is a usage error, as a repeated `--waive` is. | A flag read only in one position. |
| A launch refused before its intent (a hold, `HeadMoved`, a task review refused for a missing login) writes no `Launching` line, and its stdout is empty. | Announcing before the append. |
| `AttemptRecorded.rawPath` and `handoffPath` equal the paths in the attempt's `ReportRecorded`, read back from the log. | Paths built a second time from the op id. |
| `task ruling add` succeeds when the configured ledger directory's parent has mode 000 (the suite runs as a non-root user), and the ruling is in the log. | Resolving the ledger directory; comparing the configured layout. |
| `tl next` and `tl next --json` on a configuration whose state directory has no log list `task ruling add` and nothing else. | `NextStateMissing` with no command. |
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
   no log; `task ruling add`).

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: tests that read a
  launch's stdout and expect the stream there.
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
