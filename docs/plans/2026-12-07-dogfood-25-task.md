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

This task was reviewed with `tl task review` (run
`task-review.mxddk0ao-hdqfif` on 2ac510c, nine findings: six major,
three minor; [the review](2026-12-07-dogfood-25-task-review.md)).
Rulings 1, 2, 4, 5, 10, 11 and 13 were revised and rulings 14 to 18
added to answer them.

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

### Rulings for this task (do not reopen)

The owner approved rulings 2, 6, 7, 10 and 11 as drafted (2026-12-07);
the task review revised their details (rulings 14 to 18), and the
owner confirmed those (marked). The rest are the coordinator's, from the
design and the existing precedents.

1. **`onAcceptedTree`** (design section 5; F2) replaces `onReviewedTree`
   in `correct`, `close --finished` and `reviewSnapshot`'s re-review
   branch. *R* is the tree of the review `reviewedTreeOf` selects, kept
   with that review's `opId` (the cutoff); the post-review changes are
   this session's `ChangeRecorded`s appended after that review's
   `Intended`, on any line. The accepted set is the design's and the
   oracle's fixed point: the smallest set holding *R* and, for every
   post-review change whose `from` is in it, its `to`, whatever the
   changes' order (`A → B` logged before `R → A` still accepts `B`). It
   is computed in Features from the session (`acceptedTreesOf`), not a
   field of the encoded `OpenSession`, so status does not show it. The
   rule refuses `TreeChanged { reviewed, current }` as today when the
   observed snapshot's tree is not in the set, and keeps today's
   `SnapshotRefused` and awaited behavior; `onCurrentTree` still refuses
   drift separately. `onReviewedTree` is deleted, not kept beside it.
2. **`ReviewChecked`** (F4) keeps its fields and bytes when the snapshot
   equals *R*. When it does not, it carries an optional `changes:
   ReadonlyArray<OpId>`: every post-review change of ruling 1, in log
   order, whatever its line (it records what was logged since the review,
   not a path through the set); `currentTree` is the snapshot. All three
   writers use it: `correct`'s batch I, the re-review's batch I and
   `close --finished`'s batch (`src/program/close-batch.ts:65`). A
   `ReviewChecked` with `changes` needs format 5 (`formatNeeded`); one
   without keeps its format. This is the plan's one exception to "no
   earlier event's format changes", stated in the Domain README.
3. **The re-review after a partial overrule** (dogfood-24 ruling 16,
   superseded here) runs after a logged change: its batch's
   `ReviewChecked` is ruling 2's, and design rule 5's since-last diff
   holds only logged changes. `next` judges it by the same rule
   (dogfood-24 F1).
4. **The back-up to the last attempt's parent** (design section 5; F3).
   When the back-up's target is the parent position, on the current line,
   of the line's last attempt (usable, unusable or rate-limited; the
   design's rule, wider than the oracle's grammar, which only reaches it
   after an unusable correction), the restored tree is that attempt's
   `SnapshotKept(KeptAtStart)`. Every other target, including an earlier
   attempt of the same role and a target behind a superseded or withdrawn
   attempt, restores its own tree as today. With no `KeptAtStart` for
   the attempt (a session from v0.1.x), it restores the target's own
   tree. One lookup (`backUpKept`, `src/features/kept-trees.ts`) answers
   for the command, `next` and status's `noKeptBackUpTree`. The tree is
   recorded where it is today, in `BackUpRequested`; a held request
   restores its recorded tree on a rerun. No event or CLI encoding
   changes; status's `rateLimited.target` is unchanged.
5. **Briefs** (design section 6; F5). The review brief gains "Logged
   changes since the last review" (since open for a first review), the
   correction brief "Changes logged since the review": per change in log
   order, `by`, `note`, the paths with their status, and the patch
   inline in a fenced block when its bytes are valid UTF-8 and it has at
   most 400 lines (named constant; a final newline ends the last line
   and adds none), else the paths and "patch in the session record:
   `<patchFile>`". An empty patch shows as paths only. No section when
   there is no change. When there are post-review changes, the
   correction brief's opening says the findings were made against *R*
   and the tree also holds the changes listed below. Program reads each
   patch file and passes the bytes in; Format reads no file.
6. **Close's output** (owner-approved). `close --finished` prints the
   `SessionClosed` encoding with one more key, `postReviewChanges`: per
   change, in this order, `opId`, `by`, `note`, `paths`, `patchDigest`;
   an empty list when there is none, including a session from before
   this release. Additive; stdout still holds one JSON document.
7. **Status** (owner-approved) gains
   `report.state.session.postReviewChanges`, the same fields, computed
   from ruling 1's cutoff, so after a back-up the changes logged since
   the review are still listed (they are history, as the design's
   section 1 says). `report.changes` is unchanged.
8. **Carried from dogfood-24** (the roadmap's four): F1 as ruling 3,
   with tests that `next` agrees with the command for the re-review
   after a logged change and that an owed gate review still runs after a
   logged change; F2, `session open --gate-reviewer gpt` through `main`:
   exit 2, empty stdout, stderr naming the flag and the value; F3,
   `test/program/recorded-policy.test.ts` asserts the whole encoded
   `report.state.session` from `status` as a literal before decoding;
   F4, `docs/how-it-works.md`'s plain-map sentence says it holds for
   reviews that follow the plain schedule (a Claude departure under
   `reviewer: codex` is not a gate review), and its "Until slice E"
   sentence (`docs/how-it-works.md:85`) is rewritten for the accepted
   set.
9. **The scoped brief's rulings line.** The since-last brief
   (`src/format/brief-since.ts`) also tells the reviewer to report, as a
   finding, every owner or coordinator ruling it was given that the
   tree does not yet satisfy, beside checking the last correction's
   findings.
10. **`rg` in the editing profile** (owner-approved; F7). `rg`, bare and
    with arguments, joins `allowedCommands`
    (`src/format/claude-settings.ts:111`). The implement and correct
    briefs gain a "Searching" section of their own: search the worktree
    with `rg` through Bash rather than reading files one by one. It
    reuses no reviewer wording ("nothing in this session may write")
    and claims no read boundary.
11. **Codex's usage limit is `RateLimited`** (owner-approved; F6). A
    Codex `error` or `turn.failed` whose message holds "hit your usage
    limit" classifies as `RateLimited { windows: [] }` (the event names
    no window), not `Unclassified`; every other failure keeps its class,
    and today's precedence of a malformed stream and a signal stands. The
    fixture is `test/fixtures/clients/codex-usage-limit.jsonl`
    (dogfood-23 review 6's stream, trimmed to its envelope and its two
    failure events). The way on is the existing one for Claude's
    `RateLimited`: status's `rateLimited` names the `back-up`; `retry`
    does not change, and no quota hold is written.
12. **Test-first, within the sandbox; prose** (as dogfood-24 ruling 11).
    Write each fact's test before its code; you cannot run the suite
    (`spawn EPERM` in the sandbox), which the coordinator runs outside it
    and returns as rulings. In the handoff, mark each new test as new
    behavior or regression guard. Write prose to `AGENTS.md`'s writing
    rules and pass `bun run prose`.
13. **The coordinator's checkpoints** (F1). After implement and after
    each correction the coordinator runs the full suite and `bun run
    docs` (warning-free) outside the sandbox. It runs the new-behavior
    tests against the base revision and counts one as red only when its
    intended assertion fails; a test that cannot load on the base
    because it calls a new API is shown instead by a mutation run on the
    new code. It runs `bun run comments`, a doc sweep and the humanizer
    pass on README prose after the session. Each result comes back as a
    ruling.
14. **The patch files** (F5; owner confirmed). A patch whose SHA-256
    differs from `patchDigest` refuses the command with
    `ChangePatchChanged { opId, path }`; a missing or unreadable one
    fails it with `ChangePatchUnreadable { opId, path }`. Both stop
    before batch I and follow the precedent of `FindingsFileUnreadable`
    (`src/program/session-errors.ts:157`), including its waiver expiry:
    the tests assert what that precedent asserts, with no waiver armed
    where they assert an unchanged log. A patch that is not UTF-8 gets
    the pointer, never blocks.
15. **The task review's classification** (F6; owner confirmed). The
    classifier is shared, so a Codex task review cut off by its usage
    limit also records `RateLimited`;
    `test/program/task-review-outcomes.test.ts:79` changes its outcome
    and keeps its findings, draft and handoff assertions.
16. **Compatibility of `changes`** (F4; owner confirmed). No release
    reads or writes format 5 (v0.3.0 is unreleased), so a development
    build from before this slice that drops `changes` from a format-5
    log is not a compatibility case; the CHANGELOG states nothing for
    it.
17. **Tests and guards** (F8). The table below names each witness. Rows
    marked *guard* pass on the base and are regression guards; every
    other row must turn red there (ruling 13).
18. **The impact list** (F9) is in "Rules".

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The adversarial examples, through Program with real snapshots and distinct trees: `review_pass, hand_edit, change, close --finished` passes with a standing gate (the passing review is the gate client's, whole) and again with `--without-gate --note`; `review_changes, overrule (partial), hand_edit, change, re-review` passes; `review_changes, hand_edit, change, correct` passes and its `ReviewChecked` has `changes` naming the change. *Guard:* `review_pass, back-up to the review, close` passes. | Today's equality. |
| P6 (C9), through Program with distinct reviewed, correction-start and partial-work trees: `review_changes, hand_edit, change, correct (rate-limited), back-up to the review` restores the correction's start; the worktree's verified contents, the folded current tree and the next `correct`'s start tree are all that start, holding the change. | Restoring *R*. |
| C9's property test: over generated sequences (reviews, changes, corrections and implements usable, unusable and rate-limited, back-ups to every target kind), the restored tree is the last attempt's `KeptAtStart` exactly when the target is its parent on the current line, and the target's own tree otherwise. Coverage requires: every target kind; a usable and an unusable last attempt; a non-parent target of the same role; a missing `KeptAtStart` with a kept target tree; a held request rerun; trees and positions that differ between the two answers. `next` and `noKeptBackUpTree` agree with the command at every prefix. | A restore keyed on role, not on position. |
| The accepted set, generated: `acceptedTreesOf` equals a reference written in the test as the design's fixed point at every prefix, with chains, reverts, reversed edges (`A → B` before `R → A`), a component not reachable from *R*, a change before the review, two reviews of the same tree with different ids, a back-up past a newer review, and another session's events in the log. | A forward pass; a change before the review counted; only the last change counted; the cutoff taken from the latest review of the tree. |
| C6: from a hand-built log, a `correct`, a `close --finished` and a partial-overrule re-review whose snapshot is the current tree but outside the accepted set, every other prerequisite passing, refuse exactly `TreeChanged`, launching and appending nothing. *Guard:* a snapshot in the accepted set but unlike the current tree refuses `Drift`. | A rule that only checks drift. |
| `ReviewChecked` (ruling 2): *guard:* equal trees encode exactly as today; with `changes` it round-trips and `formatNeeded` is 5, in a golden fixture of its own; a log at 4 with no other format-5 event rises to 5 on that append alone; each of the three writers appends the exact payload. | A header left at 4. |
| *Guard:* after a usable `correct`, `close --finished` refuses for its state; a `correct` whose snapshot is an end tree outside the accepted set refuses `TreeChanged`. | Accepting any current tree. |
| Briefs (rulings 5, 14), with exact ordered metadata: patches of 400 lines with a final newline (inline), 401 lines (pointer), empty (paths only) and non-UTF-8 (pointer); no section with no change; a change logged before the review is left out; a first review shows changes since open; the correction brief's opening names *R* and the changes; through Program, a changed patch refuses `ChangePatchChanged` and a missing one fails `ChangePatchUnreadable`, both before batch I. | Inlining the oversized patch; an unconditional opening. |
| Close and status (rulings 6, 7): literal JSON with exact fields and order for a close with two post-review changes and a pre-review one (left out), with none, and for a session from before this release; status after a back-up to the review still lists the changes; `report.changes` unchanged. | A second JSON document; pre-review changes listed. |
| Carried F1: under `betweenScope: since-last`, after a partial overrule and a logged change, `next`'s review verdict is allowed and the flagless re-review runs, with its recorded scope, base and diff asserted. *Guard:* with a gate owed and a logged change, the gate review runs. | `next` and the command disagreeing. |
| *Guard:* carried F2 and F3 as ruling 8 states. | A generic usage error; a projection dropping fields. |
| The rulings line (ruling 9): a since-last brief holds the instruction, with a ruling unrelated to any overruled finding in its input; a whole brief does not. | An instruction limited to overrules. |
| `rg` (ruling 10): every rendered editing settings literal (no checks, configured tests, production launch) allows `rg` bare and with arguments; both editing briefs hold the section's text, not only its heading. | The reviewer's wording. |
| Codex's usage limit (ruling 11): the `error` line alone and the `turn.failed` line alone each classify `RateLimited { windows: [] }`, as does the fixture; an ordinary `turn.failed`, an ordinary `error` and a clean `turn.completed` keep their classes; a malformed stream and a signal keep precedence; through Program a Codex review so ended shows status's `rateLimited` naming the back-up, writes no quota hold, and the back-up runs. | Matching any `turn.failed`; one envelope only. |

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
   (close's and status's output), `docs/how-it-works.md` (ruling 8's F4
   and its "Until slice E" sentence) and the CHANGELOG under
   "Unreleased". The coordinator runs `bun run
   comments`, a doc sweep and the prose review after the session.

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: tests that assert
  `TreeChanged` after a logged change (dogfood-22's and dogfood-24's)
  change to the accepted-set outcome, each listed; close's output
  literals gain `postReviewChanges`; status literals gain it; the
  exact implement and correct briefs (`test/format/brief.test.ts:47`,
  `test/format/brief-correct.test.ts:62`) gain the "Searching"
  section; the editing settings literals
  (`test/format/claude-settings-checks.test.ts:30`,
  `test/format/claude-test-settings-fixtures.ts:113`,
  `test/program/production-profile-fixtures.ts:57`) gain `rg`;
  `test/program/task-review-outcomes.test.ts:79` records `RateLimited`
  (ruling 15); the Codex event helpers
  (`test/features/step-outcome-fixtures.ts:39`,
  `test/features/usage-limit-cutoff.test.ts:40`) follow any new
  decoded field. The encoded-event golden fixture and its cardinality
  gates (`test/domain/events-encoding.test.ts:58`,
  `test/domain/store-version-format.test.ts:81`) stay as they are:
  the `ReviewChecked` with `changes` gets its own golden fixture.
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
