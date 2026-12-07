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
progress at a glance") and the review-side fix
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

This task was reviewed with `tl task review` (run
`task-review.mxdnzh0t-uy9j08` on fb0da9f, ten findings: eight major,
two minor; [the review](2026-12-07-dogfood-26-task-review.md)); the
rulings and the test table below answer them.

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

### Rulings for this task (do not reopen)

The owner put every item below in this slice (2026-12-07). The task
review (`task-review.mxdnzh0t-uy9j08`, ten findings) revised the draft;
rulings marked *owner confirmed* change behavior a user sees and wait
for the owner; the rest are the coordinator's, from the design and the
existing precedents.

1. **Configuration** (design section 4; F4). `checks`, optional:
   `setup?: { argv, timeoutSeconds }`, `commands: [{ name, argv,
   timeoutSeconds, stopOnFailure? }]` with at least one command;
   `stopOnFailure` default false; strict, as the rest of the file;
   decoded in its own module (`tarlatan-config-checks.ts`), as
   dogfood-24 did for `clients`; not part of the binding. A name follows
   `nameFlaw` (`src/format/test-command-words.ts:27`: a lowercase letter
   then lowercase letters, digits and `-`), names are unique, and
   `setup` is reserved for the setup entry (*owner confirmed*). An argv
   has at least one word, no empty word and no NUL; unlike `tl-test`'s
   commands, no program is refused (the owner configures checks, which
   run unsandboxed by design). `timeoutSeconds` is a positive integer.
   Each refusal names its path (`checks.commands[1].name: duplicate
   "test"`).
2. **Events** (format 5). `CheckIntended { sessionId, opId, tree,
   setup, commands, again }` with the argv and limits as configured;
   `CheckCommandStarted { opId, index, holderPid, holderStart }`
   (*owner confirmed*: a durable record the design did not name, needed
   by ruling 5); `CheckCommandRecorded { opId, index, name, argv,
   ending, durationMs, outputFile?, outputDigest? }` with `ending` one
   of `Exited { code }`, `TimedOut`, `Signaled { signal }`, `NotStarted
   { reason }`, `Skipped`, `Lost { reason }`; `CheckEnded { opId,
   outcome }` with `Passed`, `Failed`, `NotRun { reason }`;
   `CheckWaived { sessionId, opId, tree, note }`. `LauncherRecorded` is
   in the intent's batch. Index 0 is setup when configured; commands
   follow in order. Each needs format 5, and the first appended raises a
   log below 5 in the same transaction as its batch.
3. **Admission** (F5). Under the project lock for the whole run, as task
   review holds it: an open session in `AwaitingHandoff` with a usable
   attempt, no held restore (`RestoreHeld`), the current tree known
   (`CurrentTreeUnknown`), no drift (`onCurrentTree`), `checks`
   configured (`ChecksNotConfigured`), no check in progress (ruling 5,
   `CheckStillRunning { opId, holderPid }`), and no completed check
   (`Passed` or `Failed`) on the current tree unless `--again`
   (`AlreadyChecked { opId }`); a `NotRun` or a waiver does not count.
   No grant, ledger charge, quota hold or waiver. A refusal appends
   nothing and prints nothing on stdout.
4. **The run** (design section 4; F3, F5). Export with
   `snapshotGitWith` (`src/runtime/git-environment.ts:138`, the runner
   that sets `GIT_INDEX_FILE`) and `withTemporaryIndex`: `read-tree
   <tree>`, then `checkout-index -a --prefix=<state>/checks/<opId>/tree/`;
   the worktree's own index is never touched. `TMPDIR` is
   `<state>/checks/<opId>/tmp`; the environment is the clean launch
   environment minus every `GIT_*` variable, with the owner's `HOME`;
   stdin `/dev/null`. Setup, then each command, through `runTestGroup`
   with its limit and `tl-test`'s two graces (`testLimits`,
   `src/program/test-run.ts:173`). The holder's results map to endings:
   `RunEnded` to `Exited` or `Signaled`, `RunStoppedAtLimit` to
   `TimedOut`, `TestDidNotStart` to `NotStarted`; `RunHolderDied`,
   `RunGroupSurvived` and `RunStoppedForInterruption` to `Lost` (*owner
   confirmed*). After a `Lost` or a failing `stopOnFailure` command the
   rest are `Skipped` and run nothing; after a `Lost` the outcome is
   `NotRun { reason }` and the directory is left for the next check to
   remove (ruling 5). `durationMs` is monotonic, start to end report; 0
   for `NotStarted` and `Skipped`. Only a started command has an output
   file, published as a state file byte for byte with its SHA-256. A
   failed publication ends the check `NotRun(OutputUnpublished)` and the
   command fails. Outcome: `Passed` when setup (if any) and every command
   exited 0; `Failed` when setup passed and every command has an ending
   other than `Lost` and one did not exit 0; `NotRun` when the export
   failed, setup did not exit 0, or a command was `Lost`. Then the
   directory is removed with `removeTreeWith`; a failed removal is
   reported on stderr after `CheckEnded` and fails nothing. The process
   gate: no new process module.
5. **Liveness** (C8; F2). `runTestGroup` gains a callback, called once
   the holder has spawned, with its pid; Program appends
   `CheckCommandStarted` with that pid and its start from one UTC process
   listing (as `LauncherRecorded` does, dogfood-21) before it waits on
   the run. A check with no `CheckEnded` is in progress while its
   launcher, or any process whose group is the last started holder's
   pid and whose start is not before `holderStart`, is listed; this is
   `tl await`'s rule extended to the group, one function that admission,
   status and `await` share. A listing that cannot be read refuses with
   `ProcessListingUnreadable`, never a guess. Once nothing is listed the
   check reads as `NotRun(Interrupted)`, blocks nothing, and the next
   `tl check` removes every leftover `<state>/checks/<opId>` of an ended
   or interrupted check before it exports, including one killed after
   `CheckEnded`.
6. **Output** (F6, F10). `tl check` prints one JSON object `{ opId,
   tree, outcome, commands: [{ name, ending, durationMs }] }` and exits
   0 for every recorded outcome, `Failed` and `NotRun` included (a check
   that ran is a result, not a failure of `tl`; *owner confirmed*); a
   refusal exits 1 with stdout empty. `--follow` passes each command's
   output to Program's `show` (`src/program/session-context.ts:106`) as
   it arrives, decoded leniently, line by line; the published file keeps
   the exact bytes. `tl await <opId>` on a check prints its `CheckEnded`
   once appended, or `NotRun(Interrupted)` once ruling 5 says so; bare
   `tl await` keeps its current candidates and does not wait on checks.
7. **`tl check waive --note <reason>`** (F6; *owner confirmed*).
   Admitted as ruling 3 (state, no held restore, tree known, no drift,
   `checks` configured, no check in progress) and refused when a
   completed check or a waiver is already on the current tree
   (`AlreadyChecked`, `AlreadyWaived`); the note follows `ChangeNote`'s
   rules. Prints `{ opId, tree, note }`. Satisfies nothing yet (slice
   G).
8. **Status** (F6). `report.state.session.checks`: `inProgress`, when
   ruling 5 says so (opId, holder pid, the command running), and
   `latest`, the last of `CheckEnded` (any outcome, `NotRun` included),
   an interrupted check and `CheckWaived` on the current tree, with the
   argv, ending and duration of each command, or absent; plus
   `satisfied`, the latest completed check (`Passed` or `Failed`) or
   waiver on the current tree, which slice G's gate will read. A check
   on another tree is never shown as the current tree's; a back-up to a
   checked tree shows that check again (design section 9).
9. **Carried from dogfood-25** (the roadmap's list). A patch holding a
   NUL is a pointer; tested by a real `tl change` of a file whose NUL
   lies past byte 8,000 and the brief that follows. `fittedBrief`
   measures each inline block and pointer once and accumulates the size
   in today's order (largest first, the later change first on a tie),
   with no computed range bound (readable-functional-code rule 11);
   tested at 500 eligible patches by a count of renders (one) and the
   same pointers as today, with the tie and the all-pointer refusal.
   The C9 caller property makes a held request's tree differ from a
   fresh lookup in some generated runs and requires that witness (an
   extension of the existing property and its coverage helpers).
   `correct` checks the brief's size before it publishes the findings
   copy, tested by the state files before and after the refusal.
10. **A progress checklist** (roadmap, "A step's progress at a glance").
    The implement and correct briefs ask the agent to post, as its first
    message, a checklist of `- [ ] <n>. <item>` lines from the task's
    Steps and Tests table (the findings, for a correction), and to post
    it again with items ticked (`- [x]`) at each milestone, so
    `tl-watch` shows it. Exact wording in the brief tests.
11. **An incomplete review** (roadmap, "An incomplete review recorded as
    passing"; F7). The session review briefs and the task review brief
    take the owner's 2026-12-01 denial ruling (a denied read is routing:
    use another allowed command or Read; a denied effect is a stop). A
    reviewer that stops writes the line `Review incomplete: <reason>`
    on its own line, outside any fence or quote, directly before its
    final JSON block. After today's crash, signal and rate-limit
    outcomes, a final message with that line is `Unclassified`: no
    findings are recorded and no draft is published. This covers `tl
    task review` too, as its classifier is shared (*owner confirmed*).
12. **Who runs what** (F1). The implementer writes every test and runs
    only `bun run docs`, `bun run check` (whose own git calls are
    allowed) and `rg`. The coordinator runs, outside the sandbox, the
    full suite, the tests that spawn `tl`, `ps`, real git or SIGKILL, the
    base run and the mutation runs, and one live `tl check` of this
    session's tree after implement (no client launch), and returns each
    as a ruling.
13. **Test-first; prose; existing tests** (as dogfood-25 rulings 12 and
    13; F9). No existing test file may lose a test or an assertion;
    new cases go in new files. Surgical updates that keep every assertion
    are allowed in: `test/format/denials.test.ts` and
    `task-review-brief.test.ts` (the denial wording and the stop rule),
    the C9 caller property and its coverage helpers (ruling 9), and the
    held-restore command inventory, which gains `check` and `check
    waive`. List each.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Configuration (ruling 1): no block; both shapes; `stopOnFailure` absent, false and true; each refusal with its exact path (no command, duplicate, invalid and reserved name, empty argv, empty word, NUL, missing or non-positive limit, unknown key). | A silent default. |
| Events (ruling 2): literal encodings in a golden fixture of their own; `formatNeeded` 5; a real SQLite log at 1 to 4 reads 5 after the intent batch, and a failed batch leaves the header and the launcher row unwritten; the outcome rules with an all-zero run, a setup failure, an export failure, a `stopOnFailure` skip and a `Lost`. | `Passed` with a skipped command; a header left below 5. |
| A real run (ruling 4) in a scratch repository whose kept tree differs from `HEAD` by a marker file: the export holds the kept tree's marker, no `.git` and no ignored file; the worktree's index is unchanged; the environment has no `GIT_*`, the configured `TMPDIR` and `HOME`, stdin at EOF; setup runs first; `true`, `false`, one past its limit, a signaled one, a missing executable and a `stopOnFailure` one give their endings, and a command after the stop never runs; outputs and digests; the directory gone. | An export of `HEAD` or of the worktree. |
| C8 with real processes (ruling 5): the test starts a check whose command sleeps, waits for `CheckCommandStarted`, SIGKILLs `tl` and the holder so the command's group lives, and sees `tl check` refuse `CheckStillRunning` with the log unchanged, status show it in progress and `tl await` keep waiting; once the group is killed, `NotRun(Interrupted)` in status and `await`, and the next check removes the leftover directory before it exports. A check killed after `CheckEnded` leaves a directory the next check removes. | The lock or the launcher alone read as liveness. |
| Admission (ruling 3): each refusal, the log and stdout unchanged; `AlreadyChecked` on one tree and not on another; a check again after `Failed` needs `--again`, after `NotRun` does not; a changed configuration after a completed check still needs `--again`; a back-up and a retry to a checked tree are `AlreadyChecked`; a successful check leaves the session line and the ledger as they were. | `NotRun` counted as completed; a project-wide rule. |
| A command that leaves a background child (its exit checked separately), one that exits early with a descendant running, one that prints more than 1 MiB, one that prints non-UTF-8 bytes: endings as ruling 4, outputs byte for byte. | A truncated or re-encoded output. |
| `tl check waive` (ruling 7): each refusal, an invalid note, stdout. | A waiver on a drifted tree or over a completed check. |
| `tl await` on a check (ruling 6): started before the end, with an unrelated end first; after an interruption. | Returning on any end. |
| `--follow` (ruling 6): a command's output reaches `show` before the command ends; stdout holds one document after. | A replay after exit. |
| Status (ruling 8): literal JSON before, during and after a check, after a `NotRun` that follows a `Passed`, after a tree change, and after a restore to the checked tree. | The latest check of any tree. |
| No gate yet: with `checks` configured and no check, `review` and `close --finished` run as before. | A gate wired in early. |
| Carried (ruling 9) as stated there. | Inlining a NUL; a fresh lookup on a held rerun; a render per pointer. |
| The checklist (ruling 10): both editing briefs hold the instruction, its source and both checkbox forms. | A heading only. |
| An incomplete review (ruling 11): the marker with an empty block and with a nonempty valid block is `Unclassified` with no findings and no draft, for a Codex and a Claude review and a task review; the line inside a fence or a quote is not a marker; through Program, such a review is unusable and does not stand as the gate. | `Success` on a stopped review. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above and their tests, and dogfood-21's and
   dogfood-17's tests of `await` and `task review`.
3. Test-first (rulings 12 and 13). Run `bun run docs` and `bun run check`. Put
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
- Bash runs only `bun run docs`, `bun run check` and `rg` (ruling 12). Read and edit files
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
