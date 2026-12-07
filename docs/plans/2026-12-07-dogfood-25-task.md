# Dogfood-25: the accepted set, the back-up to a step's start, logged changes shown

## Task

Slice E of [the shared session record plan](2026-12-05-shared-session-record-plan.md)
(renumbered from dogfood-23 by the owner on 2026-12-06), which builds
section 5 of [the design](2026-12-05-shared-session-record-design.md)
(approved by the owner on 2026-12-05) apart from the check gates, and
the post-review changes of its section 6; dogfood-24's four findings the
owner carried here and the scoped brief's rulings line ([the
roadmap](2026-11-24-robustness-roadmap.md), "Carried from dogfood-24");
and two small roadmap candidates ("The editing profile cannot search",
"A Codex usage-limit stop recorded as Unclassified"). Read the design's
sections 1, 2, 5, 6 and 9 and its "Adversarial review" (above all C6,
C9 and the oracle), the plan's "Global constraints", "Review Focus" and
"Slice E", and dogfood-22's and dogfood-24's tasks
([2026-12-05-dogfood-22-task.md](2026-12-05-dogfood-22-task.md),
[2026-12-07-dogfood-24-task.md](2026-12-07-dogfood-24-task.md)) for the
slices this one builds on; they are inside this worktree.

Today `correct`, `close --finished` and the re-review after a partial
overrule need the snapshot to equal the reviewed tree (`onReviewedTree`,
`src/features/command-rules-review.ts:55`), so a change logged with `tl
change` after a review strands the session with `TreeChanged`
(dogfood-22 left it so, and dogfood-24 ruling 16 kept it). After this
task they need the current tree to be in the **accepted set**: the
reviewed tree *R* and, for each post-review change whose `from` is in
the set, its `to`. A back-up to the step before the last attempt
restores that attempt's start, so a change logged before a rate-limited
correction survives the documented way out. The review and correction
briefs show the logged changes, and `close --finished` prints them.

The code this slice changes: `reviewSnapshot`, `onReviewedTree`,
`sameTree` and `closeRules` (`src/features/command-rules-review.ts`, 158
lines) and the matrix that names them
(`src/features/command-rules-matrix.ts:46`, `:138`); the session's
`reviewedTree` (`src/features/session-state-of.ts:47`, from
`reviewedTreeOf`, `src/features/session-line-reviewed.ts:24`) and its
`currentTree` (`src/features/session-current-tree.ts`, 230 lines, which
already folds `ChangeRecorded`); `ReviewChecked`
(`src/domain/session-events.ts:96`), appended by `correct`'s batch I and
the re-review's; the back-up's kept tree (`restoredPointOf` and
`backUpKept`, `src/features/kept-trees.ts`, and `src/program/back-up.ts`)
and status's rate-limited target (`src/features/rate-limited.ts`); the
briefs (`src/format/brief.ts`, 232 lines, and
`src/format/brief-since.ts`); close (`src/program/handoff.ts`, printed
by `src/facade/cli-run.ts:118` as `SessionClosed`). `ChangeRecorded` is
`src/domain/change-events.ts:117` (`by`, `note`, `from`, `to`, `paths`,
`patchFile`, `patchDigest`). The re-review's schedule is
`src/features/review-schedule.ts`; `next`'s verdict comes from the same
rules (`src/features/README.md`, the three phases). Codex's stream is
read by `src/format/codex.ts` and classified in
`src/program/client-output.ts:80`; the editing profile's allowed
commands are `allowedCommands` in `src/format/claude-settings.ts:111`.

This task has not been reviewed yet; `tl task review` runs on it next.

### Input domain

Sessions in every state with any number of `ChangeRecorded`s at any
point: before the first review, after a passing or change-asking review,
after an overrule, after a correction, across a retry or a back-up;
changes that chain (`from` the previous `to`), that revert (a `to` equal
to an earlier tree), that start from a tree outside the accepted set
(only by a hand-built log, C6), and changes whose patch is empty, small,
or past 400 lines. Back-ups to every target kind (the open, a review, an
implement or correct end) after usable, unusable and rate-limited last
attempts, with and without a change logged before that attempt. Sessions
opened before this release, including dogfood-24's with
`PolicyRecorded`. Codex streams that end in a usage-limit `error` and
`turn.failed`, in another `turn.failed`, or in `turn.completed`.

Out of scope (do not build): `tl check` and its events (slice F); the
check gates, "Checks on this tree" and `next`'s `tl check` line (slice
G); a change as a back-up target of its own (design section 5); a Codex
editing profile; Codex window pacing or quota holds from a Codex
`RateLimited`.

### Proposed rulings (for the owner; the task review may revise them)

1. **`onAcceptedTree`** (design section 5) replaces `onReviewedTree` in
   `correct`, `close --finished` and `reviewSnapshot`'s re-review branch.
   *R* is the session's `reviewedTree`; the post-review changes are the
   `ChangeRecorded`s appended after that review's `Intended`, in log
   order, on any line (the rule is about trees, not positions); the set
   is built in one pass in log order. It refuses with `TreeChanged {
   reviewed, current }` as today when the observed snapshot's tree is
   not in the set, and keeps today's `SnapshotRefused` and awaited
   behavior. The accepted set is a computed field of `OpenSession`
   (`acceptedTrees`), never stored. `onReviewedTree` is deleted, not
   kept beside it.
2. **`ReviewChecked`** keeps its fields and meaning when the snapshot
   equals *R*. When it does not (post-review changes), it gains an
   optional `changes: ReadonlyArray<OpId>` naming the post-review
   changes, in log order, and its `currentTree` is the snapshot; a
   `ReviewChecked` with `changes` needs format 5 (`formatNeeded`, as
   `SnapshotKept(KeptAtChange)`). Coordinator's call between the
   design's two options; a sibling event would duplicate four fields.
3. **The re-review after a partial overrule** (dogfood-24 ruling 16,
   superseded here) runs after a logged change: its batch's
   `ReviewChecked` is ruling 2's, and design rule 5's since-last diff
   holds only logged changes. `next` judges it by the same rule
   (dogfood-24 F1).
4. **The back-up to the step before the last attempt** restores that
   attempt's `SnapshotKept(KeptAtStart)` when the target is the last
   attempt's parent on the current line (the target `rateLimitedAt`
   names today); any other target restores its own tree as today. With
   no change logged the trees are equal and nothing visible changes.
   With no `KeptAtStart` for that attempt (a session from v0.1.x), it
   restores the target's own tree, as today. `BackedUp` records the tree
   restored; status's `rateLimited.target` is unchanged.
5. **Briefs** (design section 6). The review brief gains "Logged changes
   since the last review" (since open for a first review), the
   correction brief "Changes logged since the review": per change in log
   order, `by`, `note`, the paths with their status, and the patch
   inline in a fenced block when it has at most 400 lines (named
   constant), else the paths and "patch in the session record:
   `<patchFile>`". No section when there is no change. Program reads
   each patch file (`patchDigest` checked; a mismatch or an unreadable
   file stops the command before batch I, as `FindingsFileUnreadable`
   does) and passes the text in; Format reads no file.
6. **Close's output.** `close --finished` prints the `SessionClosed`
   encoding with one more key, `postReviewChanges`: per change, `opId`,
   `by`, `note`, `paths` and `patchDigest` (empty list when none).
   Additive; stdout still holds one JSON document. Owner to confirm the
   shape.
7. **Status** (design section 6) gains
   `report.state.session.postReviewChanges` with the same per-change
   fields. The plan's slice E left it out; the design lists it. Owner to
   confirm it belongs here.
8. **Carried from dogfood-24** (the roadmap's four): F1 as ruling 3,
   with tests that `next` agrees with the command for the re-review
   after a logged change and that an owed gate review still runs after a
   logged change; F2, `session open --gate-reviewer gpt` through `main`:
   exit 2, empty stdout, stderr naming the flag and the value; F3,
   `test/program/recorded-policy.test.ts` asserts the whole
   `report.state.session` from `status`; F4,
   `docs/how-it-works.md`'s plain-map sentence says it holds for reviews
   that follow the plain schedule (a Claude departure under `reviewer:
   codex` is not a gate review).
9. **The scoped brief's rulings line.** The since-last brief
   (`src/format/brief-since.ts`) also tells the reviewer to report every
   owner or coordinator ruling it was given that the tree does not yet
   satisfy, as a finding, beside checking the last correction's
   findings.
10. **`rg` in the editing profile** (roadmap candidate). `rg`, bare and
    with arguments, joins `allowedCommands`; the implement and correct
    briefs gain the review brief's "Searching" section. The sandbox
    still confines reads to the worktree.
11. **Codex's usage limit is `RateLimited`** (roadmap candidate). A
    Codex `error` or `turn.failed` whose message holds "hit your usage
    limit" classifies as `RateLimited { windows: [] }` (the event names
    no window), not `Unclassified`; any other failure keeps today's
    class. The fixture is `test/fixtures/clients/codex-usage-limit.jsonl`
    (dogfood-23 review 6's stream, trimmed to its envelope and its two
    failure events). `retry` then admits the attempt as it does Claude's.
12. **Test-first, within the sandbox; prose** (as dogfood-24 ruling 11).
    Write each fact's test before its code; you cannot run the suite,
    which the coordinator runs outside the sandbox after each step and
    returns as rulings. In the handoff, mark each new test as new
    behavior or regression guard. Write prose to `AGENTS.md`'s writing
    rules and pass `bun run prose`.
13. **Verification** (as dogfood-24 ruling 12). After implement the
    coordinator runs the full suite outside the sandbox and the
    new-behavior tests against the base revision to confirm each fails
    there, reporting both as rulings.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The adversarial examples, through Program with real snapshots: `review_pass, hand_edit, change, close --finished` passes (check gates are slice G's); `review_pass, back-up to the review, close` passes; `review_changes, overrule, hand_edit, change, re-review` passes; `review_changes, change, correct` passes and its `ReviewChecked` names the change. | Today's equality. |
| P6 (C9), through Program: `review_changes, hand_edit, change, correct (rate-limited), back-up to the review` restores the correction's start, which holds the change; the next `correct` runs. | Restoring *R*. |
| C9's property test: over generated sequences (reviews, changes, corrections usable, unusable and rate-limited, back-ups to every target), after an unusable attempt the back-up to its parent restores its `KeptAtStart`'s tree, and a back-up to any other target restores that target's tree; with no change logged the restored tree equals today's. | A restore keyed on role, not on position. |
| The accepted set, generated: `acceptedTrees` equals a reference written in the test from the design's definition (smallest set holding *R*, closed under post-review changes) at every prefix, including chains, reverts, and a change appended before the review. | A change before the review counted; only the last change counted. |
| C6: from a hand-built log, a `correct` and a `close --finished` whose snapshot is the current tree but outside the accepted set refuse `TreeChanged`. | A rule that only checks drift. |
| `ReviewChecked` (ruling 2): equal trees encode exactly as today (golden); with changes it round-trips, `formatNeeded` 5; a log at 4 rises to 5 on that append. | A header left at 4. |
| A usable `correct` then `close --finished` still refuses `TreeChanged` (the correction's end is no change). | Accepting any current tree. |
| Briefs (ruling 5): a review brief with one small and one 401-line change shows the first inline and the second as paths and the pointer; a first review shows changes since open; a correction brief shows the post-review changes; a digest mismatch stops before batch I with the log unchanged. | Inlining the oversized patch. |
| Close and status (rulings 6, 7): literal JSON for a close with two post-review changes and one with none; `status` lists them. | A second JSON document. |
| Carried F1: after a partial overrule and a logged change, `next`'s review verdict is allowed and the flagless re-review runs; with a gate owed and a logged change, the gate review runs. | `next` and the command disagreeing. |
| Carried F2 and F3 as ruling 8 states. | |
| The rulings line (ruling 9): a since-last brief holds the sentence; a whole brief does not change. | |
| `rg` (ruling 10): the rendered editing settings allow `rg` bare and with arguments; the implement and correct briefs hold "Searching". | |
| Codex's usage limit (ruling 11): the fixture classifies `RateLimited { windows: [] }`; a `turn.failed` with another message stays `Unclassified`; `retry` admits a Codex review that ended so. | Matching any `turn.failed`. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above and their tests, and dogfood-22's and
   dogfood-24's tests of changes, drift and the re-review
   (`test/features/session-model-tree-*.ts`,
   `test/program/change*.test.ts`, `test/program/review-*.test.ts`).
3. Test-first (ruling 12). Run `bun run docs` and `bun run check`. Put
   new cases in focused test files; the 250-line limit applies to tests
   too. `brief.ts` is 232 lines and `session-current-tree.ts` 230: put
   the changes section and the accepted set in their own modules.
4. Documentation: the Domain README (`ReviewChecked`'s new field), the
   Features README (the accepted set, the back-up to a step's start, the
   sentence at the drift paragraph's end that slice E retires), the
   Format README (the brief sections), the Program README (`correct`,
   `review`'s re-review, close's output, back-up), the Facade README
   (close's and status's output), `docs/how-it-works.md` (ruling 8's F4)
   and the CHANGELOG under "Unreleased". The coordinator runs `bun run
   comments`, a doc sweep and the prose review after the session.

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: tests that assert
  `TreeChanged` after a logged change (dogfood-22's and dogfood-24's)
  change to the accepted-set outcome, each listed; close's output
  literals gain `postReviewChanges`; status literals gain it; the
  editing settings golden gains `rg`; the encoded-event golden fixture
  gains a `ReviewChecked` with `changes`.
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

- Every fact in the table has its test, written before its code, and
  the handoff marks each as new behavior or regression guard.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.
