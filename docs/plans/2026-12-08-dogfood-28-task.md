# Dogfood-28: `next`'s verdicts for the Codex reviewer, task review and close's HEAD

## Task

Owner ruling R9 of dogfood-27 (2026-12-08, superseding dogfood-14's
ruling 2): `tl next` reports what the command reports, phases included.
The inventory [`research/next-phase-inventory-2026-12-08.md`](../../research/next-phase-inventory-2026-12-08.md)
found fourteen places where it does not, five of which can flip the
verdict (`next` says allowed and the command then fails). The owner
chose (2026-12-08) to fix the verdict-level cases this tree can observe
before v0.3.0, and to leave the rest to the v0.4 design, where one phase
list per command serves both the command and `next` (roadmap, "`next`
and the commands share one phase order"). Read the inventory, dogfood-27's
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

This task has not yet been reviewed with `tl task review`.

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

Rulings marked *owner to confirm* change what a user sees; the rest are
the coordinator's, from R9 and the inventory.

1. **One rule for all three lines.** `next` judges each line as the
   command decides: the first step that refuses decides, and its reasons
   alone are shown, in the command's order. A step `next` cannot observe
   is presumed to pass (ruling 5). Every comparison is with the command
   run through Program (`agreesWithRun`, `test/program/check-gate-next-parity.ts`).
2. **Codex review (#5).** For a `review` line whose reviewer is Codex
   (scheduled, or the client the line names), after the log phase (as
   today): the review pin (`requireVerifiedPinIn`), refusing
   `CodexPinUnverified` alone, as `codexReviewer.verified` stops the
   command; then the rules on status's observations; then, only when
   those pass, the Codex home and login as `codexReviewer.prepare` judges
   them (`CodexHomeRefused`, `CodexLoginMissing`), from the judgment
   `next` already reads (`next.ts:115`). A Claude review is unchanged.
3. **Task review (#6, #8).** The `task review <task file>` line: the
   review pin first (`CodexPinUnverified` alone; the command checks it
   before the lock and again under it); then the hold on presumed checks
   (`RestoreHeld` alone, as `requireUnheld` reports it,
   `task-review-checks.ts:43`); then the rules; then the login
   (`CodexLoginMissing`, `task-review.ts:123`). The task file itself is
   presumed (ruling 5).
4. **Close's HEAD (#7, #1).** For `session close --finished`, `next`
   judges the first check with no HEAD, as `handoff.ts:179` does, and
   only when that passes reads HEAD as the command does (`headRead`, the
   session worktree through the pinned runner), then judges again with
   it. A read that fails shows the command's failure tag as the line's
   reason (*owner to confirm*: a failure shown beside refusals). The
   HEAD from the worktree check is no longer used for this line. `next`
   still writes nothing.
5. **The presumed set** (#10, #11; *owner to confirm* the wording). The
   line `judged presuming the lock and --attest, the snapshot checks
   undecided` becomes `judged presuming the lock, --attest, setup and
   file reads; the snapshot checks undecided`, where setup is the target,
   layout, git home and ledger a command opens before its lock, and file
   reads are the task file, findings, patches, handoff text, the
   since-last copy, the brief's size and the editor's preparation. The
   eight goldens under `test/fixtures/next/` and the Facade README's line
   7 change with it. The Program README and `docs/how-it-works.md` list
   the set once.
6. **Who runs what** (as dogfood-27 ruling 9). The implementer writes
   every test and runs only `bun run docs`, `bun run check` and `rg`.
   The coordinator runs the full suite, the base run and the mutation
   runs.
7. **Test-first; existing tests** (as dogfood-27 ruling 10). New cases in
   new files. Surgical updates that keep every assertion are allowed in
   the eight `next` goldens (ruling 5) and in `next` literals that hold
   the presumed line; list each.
8. **Effect style** (owner, 2026-12-08). No conditional expression or
   `if` whose branch builds an `Option`, `Result` or `Effect`: use the
   combinator (`Option.liftPredicate`, Effect's name; 4.1.4 has no
   `Option.fromPredicate`; `Option.filter`, `Option.match`,
   `Result.fromOption`, `Effect.fromOption`, `Boolean.match` imported as
   `Bool`).

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Codex review (ruling 2), through Program with `agreesWithRun`: pin unverified gives `CodexPinUnverified` alone, also where the rules would refuse; pin verified and the login missing gives `CodexLoginMissing` where the rules pass, and the rules' reasons alone where they refuse; a Claude review with the Codex login missing is unchanged. | A Codex review `next` calls allowed that the command fails; the login listed beside a rules refusal. |
| Task review (ruling 3): pin unverified gives `CodexPinUnverified` alone, under a hold too; a hold gives `RestoreHeld` alone; the login missing gives `CodexLoginMissing` where the rest pass; each equal to the command run. | `WorktreeCheckFailed` or `HeldBy` beside `RestoreHeld`. |
| Close's HEAD (ruling 4): in a wrong state, `WrongState` alone with HEAD moved; awaiting close, HEAD moved gives `HeadMoved` with the worktree check failed or skipped; HEAD unreadable gives the command's failure; each equal to the command run. | `next` allowed with the worktree check skipped and HEAD moved. |
| The presumed line (ruling 5), literal in the goldens. | The old wording. |
| *Guard:* every existing `next` verdict test and the dogfood-27 parity tests pass unchanged. | A regression in the log phase. |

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
