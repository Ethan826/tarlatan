# Dogfood-22: the current tree, drift and `tl change`

## Task

Slice D of [the shared session record plan](2026-12-05-shared-session-record-plan.md),
which implements sections 1 ("The current tree"), 2 ("`tl change`"), 3
("Drift") and 7 ("The log format") of
[the design](2026-12-05-shared-session-record-design.md), approved by
the owner on 2026-12-05, and the three test gaps of dogfood-21's review
5 and correction 3 that the owner carried here
([the roadmap](2026-11-24-robustness-roadmap.md), "Carried from
dogfood-21"; ruling 13). Read the design's sections 1, 2, 3, 7 and 8
and its "Adversarial review" (the restrictions, and the independent
review's findings 1, 2 and 8), and the plan's "Global constraints",
"Review Focus" and "Slice D", first; they are inside this worktree.

Today an edit made between steps is recorded nowhere: before a review
it joins the agent's diff, after one it makes `correct` and `close
--finished` refuse with `TreeChanged`. After this task the fold computes
the session's current tree; `implement`, `review`, `correct`, `close
--finished` and, where the tree is defined, `back-up` refuse a worktree
that differs from it (`Drift`) or a current tree never kept
(`CurrentTreeUnknown`); and `tl change --by owner|coordinator --note
<reason>` records an edit as a format-5 `ChangeRecorded`, keeps its tree
on a private ref and publishes its patch. `status` shows both. Until
slice E's accepted set, a change logged after a review still leaves
`correct`, re-review and `close --finished` refused with `TreeChanged`.

This task was reviewed with `tl task review` (run
`task-review.mxb7sa0v-j7w650` on 4ab9f18, 18 findings, 8 major). The
rulings and tests below answer each finding. The owner ruled F18
(ruling 10); the coordinator's calls among the answers (F1 to F5) are
marked, and the design and plan are amended to match ruling 14 (F4).

The code: the fold is `foldSession` (`src/features/session.ts:45-114`),
its end state `src/features/session-state-of.ts:37-55`, its running state
`src/features/session-running.ts:20-24`, a restore's hold release
`released` (`src/features/session-restore-steps.ts:83-93`), the line's
acceptance of a completion `withRetry` and `withBackUp`
(`src/features/session-line.ts:145-190`), the printed facts `OpenSession`
(`src/domain/session-state.ts:101-113`). Batch F puts
`SnapshotKept(KeptAtEnd)` after `Finished` in one append
(`src/program/attempt-batch-f.ts:72`). Kept points are
`src/domain/kept-points.ts`, their refs `src/domain/kept-snapshots.ts:49-93`,
`pointOfRef` `src/features/kept-ref-points.ts:43-76`, `samePoint`
`src/features/kept-trees.ts:104-110`, `keepWith`
`src/program/snapshot-keeping.ts:59-85`. The rules are `rulesFor`
(`src/features/command-rules-matrix.ts:55-199`), `reviewSnapshot`,
`onReviewedTree`, `closeRules` and `snapshotPasses`
(`src/features/command-rules-review.ts:46-117`), `logRefusals`
(`src/features/command-rules-restore.ts:37-63`), `Refusal`
(`src/features/command-refusals.ts:125-151`), `CommandChecks`
(`src/features/command-checks.ts`). Program presumes snapshots in
`handoff-facts.ts:65-86`, `command-start.ts:144-154`, `review.ts:111-112`
and `next-checks.ts:72-77` (all `src/program/`); it takes one in
`takeSnapshot` (`handoff-facts.ts:102-114`) for review, correct and
`close --finished` (`handoff.ts:132-167`); launches check twice in
`checkedLaunch` (`attempt.ts:197-214`); `implement` keeps a new start
tree after admission (`attempt-intent.ts:136-152`); `back-up` admits in
`restore-admission.ts:104-127`. `HandoffGit` is `session-git.ts:120-149`,
built by `handoffGitWith` (`handoff-git.ts:28-48`, eight callers); the
`diff-tree` arguments are `src/runtime/snapshot.ts:57-83`; the raw runner
is `pinnedGitBytesWith` (`src/runtime/git-environment.ts:130`).
The ledgerless constructions are `productionWithoutLedger`
(`src/program/production.ts:148-200`) and `productionAddTaskRuling` with
`exitTarget` (`src/program/task-ruling.ts:133-160`,
`src/program/production-target.ts:194`). The formats are
`src/domain/log-format.ts`, `knownLogVersion`
`src/domain/store-version.ts:129`. The owner's commands parse in
`src/facade/cli-owner-arguments.ts` (219 lines) with `requiredText`
(`src/facade/cli-flags.ts:89-98`) and dispatch in `src/facade/cli.ts`
(245 lines) and `cli-run.ts`. `status` is wrapped by
`ProductionStatusReport` (`src/program/production-status-report.ts:117-133`).

### Input domain

Project logs at format 1 to 5. Open sessions in each state:
`OpenNoAttempt` (with no attempt, and after a back-up to the open),
usable and unusable `AwaitingHandoff` after an implementation, a review
(passed, asked for changes, overruled) and a correction (usable,
rate-limited, crashed), `Rejected`, `Interrupted`, `AttemptIncomplete`,
and a session held by a retry or a back-up. A session with no
`KeptAtOpen` (opened before dogfood-8); a usable attempt with no
`KeptAtEnd`; a completion with no matching request; a legacy session
open when this release lands whose review was handed a tree *R* other
than the fold's current tree *C* (an unlogged edit before the review).
Worktrees holding no edit, a tracked edit, an untracked file that is
not ignored, a deleted tracked file, an executable bit set alone, a
file turned into a link, an edit to an ignored path, more than 50
differing paths, bytes that are not UTF-8. A HEAD moved from the base.
A shared ledger that is busy, corrupt or newer. `--by` and `--note`
values of every shape.

Out of scope (do not build): the accepted-set rule, `ReviewChecked`'s
new meaning, the back-up to an attempt's start and the briefs' changes
(slice E); anything about `tl check`; a drift probe in `status` or
`next`; a `next` suggestion of `tl change`; removing the `Drift` hold
or `Adopted` (`src/features/holds.ts`), which stay unused.

### Owner rulings for this task (do not reopen)

1. **Format 5.** `sessionRecordFormat = 5` in `log-format.ts`,
   `knownLogVersion` 5, a format-5 table with `ChangeRecorded`. A
   `SnapshotKept` needs 5 when its point is `KeptAtChange` and 2
   otherwise (a new value inside an older event, as the close kind
   has). No other event's format changes. An append holding either
   raises a log at 1 to 4 to 5 in its own transaction.
2. **The event** (coordinator's call: one Domain module,
   `src/domain/change-events.ts`). `ChangeRecorded { sessionId, opId,
   by, note, from, to, paths, patchFile, patchDigest }`: `by` one of
   `ChangeAuthors = { Owner: "owner", Coordinator: "coordinator" }`;
   `note` a `ChangeNote` (ruling 9); `from` and `to` revisions; `paths`
   every path in git's order, each `PathChange { path, status }` with
   `status` one of `PathChangeStatuses` (`Added`, `Modified`, `Deleted`,
   `TypeChanged`, `ModeChanged`); `patchFile` a path and `patchDigest` a
   SHA-256. Both vocabularies are `as const` objects under
   `Schema.Literals`, left out of `closedNames` as `SpendDownEndCauses`
   is (coordinator's call, confirmed by the owner on 2026-12-05; see
   Rules for the exception).
3. **The change point** (coordinator's call). `KeptPoint` gains
   `KeptAtChange { opId }`, kept on `refs/tarlatan/<sessionId>/<opId>/change`
   (`KeptRefSegments.Change`) with the session's base as the commit's
   parent and the message `tarlatan: session <sessionId>, op <opId>,
   kept at change`; `pointOfRef` reads it, `samePoint` compares it by
   `opId`, and a change ref no `SnapshotKept` names is an orphan in
   `status`. `close --finished` removes it with the session's refs.
4. **The current tree** (design section 1; coordinator's call:
   `src/features/session-current-tree.ts`, stepped in `openStep`).
   `OpenRunning` gains the tree's source, stepped over the open
   session's events in log order: `SessionOpened` sets it to the open;
   the first `Finished` of an attempt the line accepts (not withdrawn,
   not finished before) whose role is implementer or corrector and whose
   outcome is `usable` sets it to that attempt's end; `ChangeRecorded`
   sets it to its `to`. A review never moves it. A `StepRetried` or
   `BackedUp` the line accepts (F3, coordinator's call) is read before
   the restore step releases the hold: when `heldRestore` holds a
   `RetryRequested` whose `endedOpId` is the `StepRetried`'s, or a
   `BackUpRequested` whose `target` is the `BackedUp`'s (by `sameTarget`),
   the source becomes that request's `tree`; otherwise (no held request,
   another command's, another attempt or target) it becomes unknown,
   never a guess. At the fold's end the open resolves to the session's
   latest `SnapshotKept(KeptAtOpen)` tree and an end to its
   `SnapshotKept(KeptAtEnd)` tree, each none when not kept, and unknown
   to none. `OpenSession` gains `currentTree: Option<Revision>`, that
   value in `OpenNoAttempt` and usable `AwaitingHandoff`, none in every
   other state; Features exports `currentTreeOf(state)`.
5. **The refusals** (coordinator's call: `src/features/command-rules-drift.ts`
   and `command-refusals-drift.ts`). `Drift { current, found, paths,
   pathsBeyond, next }` with the first 50 `PathChange`s in git's order
   and the count beyond, `CurrentTreeUnknown { next }` and
   `NothingChanged { tree }`, joined to `Refusal`. `Drift.next` names
   both remedies: `tl change --by owner|coordinator --note <reason>`, or
   putting the edit back by hand (F4); `CurrentTreeUnknown.next` names
   `tl back-up` and `tl session close --abandoned`. `onCurrentTree`
   judges nothing outside `OpenNoAttempt` and usable `AwaitingHandoff`;
   there it refuses `CurrentTreeUnknown` when `currentTree` is none,
   judges nothing while the snapshot is awaited (ruling 6) or failed the
   raw checks, and refuses `Drift` when the snapshot's tree differs from
   the current tree. It comes last in the rules of `implement` (after a
   new `snapshotPasses`), `review` (after `reviewSnapshot`), `correct`
   and `close --finished` (after `onReviewedTree`).
6. **Admission phases** (F1, F2; coordinator's call). Every command of
   this slice decides in three phases. (1) The log: `requireUnheld`,
   then `requireFromLog`, whose `logRefusals` now returns, for
   `implement`, `review`, `correct`, `close --finished` and `change`,
   `CurrentTreeUnknown` when the command's state rule passes; the
   reasons are then the verdict with every observation passing and the
   owner's real `--attest`. Both run before the settle step, the
   worktree check, HEAD or any other observation. (2) The observations
   without a snapshot: the existing first check. (3) The real snapshot:
   the rules again with it. `CommandChecks.snapshot` becomes
   `SnapshotAwaited | SnapshotObserved { check }`; every presumed
   snapshot (`presumedPassing`, `presumedOnReviewedTree`,
   `presumedChecks`, review's `presumedSnapshot`, `next`'s) is replaced
   by `SnapshotAwaited`, under which `snapshotPasses`, `reviewSnapshot`,
   `onReviewedTree`, `onCurrentTree` and `NothingChanged` judge nothing;
   they judge only an observed snapshot, which phase 3 always passes.
   So a legacy session's `correct` (snapshot *R*, current *C*) is
   refused with `Drift` alone; a change logged after a review refuses
   `correct`, re-review and close with `TreeChanged` alone; an unlogged
   edit after a review gives `TreeChanged` and `Drift`.
7. **Paths** (coordinator's call). `SnapshotCheck` gains `driftPaths:
   ReadonlyArray<PathChange>`. `takeSnapshot` reads them when the
   snapshot passed and differs from `session.currentTree`, with `git
   diff-tree -r -z --no-renames <current> <snapshot>` through the pinned
   text runner (`HandoffGit.pathChanges`), decoded by
   `src/format/raw-diff.ts`: records `:<mode> <mode> <id> <id>
   <letter>` then a NUL-terminated path, ids of 40 or 64 digits; `A`
   `Added`, `D` `Deleted`, `T` `TypeChanged`, `M` with equal ids and
   different modes `ModeChanged`, any other `M` `Modified`; empty output
   is no paths, as for `decodeNameStatus`; any other letter, a header
   without its path, a cut record or output not ending in a NUL fails
   the whole output. A non-zero exit or undecodable output fails the
   command with `ChangedPathsUnread`, nothing kept or appended. Git's
   letters stay in that decoder.
8. **Implement and back-up take a snapshot** (coordinator's call,
   visible, confirmed by the owner on 2026-12-05). `implement`'s plan
   takes the step-2 snapshot through `takeSnapshot` and `keptStart`
   keeps that tree with `keep`, never `takeAndKeep`; a start tree the
   raw checks refuse is refused by `snapshotPasses` in phase 3, before
   admission, so no grant is left orphaned. `ImplementFailure` gains
   `ChangedPathsUnread`. `back-up` checks drift only in `OpenNoAttempt`
   and usable `AwaitingHandoff`, with a known current tree and no
   back-up held (a rerun restores a half-restored worktree): Program
   takes the snapshot after the worktree check and `treeKept` pass, and
   the last rule of its `inTurn` list requires it to pass and refuses
   `Drift`. With the current tree unknown `back-up` is not refused for
   it, though its target still needs a kept tree (`NoKeptTree`). `retry`
   never checks drift.
9. **`tl change`'s arguments** (design section 2). `tl change --by
   owner|coordinator --note <reason>`, a new `RecordChange { by, note }`
   parsed in a new `src/facade/cli-change-arguments.ts`. Each flag
   exactly once; a missing, repeated or unknown flag (`--follow`
   included), another `--by` value or a positional word is a usage
   error, exit 2. `ChangeNote` (Domain) is 1 to 500 code points with at
   least one that is not whitespace and none of U+0000 to U+001F, U+007F,
   U+0085, U+2028 or U+2029, kept as given, surrounding spaces included
   (coordinator's call, confirmed by the owner on 2026-12-05); the CLI
   decodes it, so a bad note is exit 2 with the reason on stderr.
10. **The run** (coordinator's call: `src/program/change.ts`; owner
    ruling F18 on its construction). Domain `LogChange` joins
    `SessionCommand`. Phase 1: `lock`, `heldFor`, a state of
    `OpenNoAttempt` or usable `AwaitingHandoff`, `CurrentTreeUnknown`.
    Phase 2: the startup worktree check (`worktree`) and `headOnBase`
    on the HEAD it read. Phase 3: `snapshotPasses`, then `NothingChanged`
    when the snapshot equals the current tree. No hold, pin, grant,
    settle or waiver. Then: keep the tree at `KeptAtChange`; read the
    patch with `git diff-tree -r -p --binary --no-renames <current>
    <snapshot>` through the pinned raw runner (`ChangeGit.patch`, a new
    builder over `pinnedGitBytesWith`, so `handoffGitWith`'s callers do
    not change), a failure being `ChangePatchUnread { reason }`; publish
    the bytes at `<stateDir>/<sessionId>.<opId>.change.patch` with
    `stateFiles.publish`; append `[SnapshotKept(KeptAtChange),
    ChangeRecorded]` at the position read. A failure after the ref
    (patch read, publish, `PositionMoved`) appends nothing and leaves
    the ref an orphan and any published patch unnamed; a rerun takes a
    fresh `opId`, so it never collides. The command runs without opening
    the shared ledger (F18): its target is settled with `exitTarget`, as
    `task ruling add`'s is, then git's HOME is prepared and the log and
    lock opened as `ledgerlessWith` does; its Program takes a
    `ChangeContext`, the part of `SessionContext` it uses, with no
    ledger.
11. **Output** (F5; coordinator's call). Stdout is exactly
    `ChangeLogged`, a tagged class printed by `printed`: `{ "_tag":
    "ChangeLogged", "opId", "from", "to", "paths": [{ "path", "status"
    }] }`, every path, in that key order. `status` (confirmed by the
    owner on 2026-12-05) shows `report.state.session.currentTree`,
    encoded as `reviewedTree` is, and a new `report.changes`: the open
    session's `ChangeRecorded` in log order, each with `patchIntact`
    (the published file present at its digest, read as `reports`
    reads theirs); empty with no session open. `StateMissing` keeps its
    shape. No snapshot, no drift.
12. **Test evidence as in dogfood-19 to -21.** The implementer writes
    each test before its code but cannot run Vitest: the session's check
    commands are `bun run docs` and `bun run check`. The owner runs the
    full suite after each step (it includes the real-repository git
    tests), and each reviewer judges by reading whether a test fails on
    its counterexample.
13. **The carried test gaps** (owner, 2026-12-05). The launcher tests
    in `test/program/launcher-record-fixtures.ts` count runs of the
    listing Effect, not constructions of it; the inserting-transaction
    and rollback cases for `LauncherRecorded` in
    `test/runtime/project-log-launcher.test.ts` start from format 2 as
    well as 1 and 3, through the trigger; and a test drives `await`'s
    loop through 100,000 rounds over a fake log and process table whose
    counters are bounded (no growing trace), samples the heap after
    `Bun.gc(true)` while the loop is still live near the last round,
    requires growth under 64 MB, then delivers the end record and checks
    the round count and the printed result (F13). The owner runs it
    once against the recursive mutant and records that it fails.
14. **The documents** (F4, coordinator's call). `tl change` has no
    `--follow`. A drift is remedied by `tl change` or by putting the
    edit back by hand. The docs state the quiescence limit (an edit made
    while a step runs joins the agent's end tree, unlogged) and the
    restore limit (an edit in an unusable or rejected state is
    discarded unlogged by an attested `back-up` or `retry`). `back-up`
    is the one drift-checking command an unknown current tree does not
    refuse. The plan's `impl, hand_edit, check` belongs to slice F;
    slice D tests `review` in its place. `KeptAtChange` needs format 5.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A log at 1, 2, 3 and 4 is raised to 5, in two separate batch families: one whose only format-5 member is `ChangeRecorded`, one whose only one is `SnapshotKept(KeptAtChange)`; a trigger (as `test/runtime/project-log-coordinator.test.ts:80` plants one) sees 5 at each insert, and a batch made to fail after its first row leaves rows and header unchanged. One with `KeptAtEnd` alone keeps 2. Reopened through the production reader, a log at 5 reads as 5 and both events decode equal to what was appended. | One event masking the other's classification; raising outside the transaction. |
| Old and new readers on one store (F6): the production reader opens a log at 5 and reads 5; `decideStoreVersion` with a known 4 gives `StoreNewer { found: 5 }`. After the session the coordinator runs `tl status` of the dogfood-21 build (c2beb7d) on an isolated format-5 fixture and records exit 1, empty stdout and `StoreVersionNewer { found: 5, known: 4 }`. | A `knownLogVersion` left at 4. |
| The current tree, generated (F7): the session model of `test/features/session-line-property-run.ts` gains a change action, an end snapshot that may fail, and completions with no matching or a mismatched request, and keeps its own expected tree from ruling 4, not from the fold. Over `Arbitrary.checkEffect` with a fixed seed the fold is compared at every prefix, `currentTree` equal to the model's in `OpenNoAttempt` and usable `AwaitingHandoff` and none elsewhere. Coverage requires: a review whose kept end differs from the tree before it; a back-up whose request tree differs from the last end or change; a retry whose request tree differs from the prior value; a missing end after a known tree; each mismatched completion. | A review moving the tree; a superseded end; a guessed restore tree; a later event masking a bad step. |
| Fixed folds, all trees distinct: a change in `OpenNoAttempt` gives its `to`; no `KeptAtOpen` gives none though the base is a revision; a usable implement with no `KeptAtEnd` gives none; a second `Finished` of an attempt changes nothing; a back-up to the review after a rate-limited correction gives the review's start; a retry gives the retried attempt's start; a `SnapshotTaken` with another tree is ignored; another session's `KeptAtOpen` never counts. | Resolving the open to the base; reading `SnapshotTaken`. |
| Drift per command, through Program (F1, F8): a tracked edit refuses `implement`, `review`, `correct`, re-review and `close --finished` with `Drift` (current, found, paths), the last three also with `TreeChanged`, each with no launch, keep or append. The legacy session (snapshot *R*, current *C*) refuses `correct` with `Drift` alone; `tl change` logs *R*, and `correct` then runs. With the snapshot on the current tree, every command passes, `correct` and close passing both comparisons. 53 paths give the first 50 in git order and `pathsBeyond` 3. | Comparing with the reviewed tree; a presumed snapshot refusing early; truncating silently. |
| Slice D's adversarial example (ruling 14): `implement`, hand edit, `review` is refused with `Drift`; after `tl change`, `review` runs and its start is the change's `to`. After a review, hand edit and `tl change`, `correct`, re-review and `close --finished` are each refused with `TreeChanged` alone, reaching the real snapshot (slice E changes these). | A drift rule satisfied by the reviewed tree; a `TreeChanged` from a presumed tree. |
| `CurrentTreeUnknown`, at the open and at an end separately: `implement` (no `KeptAtOpen`), `review`, `correct`, `close --finished` and `tl change` (no `KeptAtEnd`) are refused with it while the fake worktree check and settle step fail if called; the reasons carry the owner's real `--attest` (`NotAttested` beside it when it is missing). `back-up` to the open runs; to a target with no kept tree it is `NoKeptTree`. | An early check omitted for one command; back-up blocked. |
| `back-up`: from a usable `AwaitingHandoff` and from `OpenNoAttempt` with a known tree, a tracked edit refuses it with `Drift`, restoring nothing; a raw-check failure refuses it with `SnapshotRefused`; a target outside the targets is refused with no admission snapshot taken. After a rate-limited correction, and from `Rejected`, it runs with the edit; a held back-up's rerun takes no admission snapshot. Admission snapshots are counted apart from the restore's own verification. `retry` with an edit runs. | Drift on every back-up; a retry refused (design finding 2). |
| `next` and `requireUnheld` (F1): with a logged change and a current tree distinct from base and reviewed tree, `next`'s verdicts for `review`, `correct` and close take no snapshot and show no `Drift` or `TreeChanged`; a held restore reports `RestoreHeld` alone. | A presumed tree on the base or the reviewed tree. |
| `implement` (F9): a change logged in `OpenNoAttempt`, then `implement` runs; exactly one start snapshot is taken, before admission, and `keep` receives its tree, which is the change's `to`; `takeAndKeep` is not called. A raw-check refusal gives `SnapshotRefused` and no grant. | A second snapshot of unchanged contents. |
| Real repository, one test per kind: through the production git on a scratch repository, an untracked file that is not ignored, a deleted tracked file, `chmod +x` alone and a file replaced by a link give, path and status asserted, `Added`, `Deleted`, `ModeChanged` and `TypeChanged` in `Drift.paths` and in `ChangeRecorded.paths`; content and mode together is `Modified`; an edit to an ignored file is no drift and `tl change` gives `NothingChanged`. | `--name-status`; any mode difference called `ModeChanged`. |
| The raw decoder (F10): several records of mixed letters in order; 40- and 64-digit ids; a path with a tab or newline kept; empty output is none; `R100`, `C`, `U`, a later malformed record, a header with no path, a cut record and a missing final NUL fail the whole output. Through Program, a non-zero exit and undecodable output give `ChangedPathsUnread`, no append and no change ref. | A decoder dropping later records. |
| `tl change` success (F11): after a usable implement, then `review` runs. The single append holds `SnapshotKept(KeptAtChange)` then `ChangeRecorded`, after the ref and the patch. The published bytes equal the output of `git diff-tree -r -p --binary --no-renames <from> <to>` run by the test, with a fixture whose patch text is not UTF-8 and has no NUL (a Latin-1 edit) and a separate binary file whose patch only `--binary` gives; `patchDigest`, `from`, `to` and all 53 paths belong to the same two trees. Stdout equals literal `ChangeLogged` JSON. | The text runner; dropping `--binary`; a digest of other bytes. |
| `tl change` refusals and failures, each asserting the exact reasons and no ref or append unless stated: no session; `AttemptIncomplete`; `Interrupted`; unusable `AwaitingHandoff` and `Rejected` (`WrongState`, design finding 1); a held restore; a moved HEAD (no snapshot taken); a raw-check refusal; no edit (`NothingChanged`, reached after a snapshot). A valid edit reaches the snapshot. A failed patch read, a failed publish and a `PositionMoved` append each leave the ref, append nothing, and a rerun succeeds with a new `opId`. | `NothingChanged` from a presumed snapshot (F2). |
| `tl change` with the shared ledger unavailable (F18): through the facade, a ledger directory that cannot be opened and a ledger stamped newer; the change succeeds and the ledger is untouched. | Building it over `production`. |
| CLI (F12): `change --by owner --note x` and `--note x --by coordinator` parse; a note of 500 supplementary code points and one with surrounding spaces (kept) pass; a missing or repeated `--by` or `--note`, `--by admin`, `--follow`, a positional word, a note that is empty, only spaces, 501 supplementary code points, or holds `\n`, `\r`, a tab, U+007F, U+0085, U+2028 or U+2029 each exit 2 with stdout empty and the reason on stderr; NUL is checked at the facade's argv-array entry. A refused change exits 1, stdout empty. | `requiredText` alone; a UTF-16 length bound. |
| `status`, as printed through the facade against literal JSON: `report.state.session.currentTree`; `report.changes` with two changes of the open session interleaved with another session's records, in order, `patchIntact` false once one patch is altered; empty after close. A recorded change ref is a `KeptAtChange` and an unrecorded one an orphan. | Wrong scoping or order; every change ref an orphan. |
| The ref: a real `KeptAtChange` ref's commit has the base as parent and the exact message; two changes with distinct `opId`s are distinct points; `keptRefName` refuses an unsafe id; `close --finished` deletes the change refs. | Point identity by kind alone. |
| The carried gaps (ruling 13): an Effect built once and run twice fails the exact-one-listing assertions; the format-2 trigger and rollback cases; the live-loop heap probe, which fails on the recursive mutant. | Counting constructions; sampling after return. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above, `src/domain/project-event.ts`,
   `src/domain/retry-events.ts`, `src/features/kept-refs.ts`,
   `src/program/session-open.ts`, `src/program/restore-command-shape.ts`,
   and their tests, `test/features/session-line-*.ts`,
   `test/features/session-model-*.ts` and the `test/runtime/project-log-*`
   tests.
3. Test-first (ruling 12). Run `bun run docs` and `bun run check`. Put
   new cases in focused test files; the 250-line limit applies to tests
   too. Budget for splits (F16): `attempt.ts` is 249 lines, `cli.ts` 245,
   `correct.ts` 244 and `test/program/session-harness-build.ts` 250.
4. Documentation: the Domain README (the event, its vocabularies, the
   change point, format 5), the Format README (the raw decoder), the
   Features README (the current tree, the phases, `onCurrentTree`), the
   Program README (where each command snapshots, `tl change`'s run and
   construction, the patch file), the Runtime README (the `diff-tree`
   arguments), `src/facade/README.md` (the command, its output and exit
   codes, the note's rules, `status`'s fields, a log moving to 5 on the
   first `tl change`), `docs/how-it-works.md` (hand edits, both remedies,
   and ruling 14's two limits), and the CHANGELOG under "Unreleased". The
   coordinator runs `bun run comments` after the session.

### Rules

- The vocabulary exception (F17): `AGENTS.md` asks a new vocabulary to
  join `closedNames`; the owner ruled on 2026-12-05 (ruling 2) that
  `ChangeAuthors` and `PathChangeStatuses` do not, as
  `SpendDownEndCauses` does not. Follow ruling 2; change no lint list.
- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected (F14, F15, F16):
  the encoded-event golden fixture (`test/domain/events-encoding.test.ts`)
  and the format classification test
  (`test/domain/store-version-format.test.ts`) gain the two events; the
  hold inventory (`test/features/holds-property.test.ts`) lists
  `ChangeRecorded` as hold-neutral; `test/domain/store-version.test.ts`
  expects 5, moves 4 to older-readable and its first unsupported version
  to 6; the tests stamping `knownLogVersion + 1` expect 6
  (`project-log-version.test.ts:61`, `state-read-files-format.test.ts:81`,
  `state-read-files-format-refusals.test.ts:81`, and
  `project-log-raise.test.ts:103-115`, under `test/runtime/`);
  `project-log-version.test.ts:81`'s current-log control is seeded with
  a format-5 event, and a format-4 older-readable case is kept; the
  shared fixtures (`test/features/command-fixtures.ts:92`) gain
  `KeptAtOpen` and `KeptAtEnd` so allowed cases keep a current tree;
  `test/features/command-rules.test.ts:136` reads `SnapshotAwaited`;
  `test/program/attempt-protocol.test.ts:52` expects `keep` at
  implement's start; `test/program/attempt-brief.test.ts:108` compares
  the git trace before and after the refused command; exact `TreeChanged`
  assertions after unlogged edits (`test/program/handoff-refusals-writes.test.ts:34`)
  gain `Drift`; `test/program/back-up-repository-restore.test.ts:124`
  first asserts `Drift`, then logs the edit with `tl change`, then keeps
  its review-start restore check; `pointLabel`
  (`test/program/kept-snapshots-fixtures.ts:65`) gains `KeptAtChange`;
  `implement`'s refused start in `test/program/kept-snapshots-refused.test.ts`;
  every presumed-snapshot literal; `status`'s whole-report tests.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI. No
  process-gate entry is needed: `diff-tree` runs through `git.ts`'s
  existing runners, and the gate names modules, not git subcommands.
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
