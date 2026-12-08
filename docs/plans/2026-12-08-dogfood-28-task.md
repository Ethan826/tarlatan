# Dogfood-28: `next`'s verdicts for the Codex reviewer, task review and close's HEAD

## Task

Owner ruling R9 of dogfood-27 (2026-12-08, superseding dogfood-14's
ruling 2): `tl next` reports what the command reports, phases included.
The inventory [`research/next-phase-inventory-2026-12-08.md`](../../research/next-phase-inventory-2026-12-08.md)
found fourteen places where it does not, five of which can flip the
verdict (`next` says allowed and the command then fails). The owner
chose (2026-12-08) to fix the verdict-level cases this tree can observe
before v0.3.0, and to leave the rest to the v0.4 design, where one phase
list per command serves both the command and `next`. That decision
supersedes the earlier plan to build the shared phase list before the
release (roadmap, "`next` and the commands share one phase order", its
note of 2026-12-08; F2 of this task's review). Read the inventory, dogfood-27's
task (`2026-12-08-dogfood-27-task.md`, rulings 2, 3 and 8) and its
record in the assisted-cycle plan; they are inside this worktree. This
slice starts from the commit that lands this task.

After this task, `next`'s line for:

- `review` with Codex as its reviewer judges the reviewer's own checks
  in the command's order (inventory #5);
- `task review <task file>` judges the review pin, the hold and the
  login in the command's order (#6, and #8 with it);
- `session close --finished` judges HEAD as the command reads it, and
  only where the command reads it (#7, and #1 with it);

and `next`'s presumed set is stated once, in its output and its docs
(#10, #11).

The code this slice changes: `next`'s judging (`src/program/next.ts`, 243
lines; `src/program/next-checks.ts`, 204 lines, `checksFor`,
`logPhaseRefuses`, the reviewer for `TaskReview` at `:162`;
`src/program/next-editor-checks.ts`; `src/features/next-editor.ts`,
`codexEditorRefusals`, `withRefusals`; `src/features/next.ts`,
`nextVerdict` `:129`, `judgedLines` `:146`), the commands it must
agree with (`src/program/review.ts` and `review-clients.ts`,
`codexReviewer`'s `verified` and `prepare`; `src/program/task-review.ts`
`:123`, `:185` and `task-review-checks.ts` `:40`, `:43`, `:77`;
`src/program/handoff.ts`, the first check at `:179`, `headRead`), what
status reads (`src/program/status-fields.ts:202`, `reviewProfile`; the
Codex home judgment in `next.ts:115`), and the presumed line
(`src/format/next.ts:44`).

Reviewed by `tl task review` (mxf1oz94-b5wl3p, changes requested: seven
majors, two minors; `2026-12-08-dogfood-28-task-review.md`). This
revision answers F1 to F9. The owner approved the slice (2026-12-08);
the coordinator settled the findings by the commands' existing behavior,
and rulings 4 and 5 state the two exceptions the owner approved.

### Input domain

Sessions in every state, with the default policy and with Codex as
first, between and gate reviewer; a review owed, scheduled or departed
to Codex. The Codex review pin verified or not; the Codex home usable,
refused, or without its login. A held restore, and none. A task file
with and without an earlier review. A session awaiting close and one in
another state; HEAD at the session's base, moved, and unreadable (the
worktree missing, git failing); the worktree check run, failed and
skipped.

Out of scope (do not build): the shared phase list (v0.4); the
reason-only cases #2, #3 and #4 (the Codex editor's order), #9 (retry
under another hold), #12 (`WorktreeCheckUnrun`) and #13 (the reviewer
when no review is scheduled); modelling construction (#10) or file
reads and preparation (#11), which join the presumed set; any change to
what a command does; the conditionals lint (its own slice); the check
gates' behavior.

### Rulings for this task (do not reopen)

Rulings marked *owner* change what a user sees and were approved by the
owner on 2026-12-08; the rest are the coordinator's, from R9, the
inventory and the task review.

1. **One rule for all three lines.** `next` judges each line as the
   command decides: the first step that refuses decides, and its reasons
   alone are shown, in the command's order. A step `next` cannot observe
   is presumed to pass (ruling 5). Parity is for the lines `next`
   displays: the flagless `review` its candidates hold, with the client
   the schedule names; `next` gains no line for a departure (F5). Every
   comparison is with the command run through Program, by the tag-aware
   helper of Rules (F8).
2. **Codex review (#5; F3).** For a `review` line whose reviewer is Codex
   (first, between or gate, as the schedule names it): after the log
   phase, as today, the review pin (`requireVerifiedPinIn`), refusing
   `CodexPinUnverified` alone, as `codexReviewer.verified` stops the
   command; then the rules on status's observations; then, only when
   those pass, the Codex home as `codexReviewer.prepare` judges it: an
   unsafe existing entry refuses `CodexHomeRefused`, a missing login
   `CodexLoginMissing`, and a directory the command would create is
   presumed (preparation, ruling 5). This is a judgment of its own over
   the same read-only observation of the home that `next` reads today
   (`next.ts:115`), not status's, which refuses an absent directory. A
   Claude review is unchanged.
3. **Task review (#6, #8; F3).** The `task review <task file>` line: the
   review pin first (`CodexPinUnverified` alone; the command checks it
   before the lock and again under it); then the hold on presumed checks
   (`RestoreHeld` alone, as `requireUnheld` reports it,
   `task-review-checks.ts:43`); then the rules; then the home and login
   as `requireLogin` judges them (`task-review-checks.ts:77`): an unsafe
   existing entry `CodexHomeRefused`, an absent root or login
   `CodexLoginMissing`, an absent directory allowed. The task file is
   presumed (ruling 5).
4. **Close's HEAD (#7, #1; F4; *owner*).** For `session close --finished`,
   `next` judges the first check with no HEAD, as `handoff.ts:179` does,
   and only when that passes reads HEAD as the command does (`headRead`:
   the session worktree through the pinned runner), then judges again
   with it. This is an exception, for this one line, to dogfood-14 owner
   ruling 1 (`next` reads what `status` reads through the same
   functions). The read runs only where status runs its worktree check,
   that is where the target, the layout and git's home are usable; where
   they are not, the command fails in setup, which ruling 5 presumes, so
   the line is judged with no HEAD and the reader is not called. A read
   that fails shows the command's failure tag (`GitCommandFailed`,
   `GitOutputUndecodable`) as the line's reason under `NextRefused`, in
   text and in `--json`. The read is wired in production status and
   `next` (`production-status.ts`), read-only, and called at most once
   per `next`, and never when an earlier step refused.
5. **The presumed set** (#10, #11; F7; *owner*). The line `judged
   presuming the lock and --attest, the snapshot checks undecided` becomes
   `judged presuming the lock, --attest, setup, settling, file reads,
   preparation and admission; the snapshot checks undecided`. Setup is
   what a command opens before its lock (the target, the layout, git's
   home, the ledger); settling is the ledger's settle step; file reads
   are the task file, findings, patches, handoff text, the since-last
   copy and the brief's size; preparation is a client's (the Claude
   editor's test launch and profile, a Codex directory to create) and
   `restorer.precheck`; admission is pacing and armed waivers, as the
   Facade README already names them. The snapshot checks stay undecided,
   never presumed. The parity promise covers the steps outside this set.
   The Program README and `docs/how-it-works.md` list the set once.
6. **Who runs what** (as dogfood-27 ruling 9; F1). The implementer writes
   every test and runs only `bun run docs`, `bun run check` (whose own
   git calls, such as the prose gate's `git ls-files`, are allowed) and
   `rg`. The worktree has `node_modules` installed and its source and
   `site/` writable; the implementer installs nothing. The coordinator
   runs the full suite, the base run (the new and changed test files on
   an export of the commit that lands this task: each new-behavior fact
   fails there, each guard passes) and the mutation runs (each ordering
   step of rulings 2 to 4 dropped or moved in turn, each named with the
   test that catches it), returning each as a ruling.
7. **Test-first; existing tests** (as dogfood-27 ruling 10). New cases in
   new files. Surgical updates that keep every assertion are allowed in:
   the eight goldens under `test/fixtures/next/` and the three wording
   literals (`test/format/next.test.ts`, `test/format/next-escapes.test.ts`,
   `test/facade/next.test.ts`) for ruling 5; the all-lines verdict oracle
   (`test/program/next-verdicts-fixtures.ts`), only for the three lines
   this task changes, keeping every other line's assertion (F9); the
   harness and capability fixtures that wire the HEAD reader and the
   Codex home observation; and `agreesWithRun`
   (`test/program/check-gate-next-parity.ts`), or a new helper beside it,
   made tag-aware: it compares a typed failure's tag with the line's
   reason, keeps the exact ordered reasons and the no-append check (F8).
   List each.
8. **Effect style** (owner, 2026-12-08). No conditional expression or
   `if` whose branch builds an `Option`, `Result` or `Effect`: use the
   combinator (`Option.liftPredicate`, Effect's name; 4.1.4 has no
   `Option.fromPredicate`; `Option.filter`, `Option.match`,
   `Result.fromOption`, `Effect.fromOption`, `Boolean.match` imported as
   `Bool`).

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Codex review (ruling 2), through Program, each equal to the command run, at the first, a between and the gate review (a fix wired to one slot fails): pin unverified behind `CheckRequired` gives `CheckRequired` (the log phase first); pin unverified where the log phase passes gives `CodexPinUnverified` alone, also where the rules would refuse; pin verified with failing rules and the login missing gives the rules' reasons alone; an unsafe home entry with the login missing gives `CodexHomeRefused`; an absent `home/` with a valid login is allowed; a fully passing Codex reviewer is allowed; a Claude review with the Codex login missing is unchanged. | A pin moved ahead of the log phase; the login listed beside a rules refusal; status's home judgment (absent directory refused). |
| Task review (ruling 3), each equal to the command run: pin unverified under a hold gives `CodexPinUnverified` alone; a hold with a later refusal available gives `RestoreHeld` alone; pin verified, failing rules and the login missing gives the rules' reasons alone; an unsafe home entry with the login missing gives `CodexHomeRefused`; the login missing where the rest pass gives `CodexLoginMissing`; all passing is allowed. | `WorktreeCheckFailed` or `HeldBy` beside `RestoreHeld`; the login checked before the rules. |
| Close's HEAD (ruling 4), each equal to the command run: `WrongState`, `CheckRequired` and `GateReviewOwed` each alone with HEAD moved, with zero calls to the HEAD reader; awaiting close with status's HEAD stale and moved but the reader's at the base, allowed with exactly one read; the reader's HEAD moved with the worktree check failed or skipped, `HeadMoved`; the reader failing, `GitCommandFailed` and `GitOutputUndecodable`; with git's home unusable, no read and the verdict on setup presumed; the production wiring reads once and writes nothing (log position and ledger unchanged). | `next` reading early and discarding; status's HEAD used; a read on a refused line. |
| The presumed line (ruling 5), literal in the goldens and the three wording tests. | The old wording; the line twice or out of place. |
| *Guard:* every existing `next` verdict test and the dogfood-27 parity tests keep their exact reason arrays (`WrongState, CheckRequired` included). | A regression in the log phase. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the inventory, the files named above and their tests, and
   `check-gate-next-actual.test.ts` and `next-editor-log-phase.test.ts`
   for the parity pattern.
3. Test-first (rulings 6, 7). Run `bun run docs` and `bun run check`.
   Keep files under 250 lines; split `next.ts` or `next-checks.ts` as
   needed.
4. Documentation: the Program and Facade READMEs (`next`'s judging and
   output), the Format README (the presumed line), `docs/how-it-works.md`
   (the presumed set), the CHANGELOG under "Unreleased".
5. The coordinator, after implement: the full suite, the base run and
   the mutation runs (drop each ordering step in turn).

### Rules

- Do not delete, skip or loosen any existing test or assertion, and do
  not rewrite an existing test file: add new files, except the surgical
  updates of ruling 7.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit. Run no `git` other than `git status` and `git diff`,
  except inside a test's temporary repository. Do not start `claude`,
  `codex` or `tl`; never read or print a credential; do not touch
  `~/.config/tarlatan/`.
- Bash runs only `bun run docs`, `bun run check` and `rg`. A refusal of
  an in-worktree read or edit means use Read, Edit and Write; a refusal
  of the effect itself is a stop. Do not delete files; list any in the
  handoff.

### Done when

- Every fact has its test, written before its code, marked new behavior
  or regression guard in the handoff.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.
