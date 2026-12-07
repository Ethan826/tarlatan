# Dogfood-26: `tl check`

## Task

Slice F of [the shared session record plan](2026-12-05-shared-session-record-plan.md)
(renumbered from dogfood-24 by the owner on 2026-12-06), which builds
section 4 of [the design](2026-12-05-shared-session-record-design.md)
(approved by the owner on 2026-12-05): the `checks` configuration, the
check events, the run, `tl check waive`, `tl await` and `--follow` on a
check, and status's check fields. Also the findings dogfood-25 carried
here ([the roadmap](2026-11-24-robustness-roadmap.md), "Carried from
dogfood-25"), a progress checklist in the editing briefs ("A step's
progress at a glance") and, for the owner to confirm, the review-side fix
of "An incomplete review recorded as passing". Read the design's
sections 4, 6, 7, 8 (C8) and 9, the plan's "Global constraints", "Review
Focus" and "Slice F", and dogfood-25's task
([2026-12-07-dogfood-25-task.md](2026-12-07-dogfood-25-task.md)) for the
slice this one builds on; they are inside this worktree.

Today the owner's check is `~/.config/tarlatan/check.sh`, run by the
coordinator outside tarlatan, and nothing in the log says which tree was
checked or how. After this task `tl check` runs the target's configured
commands on a fresh export of the session's current tree, records each
command's ending, duration and output, and ends with `Passed`, `Failed`
or `NotRun`. The gates that require a check before `review` and `close
--finished` are slice G's; this slice records checks and gates nothing.

The code this slice builds on: `task review` as the model of a step that
is not an attempt (`src/program/task-review.ts` and its `task-review-*`
modules: intent, launcher record, files, record); `tl await`
(`src/program/await.ts`, `await-loop.ts`, `await-reads.ts`) and the
launcher record (`src/program/launcher-record.ts`, dogfood-21);
`runTestGroup` (`src/runtime/test-group.ts:104`), the process-group
holder `tl-test` uses, with one combined output file; the temporary
index (`withTemporaryIndex`, `src/runtime/snapshot.ts:140`) and the
pinned git runner (`src/runtime/git.ts`); `removeTreeWith`
(`src/runtime/remove-tree.ts:117`); the configuration
(`src/format/tarlatan-config.ts`, 206 lines, and dogfood-24's
`clients` decoding as the precedent for a block in its own module); the
member-name rules (`src/domain/member-name.ts`); the formats
(`src/domain/log-format.ts`, 241 lines, and `project-event.ts`); the
CLI (`src/facade/cli-step-arguments.ts`, 231 lines); status
(`src/program/status-*.ts`). The carried items are in
`src/format/brief-patch.ts`, `src/format/brief-budget.ts`,
`src/program/correct.ts` and `test/program/back-up-start-*.ts`.

This task has not been reviewed yet; `tl task review` runs on it next.

### Input domain

Configurations with no `checks` block, with `setup` and without, one or
many commands, duplicate or invalid names, a missing `timeoutSeconds`,
`stopOnFailure` on any command, unknown keys. Sessions in every state,
with and without drift, with a current tree that was or was not checked
before, checked with `Passed`, `Failed` or `NotRun`, waived, checked
again with `--again`; trees reached by back-ups and retries that an
earlier check covered. Commands that exit 0 or not, run past their
limit, are signaled, cannot start, leave a background child, print past
the holder's output size, print bytes that are not UTF-8. A `tl` killed
(SIGKILL) while a command runs, then `tl check` again while its group
lives and after it is gone. A log at 1 to 5. Patches with a NUL past
git's 8,000-byte binary probe; briefs with hundreds of eligible patches.

Out of scope (do not build): the check gates on `review` and `close
--finished`, "Checks on this tree" in the review brief, close's check
lines and `next`'s `tl check` line (slice G); tarlatan's own `checks`
block and the switch from `check.sh` (slice G); a Seatbelt profile for
checks (roadmap).

### Proposed rulings (for the owner; the task review may revise them)

1. **Configuration** (design section 4). `checks`, optional: `setup?: {
   argv, timeoutSeconds }`, `commands: [{ name, argv, timeoutSeconds,
   stopOnFailure? }]` with at least one command, names unique and valid
   under `member-name.ts`, `timeoutSeconds` a positive integer,
   `stopOnFailure` default false; strict, as the rest of the file.
   Decoded in its own module (`tarlatan-config-checks.ts`), as
   dogfood-24 did for `clients`; not part of the binding. Each refusal
   names its path (`checks.commands[1].name: duplicate "test"`).
2. **Events** (format 5). `CheckIntended { sessionId, opId, tree,
   setup, commands, again }`, `CheckCommandRecorded { opId, index, name,
   argv, ending, durationMs, outputFile, outputDigest }` with `ending`
   one of `Exited { code }`, `TimedOut`, `Signaled { signal }`,
   `NotStarted { reason }`, `Skipped`; `CheckEnded { opId, outcome }`
   with `Passed`, `Failed`, `NotRun { reason }`; `CheckWaived {
   sessionId, opId, tree, note }`. `LauncherRecorded` is in the intent's
   batch. Setup's ending is recorded as index 0 named `setup` when
   configured; commands follow. Each needs format 5.
3. **Admission.** An open session in `AwaitingHandoff` with a usable
   attempt (`OpenNoAttempt` is excluded: nothing has been built), no
   drift (`onCurrentTree`), the current tree known, and no completed
   check (`Passed` or `Failed`) on it unless `--again` (`AlreadyChecked
   { opId }`). `CheckStillRunning { opId, group }` while an earlier
   check's launcher or holder group lives, by `tl await`'s liveness rule.
   `ChecksNotConfigured` without a `checks` block. No grant, ledger
   charge, quota hold or waiver. A refusal appends nothing.
4. **The run** (design section 4, steps 1 to 6). Export with the pinned
   git runner: `read-tree <tree>` into a temporary index, then
   `checkout-index -a --prefix=<state>/checks/<opId>/tree/`, so the
   export holds no `.git` and no ignored file. `TMPDIR` is
   `<state>/checks/<opId>/tmp`; the environment is the clean launch
   environment minus every `GIT_*` variable, with the owner's `HOME`;
   stdin `/dev/null`. Setup, then each command, through `runTestGroup`
   with its limit; a failing `stopOnFailure` command marks the rest
   `Skipped`. Each output is published as a state file with its
   SHA-256. Outcome: `Passed` when setup (if any) and every command
   exited 0; `Failed` when setup passed and every command has an ending
   and one did not exit 0; `NotRun` when the export failed or setup did
   not exit 0. Then the directory is removed with `removeTreeWith`. The
   process gate: no new process module; the export goes through the git
   runner and the commands through `runTestGroup`. If the gate needs an
   entry, name it in the handoff and stop.
5. **An interrupted check** (C8). A check with no `CheckEnded` whose
   launcher and holder group are gone reads as `NotRun(Interrupted)`,
   blocks nothing, and the next `tl check` removes its leftover
   directory before it exports.
6. **Output.** Stdout: one JSON object `{ opId, tree, outcome,
   commands: [{ name, ending, durationMs }] }`. `--follow` copies each
   command's output to stderr as it arrives. `tl await <opId>` waits for
   a check's `CheckEnded` as for a step's.
7. **`tl check waive --note <reason>`**: `CheckWaived` on the current
   tree, admitted in the states of ruling 3 with no drift; the note
   follows `ChangeNote`'s rules. Satisfies nothing yet (slice G).
8. **Status.** `report.state.session.checks`: the check in progress, if
   any (opId, group, command running), and the latest completed check or
   waiver on the current tree with each command's ending and duration,
   or `none`. A check on another tree is not shown as the current
   tree's; a back-up to a checked tree shows that check again (design
   section 9).
9. **Carried from dogfood-25** (the roadmap's list): a patch holding a
   NUL is shown as a pointer, tested with a real git snapshot of a file
   whose NUL lies past byte 8,000; `fittedBrief` measures each inline
   block and pointer once and accumulates, with no computed range bound
   (readable-functional-code rule 11), tested at 500 eligible patches
   within a time bound; the C9 caller property makes a held request's
   tree differ from a fresh lookup in some generated runs and requires
   that witness; `correct` checks the brief's size before it publishes
   the findings copy.
10. **A progress checklist** (roadmap, "A step's progress at a glance").
    The implement and correct briefs ask the agent to post, as its first
    message, a numbered checklist from the task's Steps and Tests table
    (or the findings, for a correction) as `- [ ]` lines, and to post it
    again with items ticked (`- [x]`) at each milestone. Exact wording in
    the brief tests.
11. **An incomplete review** (roadmap, "An incomplete review recorded as
    passing"; owner to confirm it belongs here). The review briefs take
    the owner's 2026-12-01 denial ruling (a denied read is routing: use
    another allowed command or Read; a denied effect is a stop), and a
    reviewer that stops ends its message with a line `Review incomplete:
    <reason>` beside the findings block; a review whose message holds
    that line is `Unclassified`, never `Success`, whatever its block.
12. **Test-first, within the sandbox; prose; checkpoints** (as
    dogfood-25 rulings 12 and 13). The coordinator runs the full suite,
    the base run and mutation runs outside the sandbox and returns them
    as rulings. No existing test file may lose a test or an assertion;
    put new cases in new files rather than rewriting an existing one.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Configuration (ruling 1): both shapes decode; each refusal (no command, duplicate name, invalid name, missing or non-positive `timeoutSeconds`, unknown key) names its path. | A silent default. |
| Events (ruling 2): each round-trips; `formatNeeded` 5; a golden fixture of their own; the outcome from endings per the design's three rules, including setup failing and a `stopOnFailure` skip. | `Passed` with a skipped command. |
| A real run in a scratch repository with commands `true`, `false`, one past its limit and a `stopOnFailure` one: the endings, durations, published outputs and digests, the outcome, the stdout document; the export holds no `.git` and lacks an ignored file present in the worktree; the check directory is gone afterwards. | An export of the worktree itself. |
| C8 with real processes: the test SIGKILLs `tl` while a command sleeps; `tl check` then refuses `CheckStillRunning` naming the group; once the group is gone it reads `NotRun(Interrupted)` and the next check removes the leftover directory. | The lock read as liveness. |
| Admission (ruling 3): each refusal, appending nothing; `--again` recorded; a back-up to a checked tree is `AlreadyChecked` without `--again`. | A check run in `OpenNoAttempt` or with drift. |
| A command that leaves a background child, one that prints past the holder's output size, one that prints non-UTF-8 bytes: the group ended at the limit, the output published byte for byte. | A truncated or re-encoded output. |
| `tl check waive`, `tl await` on a check, `--follow` copying output to stderr, status's check fields (ruling 8) against literal JSON. | A waiver on a drifted tree. |
| Carried (ruling 9): the NUL patch through a real `tl change` is a pointer; the fitter at 500 patches finishes within a bound and picks the same pointers as before; the C9 held-versus-fresh witness; `correct` refuses `BriefTooLarge` before any findings copy exists. | Inlining a NUL; a fresh lookup on a held rerun. |
| The checklist (ruling 10): both editing briefs hold the instruction's text. | A heading only. |
| An incomplete review (ruling 11): a review message with the line and an empty block is `Unclassified`; without the line, as today. | `Success` on a stopped review. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above and their tests, and dogfood-21's and
   dogfood-17's tests of `await` and `task review`.
3. Test-first (ruling 12). Run `bun run docs` and `bun run check`. Put
   new cases in new focused test files; the 250-line limit applies to
   tests too.
4. Documentation: the Domain, Features, Format, Program, Runtime and
   Facade READMEs where they describe what changed,
   `docs/how-it-works.md` (a section on `tl check`), and the CHANGELOG
   under "Unreleased". The coordinator runs `bun run comments`, the doc
   sweeps and the prose review.

### Rules

- Do not delete, skip or loosen any existing test or assertion, and do
  not rewrite an existing test file: add new files. List each existing
  test you changed and why. Expected: the format classification and
  hold inventory gain the check events; status literals gain `checks`;
  the configuration equality test gains the decoded `checks`; the
  editing brief literals gain the checklist instruction; the review
  brief literals gain the denial wording.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit. Run no `git` yourself other than `git status` and
  `git diff`, except inside a test's own temporary repository; the git
  that the configured check commands run is theirs and allowed. Do not
  start `claude` or `codex`; never read or print a credential.
- Bash runs only the configured commands and `rg`. Read and edit files
  in the worktree with Read, Edit and Write; a Bash refusal of such an
  action means use those tools. A refusal of the effect itself (a path
  outside the worktree, a protected path, a denied command's purpose)
  is a stop: quote it and stop. Do not delete files; list any file to
  delete in the handoff.

### Done when

- Every fact in the table has its test, written before its code, and
  the handoff marks each as new behavior or regression guard.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.
