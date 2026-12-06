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
`correct` and `close --finished` refused with `TreeChanged`.

The code: the fold is `foldSession` (`src/features/session.ts:45-114`),
its open-session start at `:64-83`, its end state in
`src/features/session-state-of.ts:37-55`, its running state in
`src/features/session-running.ts:20-24`, the facts it prints in
`OpenSession` (`src/domain/session-state.ts:101-113`, printed encoded by
`status`); usability is `usable` (`src/features/step-outcome.ts:157`).
Batch F puts `SnapshotKept(KeptAtEnd)` after `Finished` in one append
(`src/program/attempt-batch-f.ts:72`); `session open` appends
`SnapshotKept(KeptAtOpen)` after `SessionOpened`. The kept points are
`src/domain/kept-points.ts` (`KeptPoint`, `KeptRefSegments`), their refs
and messages `src/domain/kept-snapshots.ts:49-93`, the reading of a ref
name `src/features/kept-ref-points.ts:43-76`, the point comparison
`samePoint` (`src/features/kept-trees.ts:104-110`); a tree is kept by
`keepWith` (`src/program/snapshot-keeping.ts:59-85`) through the
keeper's `keep` (`src/program/snapshot-keeper.ts:68-72`). The rules are
`rulesFor` (`src/features/command-rules-matrix.ts:55-199`; launches at
`:101-130`, back-up at `:190-196`), `reviewSnapshot`, `onReviewedTree`
and `closeRules` (`src/features/command-rules-review.ts:46-66, 96-117`),
`logRefusals` (`src/features/command-rules-restore.ts:37-63`) and the
`Refusal` union (`src/features/command-refusals.ts:125-151`);
`CommandChecks` and `SnapshotCheck` are `src/features/command-checks.ts`.
Program presumes snapshots in `presumedPassing` and
`presumedOnReviewedTree` (`src/program/handoff-facts.ts:65-86`),
`presumedChecks` (`src/program/command-start.ts:144-154`), review's
`presumedSnapshot` (`src/program/review.ts:111-112`) and `next`'s
`presumedSnapshotOf` (`src/program/next-checks.ts:72-77`); it takes the
step-2 snapshot in `takeSnapshot` (`handoff-facts.ts:102-114`), called by
review and correct (`review.ts:125-126`, `src/program/correct.ts:149-150`)
and by `close --finished` (`src/program/handoff.ts:132-167`); `implement`
takes none (`src/program/implement.ts:95-96`) and keeps a new one after
admission (`keptStart`, `src/program/attempt-intent.ts:136-152`);
`back-up` takes none (`src/program/restore-admission.ts:104-127`);
`checkedLaunch` (`src/program/attempt.ts:197-214`, a 249-line module)
runs the launch's two rule checks. The handoff's git is `HandoffGit`
(`src/program/session-git.ts:120-149`), built by `handoffGitWith`
(`src/program/handoff-git.ts:28-48`) and wired in
`src/program/production-capabilities.ts:135`; its `diff-tree` arguments
are `treeListingArgs` (`src/runtime/snapshot.ts:57-83`), decoded by
`src/format/name-status.ts` (status letters only, no modes). The raw
runner is `pinnedGitBytesWith` (`src/runtime/git-environment.ts:130`),
which the task review already uses. `ChangedPathsUnread` is
`src/program/session-errors.ts:165-177`. State files publish through
`stateFiles.publish` (`src/runtime/state-files.ts:35-38`). The formats
are `src/domain/log-format.ts` (`formatNeeded` `:59-66`, the format-2
table with `SnapshotKept` `:186-202`, the format-4 table `:146-149`),
`knownLogVersion` is `src/domain/store-version.ts:129`. The owner's
commands parse in `src/facade/cli-owner-arguments.ts:33-55` (219
lines), with `requiredText` (`src/facade/cli-flags.ts:89-98`), run in
`src/facade/cli-run.ts:56-57, 112-131`, and are listed in
`src/facade/cli-commands.ts` (227 lines) and the header of
`src/facade/cli-arguments.ts`. `status` builds its record fields in
`src/program/status-fields.ts:126-155` over the schema in
`src/program/status-report.ts:96-131`.

### Input domain

Project logs at format 1 to 5. Open sessions in each state:
`OpenNoAttempt` (with no attempt, and after a back-up to the open),
usable and unusable `AwaitingHandoff` after an implementation, a review
(passed, asked for changes, overruled) and a correction (usable,
rate-limited, crashed), `Rejected`, `Interrupted`, `AttemptIncomplete`,
and a session held by a retry or a back-up. A session with no
`KeptAtOpen` (opened before dogfood-8); a usable attempt with no
`KeptAtEnd`; a session open when this release lands whose review was
handed a tree other than the fold's current tree (an unlogged edit
before it): its next `correct` is refused with `Drift`, and `tl change`
logs the edit. Worktrees holding no edit, a tracked edit, an untracked
file that is not ignored, a deleted tracked file, an executable bit set
alone, a file turned into a link, an edit to an ignored path, more than
50 differing paths. A HEAD moved from the base. `--by` and `--note`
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
   `src/domain/change-events.ts`, since all its parts are new).
   `ChangeRecorded { sessionId, opId, by, note, from, to, paths,
   patchFile, patchDigest }`: `by` one of `ChangeAuthors = { Owner:
   "owner", Coordinator: "coordinator" }`; `note` a `ChangeNote`
   (ruling 9); `from` and `to` revisions; `paths` every path in git's
   order, each `PathChange { path, status }` with `status` one of
   `PathChangeStatuses` (`Added`, `Modified`, `Deleted`, `TypeChanged`,
   `ModeChanged`); `patchFile` a path and `patchDigest` a SHA-256. Both
   vocabularies are `as const` objects under `Schema.Literals`, left
   out of `closedNames` as `SpendDownEndCauses` is: its value `"owner"`
   would fail `src/domain/ledger-rows.ts` if listed (coordinator's call,
   confirmed by the owner on 2026-12-05; the session changes no lint list).
3. **The change point** (coordinator's call). `KeptPoint` gains
   `KeptAtChange { opId }`, kept on `refs/tarlatan/<sessionId>/<opId>/change`
   (`KeptRefSegments.Change`), with the commit message `tarlatan:
   session <sessionId>, op <opId>, kept at change`; `pointOfRef` reads
   it, `samePoint` compares it, and a change ref no `SnapshotKept` names
   is an orphan in `status`, as an attempt's is. `close --finished`
   removes it with the session's other refs.
4. **The current tree** (design section 1; coordinator's call:
   `src/features/session-current-tree.ts`, stepped beside the line in
   `openStep`, since `session-line.ts` is 223 lines). `OpenRunning`
   gains the tree's source, stepped over the open session's events in
   log order: `SessionOpened` sets it to the open; the first `Finished`
   of an attempt the line accepts (not withdrawn, not finished before)
   whose role is implementer or corrector and whose outcome is
   `usable` sets it to that attempt's end; `ChangeRecorded` sets it to
   its `to`; a `StepRetried` or `BackedUp` the line accepts sets it to
   the `tree` of the request it completes. A review never moves it. At
   the fold's end the open resolves to the session's latest
   `SnapshotKept(KeptAtOpen)` tree and an end to its
   `SnapshotKept(KeptAtEnd)` tree, each none when not kept. `OpenSession`
   gains `currentTree: Option<Revision>`, that value in `OpenNoAttempt`
   and usable `AwaitingHandoff`, none in every other state. Features
   exports `currentTreeOf(state)` for Program.
5. **The rules** (coordinator's call: `src/features/command-rules-drift.ts`
   and `command-refusals-drift.ts`). New refusals: `Drift { current,
   found, paths, pathsBeyond, next }` with at most 50 `PathChange`s and
   the count beyond, `CurrentTreeUnknown { next }` and `NothingChanged
   { tree }`, joined to `Refusal`; `next` is fixed text naming `tl change
   --by owner|coordinator --note <reason>` for `Drift`, and `tl back-up`
   and `tl session close --abandoned` for `CurrentTreeUnknown` (the
   design's "naming", as `AwaitLauncherGone` carries `next`).
   `onCurrentTree` judges nothing outside `OpenNoAttempt` and usable
   `AwaitingHandoff`; there it refuses `CurrentTreeUnknown` when
   `currentTree` is none, nothing when the snapshot is none or failed
   the raw checks (another rule refuses that), and `Drift` when the
   snapshot's tree differs from the current tree. Order, last in each
   list: `implement` gains `snapshotPasses` (exported from
   `command-rules-review.ts`) then `onCurrentTree` after `launch`;
   `review` after `reviewSnapshot`; `correct` after `onReviewedTree`;
   `close --finished` after `onReviewedTree`. So a hand edit after a
   review refuses `correct` and `close --finished` with `TreeChanged` and
   `Drift` together.
6. **The log decides first** (coordinator's call, after `logRefusals`).
   `CurrentTreeUnknown` needs only the log, so `logRefusals` returns it
   for `implement`, `review`, `correct`, `close --finished` and `change`
   when the command's state rule passes; each of them calls
   `requireFromLog` right after `requireUnheld`, with presumed checks
   carrying the owner's real `--attest`, so a worktree check or a
   settle step that fails to run never hides it.
7. **Snapshots and paths** (coordinator's call). `SnapshotCheck` gains
   `driftPaths: ReadonlyArray<PathChange>`. Every presumed snapshot is on
   the current tree when the state defines one (else as today) with no
   paths: `presumedPassing`, `presumedOnReviewedTree`, `presumedChecks`
   and `next`'s, so a first check and `next` never report drift.
   `takeSnapshot` reads the paths when the snapshot passed and differs
   from `session.currentTree`, with `git diff-tree -r -z --no-renames
   <current> <snapshot>` through the pinned text runner, decoded by a
   new Format decoder of git's raw output (`src/format/raw-diff.ts`):
   `A` is `Added`, `D` `Deleted`, `T` `TypeChanged`, `M` with equal blob
   ids and different modes `ModeChanged`, any other `M` `Modified`;
   any other letter, a short record or output not ending in a NUL is
   undecodable. A non-zero exit or undecodable output fails the command
   with `ChangedPathsUnread`, nothing appended. Git's letters stay in
   that decoder.
8. **Implement and back-up take a snapshot** (coordinator's call,
   visible, confirmed by the owner on 2026-12-05). `implement`'s plan takes the
   step-2 snapshot through `takeSnapshot`, its facts presume one on the
   current tree, and `keptStart` keeps that tree, as for review and
   correct. A start tree the raw checks refuse is now refused by
   `snapshotPasses` before admission, so no grant is left orphaned.
   `back-up` checks drift only in `OpenNoAttempt` and usable
   `AwaitingHandoff`, with a known current tree and no back-up held
   (a rerun restores a half-restored worktree): its checks presume a
   snapshot on the current tree, Program takes the real one after the
   worktree check and `treeKept`, and the last rule of its `inTurn`
   list requires it to pass and refuses `Drift`. With the current tree
   unknown `back-up` is not refused, since it is the way out the
   design names. `retry` never checks drift.
9. **`tl change`** (design section 2). `tl change --by owner|coordinator
   --note <reason>`, a new `RecordChange { by, note }` in
   `cli-commands.ts`, parsed in a new `src/facade/cli-change-arguments.ts`;
   no `--follow` (the design's synopsis lists it; the plan's does not and
   the command launches nothing). Each flag exactly once; a missing,
   repeated or unknown flag, another `--by` value or a positional word
   is a usage error, exit 2. `ChangeNote` (Domain) is 1 to 500 code
   points with at least one that is not whitespace and none of U+0000 to
   U+001F (tab, line feed, carriage return and NUL among them), U+007F,
   U+0085, U+2028 or U+2029, kept as given (coordinator's call,
   confirmed by the owner on 2026-12-05); the CLI decodes it, so a bad note is exit 2.
10. **The run** (coordinator's call: `src/program/change.ts`). Domain
    `LogChange` joins `SessionCommand`. Rules: `lock`, `heldFor`, a state
    of `OpenNoAttempt` or usable `AwaitingHandoff`, `CurrentTreeUnknown`,
    `worktree`, `headOnBase`, `snapshotPasses`, then `NothingChanged`
    when the snapshot equals the current tree; no hold, pin, grant,
    settle or waiver. Under the lock: read and fold; `requireUnheld` and
    `requireFromLog`; the startup worktree check, whose HEAD
    `headOnBase` reads; the rules; `takeSnapshot` (paths included);
    the rules again; keep the tree at `KeptAtChange` with the base as
    parent; read the patch with `git diff-tree -r -p --binary
    --no-renames <current> <snapshot>` through the pinned raw runner
    (`HandoffGit.patch`; plumbing ignores `diff.external` and textconv),
    a failure being `ChangePatchUnread { reason }`; publish its bytes at
    `<stateDir>/<sessionId>.<opId>.change.patch` with `stateFiles.publish`;
    append `[SnapshotKept(KeptAtChange), ChangeRecorded]` at the position
    read. `handoffGitWith` takes the raw starter too. Stdout is
    `ChangeLogged { opId, from, to, paths }`, a tagged class printed as
    `AttemptRecorded` is.
11. **Status** (coordinator's call, confirmed by the owner on 2026-12-05). The
    current tree is `state.session.currentTree`, beside `reviewedTree`.
    A new top-level `changes` lists the open session's `ChangeRecorded`
    in log order, each with `patchIntact` (the published file present
    at its digest, read as `reports` reads theirs); empty with no session
    open. No snapshot, no drift.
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
    well as 1 and 3; and a test drives `await`'s loop through 100,000
    rounds over a fake log and process table with no delay, and passes
    with no stack overflow and heap growth under 64 MB after
    `Bun.gc(true)` (correction 3's `Effect.flatMap` chaining).

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A log at 1, 2, 3 and 4 is raised to 5 by a batch holding `ChangeRecorded`, visible inside the inserting transaction; a batch made to fail after its first row (a trigger, as `test/runtime/project-log-coordinator.test.ts` plants one) leaves rows and version unchanged. A batch holding only `SnapshotKept(KeptAtChange)` needs 5, one with `KeptAtEnd` 2. Reopened through the production reader, both events decode equal to what was appended. | Raising outside the transaction; `SnapshotKept` always 2. |
| The dogfood-21 build refuses a log at 5: `decideStoreVersion` with a known version of 4 gives `StoreNewer { found: 5 }`, as `project-log-coordinator.test.ts` checks a known 3 against 4. After the session the coordinator runs `tl status` of the dogfood-21 build (c2beb7d) on a log at 5 and records the refusal. | A `knownLogVersion` left at 4. |
| The current tree, generated (ruling 4): the session model of `test/features/session-line-property-run.ts` gains a change action and an end snapshot that may fail, and tracks its own expected current tree, written in the test from ruling 4's table and not from the fold; over sequences from `Arbitrary.checkEffect` with a fixed seed, `currentTree` equals the model's in `OpenNoAttempt` and usable `AwaitingHandoff` and is none elsewhere. The run's coverage includes each source and a failed end. | A review moving the tree; a superseded attempt's end; a defined tree in `Rejected`. |
| Fixed folds: a change in `OpenNoAttempt` gives its `to`; a usable implement whose `KeptAtEnd` is missing gives none; a rate-limited correction then a back-up to the review gives the review's start; a retry gives the retried attempt's start; another session's `KeptAtOpen` never counts. | Resolving the open by any session's ref; reading `SnapshotTaken`. |
| Drift, per command, from the fold and the rules: a tracked edit (snapshot tree unlike the current tree, with paths) refuses `implement`, `review`, `correct` and `close --finished` with `Drift` naming the current tree, the found tree and the paths; `correct` and `close` also with `TreeChanged`. Each passes with the snapshot on the current tree. 53 paths give 50 and `pathsBeyond` 3. | Comparing with the base or the reviewed tree; truncating silently. |
| The adversarial example for slice D: `implement`, hand edit, `review` is refused with `Drift`; after `tl change`, `review` runs and its start is the change's `to`. `review_changes`, hand edit, `tl change`, `correct` is refused with `TreeChanged` alone (slice E changes this test). | A drift rule satisfied by the reviewed tree. |
| `CurrentTreeUnknown`: after a usable implement with no `KeptAtEnd`, `review` and `tl change` are refused with it, before the worktree check: a worktree check that fails to run still reports it. `back-up` to the open runs. | `tl change` logging the whole step (finding 8); back-up blocked. |
| `back-up`: from a usable `AwaitingHandoff` with a tracked edit it is refused with `Drift` and restores nothing; after a rate-limited correction with the same edit, and from `Rejected`, it runs; a held back-up's rerun takes no drift check. `retry` of an interrupted correction with an edit runs. | Drift on every back-up; a retry refused (finding 2). |
| The presumed checks: `requireUnheld` while a restore holds the session reports `RestoreHeld` and no `Drift`; `next`'s verdict for `review` with a logged change shows no refusal. | A presumed tree on the base or the reviewed tree. |
| `implement`: a change logged in `OpenNoAttempt`, then `implement` runs and its `KeptAtStart` is the change's `to`; a start snapshot the raw checks refuse is refused with `SnapshotRefused` before admission (no grant). | Keeping a second snapshot; drift against `KeptAtOpen`. |
| Real repository, one test per kind (Review Focus): through the production `handoffGitWith` on a scratch repository, an added untracked file that is not ignored, a deleted tracked file, `chmod +x` alone and a file replaced by a link give `Added`, `Deleted`, `ModeChanged` and `TypeChanged` in `Drift.paths` and in `ChangeRecorded.paths`; a content and mode change is `Modified`; an edit to an ignored file is no drift. | `--name-status`, which shows a mode change as `M`. |
| The raw decoder: each letter, `M` with equal and unequal blob ids, a path with a tab or newline kept, and `R100`, `U`, a cut record and a missing final NUL refused. | Accepting renames; a shorter list. |
| `tl change` happy paths: after a usable implement, then `review` runs; the single append holds `SnapshotKept(KeptAtChange)` then `ChangeRecorded`, the ref is written before the append and the patch published before it; the published bytes equal `git diff-tree -p` of the two trees, a non-UTF-8 file's bytes included, and their SHA-256 is `patchDigest`; stdout is exactly `ChangeLogged`'s JSON. | Two appends; the text runner; a digest of other bytes. |
| `tl change` refusals, each appending nothing and writing no ref: no session; `AttemptIncomplete`; `Interrupted`; an unusable `AwaitingHandoff` and `Rejected` (`WrongState`, finding 1); a held restore (`RestoreHeld`); a moved HEAD (`HeadMoved`); a snapshot the raw checks refuse; no edit (`NothingChanged`). A failed patch read leaves the ref, appends nothing and fails with `ChangePatchUnread`. | Logging an unusable attempt's work. |
| CLI: `change --by owner --note x` and `--note x --by coordinator` parse; a missing or repeated `--by` or `--note`, `--by admin`, `--follow`, a positional word, a note that is empty, only spaces, 501 code points, or holds `\n`, `\r`, a tab, NUL or U+2028 each exit 2 with stdout empty; 500 code points and a non-ASCII note pass. Through the facade a refused change exits 1, stdout empty. | `requiredText` alone, which accepts a newline. |
| `status`: `state.session.currentTree` and `changes` with `patchIntact`, false once the patch file is altered; an orphan change ref is listed; asserted on the printed JSON through the facade against literal JSON. | A `changes` dropped from the schema. |
| The carried gaps (ruling 13): an Effect built once and run twice fails the exact-one-listing assertions; the format-2 cases pass; the 100,000-round loop passes. | Counting constructions; the loop rebuilt with `return yield*` (the stack growth correction 3 fixed). |
| `pointOfRef` reads `<sid>/<op>/change` as `KeptAtChange`; `keptRefName` refuses an unsafe id; `close --finished` leaves no change ref. | A change ref listed as no point. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above, `src/domain/project-event.ts`,
   `src/domain/retry-events.ts`, `src/features/session-line.ts`,
   `src/features/kept-refs.ts`, `src/program/session-open.ts`,
   `src/program/restore-command-shape.ts`, and their tests,
   `test/features/session-line-*.ts`, `test/features/session-model-*.ts`,
   `test/runtime/project-log-levels.test.ts` and
   `test/runtime/project-log-coordinator.test.ts`.
3. Test-first (ruling 12). Run `bun run docs` and `bun run check`. Put
   new cases in focused test files; the 250-line limit applies to tests
   too.
4. Documentation: the Domain README (the event, its vocabularies, the
   change point, format 5), the Format README (the raw decoder), the
   Features README (the current tree, `onCurrentTree`, `logRefusals`),
   the Program README (where each command snapshots, `tl change`'s run,
   the patch file), the Runtime README (the new `diff-tree` arguments),
   `src/facade/README.md` (the command, its output and exit codes, the
   note's rules, `status`'s fields, a log moving to 5 on the first `tl
   change`), `docs/how-it-works.md` (hand edits between steps, and the
   limit that an edit made in an unusable or rejected state is discarded
   unlogged by `back-up` or `retry`, both attested), and the CHANGELOG
   under "Unreleased". The coordinator runs `bun run comments` after
   the session.

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: the encoded-event
  golden fixture (`test/domain/events-encoding.test.ts`) gains
  `ChangeRecorded` and a `KeptAtChange` `SnapshotKept`; the format
  classification test (`test/domain/store-version-format.test.ts`)
  classifies them; the hold inventory (`test/features/holds-property.test.ts`)
  lists `ChangeRecorded` as hold-neutral; `test/domain/store-version.test.ts:54`
  expects 5 and its first unsupported version becomes 6; the three tests
  that stamp `knownLogVersion + 1` expect `{ found: 6, known: 5 }`
  (`test/runtime/project-log-version.test.ts:61`,
  `test/runtime/state-read-files-format.test.ts:81`,
  `test/runtime/state-read-files-format-refusals.test.ts:81`); every
  `SnapshotCheck` literal gains `driftPaths`; fakes of `HandoffGit`
  gain the new members; `implement`'s refused start snapshot in
  `test/program/kept-snapshots-refused.test.ts` (ruling 8); `status`'s
  whole-report tests gain `changes` and `currentTree`.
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
