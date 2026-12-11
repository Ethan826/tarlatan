# Dogfood-37: earlier logged changes in every later brief

## Task

A change logged with `tl change` reaches only the briefs whose window
holds it. The review brief lists the changes logged since the last
review (since the open for a first review), the correction brief those
since the review it answers. Both come from
`OpenSession.postReviewChanges` (`postReviewChangesOf`,
`src/features/session-changes.ts`), which starts at the `Intended` of
the review `reviewedPointOf` selects; `loggedChangesShown`
(`src/program/change-patches.ts`) reads their patches. A change logged
before that review is in no later brief. In Waxwing-10 the coordinator
logged a required AGENTS.md paragraph (`mxgskd2j-s22zee`) before review
1; correction 1's brief listed no change and its handoff called the
paragraph "still open", and review 2 had to establish that the tree
already held it.

After this task every review brief and every correction brief also
lists, in a new section, each change of the session logged before its
window, and says for each path the change wrote whether the tree in
front of the agent has, at that path, what the change wrote.

Read the approved design, `2026-12-11-earlier-logged-changes-design.md`
(Intent, Approach, Compatibility), and the code it touches:
`src/features/session-changes.ts` (the cutoff and `loggedChangesOf`),
`src/program/change-patches.ts`, `src/program/review-prepared.ts` and
`src/program/correct-consent.ts` (what each brief is given),
`src/program/path-changes.ts` (`pathChangesBetween`) and
`src/program/handoff-git.ts` (its `pathChanges`),
`src/format/brief-changes.ts`, `brief-patch.ts` (`pointerLine`),
`brief-budget.ts` and `brief.ts` (the sections and the fitter), and
`src/program/session-errors.ts` (`ChangePatchUnreadable`,
`ChangedPathsUnread`).

Prior art: none beyond the design. The lessons note
(`docs/plans/2026-11-23-prior-art-lessons.md`) has no row on what a
brief shows of earlier session history.

### Input domain

A session has no change, or changes logged before the open's first
review, between reviews, after the last review, or several of these; a
change on the current line or on a line a back-up left; the same
operation id used by another session's change. The brief is a first
review, a later review (Claude or Codex, `whole` or `since-last`), or a
correction (Claude or Codex) after any review. Each path an earlier
change wrote is, in the brief's tree, as the change left it or not:
edited again, reverted, deleted, or recreated after a deletion. The
comparison's git run succeeds, fails, exits non-zero, or prints output
the decoder refuses.

Out of scope (do not build): the implementer's brief; any change to
`status`, `close --finished`, `ReviewChecked`, `OpenSession`, the
accepted set, the close's tree rule or any event; any change to the
existing "since" sections, their wording, their holding rule or their
patch bounds; any selection by task requirement.

### Rulings for this task (do not reopen)

1. **Which changes (owner, design).** A brief's earlier changes are the
   open session's `ChangeRecorded` events, in log order, whose operations
   are not among `OpenSession.postReviewChanges`; another session's
   change is never one, though it reuses an operation id (as
   `loggedChangesOf` already guards). A first review has none. A pure
   Features function computes them from the session and the events;
   `OpenSession` gains no field, so `status` prints the same bytes.
2. **The comparison (owner, design as revised).** For each earlier
   change, Program runs `pathChangesBetween(git, change.to, tree)` with
   the handoff git it already uses, where `tree` is the snapshot under
   review or the snapshot the correction corrects. No pathspecs. A pure
   Features function maps each of the change's paths, in the change's
   order, to the same or differs: differs exactly when that path is among
   the paths the run returned. The comparisons run before batch I, beside
   the patch reads.
3. **A failed comparison (owner, 2026-12-11, task review F2).** Any
   `ChangedPathsUnread` from a comparison stops the command with a new
   tagged error in `session-errors.ts` (named by the builder) carrying
   the change's `opId` and the reason, before batch I. It is classified
   as `ChangedPathsUnread` is (`failure` in `attempt-stops.ts`, a git
   read that failed, not a refusal): nothing is appended to the log, an
   armed waiver stays armed, no client starts, and the CLI prints it with
   the exit code and stderr shape of the other session errors. No partial
   section. The comparisons run in log order and the first failure stops
   the command.
4. **The section (exact text).** It follows the existing changes section
   (or stands where that section would, when that one is absent) and
   precedes everything that followed that section in 0.3.6. Heading:
   `Changes logged earlier in this session`. Introduction, review brief:

   ```
   The owner or the coordinator made these edits before the last review
   and logged them with `tl change`, in this order. They are not the
   agent's work. For each path a change wrote, the line says whether this
   tree has at that path what the change wrote there; nothing else is
   compared.
   ```

   Correction brief: the same with "before the review" in place of
   "before the last review". Each change, separated as the existing
   section separates them: the header line of the existing section
   (`Change <opId>, logged by <by>: "<note>"`); `Paths:`; one line per
   path, `- <status> "<path>": this tree has what the change wrote` or
   `- <status> "<path>": this tree differs from what the change wrote`;
   then `pointerLine(change)`. The patch is never inline and never a
   budget slot. With no earlier change, no section and no other byte
   changes.
5. **Both clients.** Claude's and Codex's review and correction briefs
   carry the section; `whole` and `since-last` reviews alike.
6. **Budget.** The section counts toward the brief's byte limit as text;
   `fittedBrief` still chooses pointers only among the existing section's
   patches. A brief that does not fit with every such patch a pointer
   refuses `BriefTooLarge` as today.
7. **Documentation.** `src/features/README.md`, `src/program/README.md`,
   `src/format/README.md`, `docs/how-it-works.md` (where it describes
   the briefs' changes), and the CHANGELOG under "Unreleased". A patch
   release.

8. **Who runs what (task review F1; as dogfood-31 ruling 8).** The
   implementer writes every test and runs only `bun run docs`, `bun run
   check` (whose own git calls, `git ls-files` among them, are allowed)
   and `rg`. The coordinator provides, and checks before dispatch,
   `node_modules`, Bun 1.4.5 and `python3` on `PATH`, readable git
   metadata of the linked worktree, and writable `src/`, `test/`,
   `docs/`, `CHANGELOG.md` and `site/`; and runs the full suite, the base
   run and the mutation runs. No live client run. "The Waxwing replay"
   is a synthetic session in a new temporary repository through the
   existing harness (`test/program/session-harness.ts`, real changes as
   in `test/program/change-real-fixtures.ts`) with scripted clients; the
   Waxwing state directory is not an input.
9. **The 0.3.6 baseline (task review F3; owner ruling R2 of dogfood-36:
   no git tags or history in tests).** The implementer writes a scenario
   module whose sessions log changes only inside the briefs' windows: a
   first review after a logged change, and a correction after a change
   logged since the review on a snapshot other than the reviewed tree,
   for Claude and Codex. A generator renders those briefs, with machine
   paths and op ids replaced by stable placeholders, to
   `test/fixtures/briefs/v036-window-briefs.json`, and a test compares
   the current build's briefs with that file. The implementer does not
   write the file. The coordinator runs the generator against the
   `v0.3.6` release worktree's `src/`, checks the output is stable over
   two runs, and adds it with `tl change --by coordinator`.
10. **An existing test that must change (task review F6).**
    `preReviewChangeShownOnce` in `test/program/review-after-change.test.ts`
    asserts the correction brief holds neither the earlier op id nor its
    path anywhere (lines 120 and 121). Replace those two assertions with:
    absent from the "Changes logged since the review" section, present
    exactly once in the new section; keep every other assertion, and
    update the test's title and TSDoc to match. No other existing
    expected text changes.
11. **Wiring and layers (task review F7).** The new error joins
    `ReviewFailure` (`src/program/review-options.ts`), `CorrectFailure`
    (`src/program/correct.ts`) and `AttemptStop` with an entry in the
    exhaustive classification (`attempt-stops.ts`, `waiver-expiry.ts`).
    `attempt-stops.ts` is at 250 lines and `session-errors.ts` at 247:
    extract before adding. Format may not import Features: the per-path
    result the section takes is a Domain type (or a Format input shape
    Program fills), never a Features import.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Selection, pure: changes A (before review 1), B (between reviews 1 and 2), C (after review 2), with op ids whose sort order reverses log order: a review after review 2 gets earlier [A, B], window [C]; a correction answering review 2 the same; a first review none; another session's change with A's op id never; after a back-up that moves the cutoff to an earlier review, the selection follows that cutoff on every line: a change on the discarded line logged before it is earlier, one logged after it is in the window. Assert the exact records. | Only the changes before review 1; a cross-session change listed; sorted by op id; a window change listed twice; the discarded line's change dropped. |
| Comparison, pure: change paths in the order `[docs/z.md (modified), AGENTS.md (modified), old.md (deleted)]` against differing path names `[AGENTS.md, other.md]` (given as path names only) gives same, differs, same, in the change's order; an empty differing list gives all same; a differing path the change did not write changes nothing. | One differing path marking every path; a path outside the change listed; alphabetical reordering. |
| Comparison, real trees: a change that deleted `old.md` compares same while the tree lacks it, and differs once `old.md` is recreated; a recreated identical `docs/z.md` after an intervening edit compares same. | Deletion read as differs; content compared by mtime or presence. |
| Format, exact text: two earlier changes (separator), one with a note and a path that need the existing quoting; the review and correction introductions; the pointer used for a one-line UTF-8 patch; placement with and without the existing section, for both roles; no section with none. | An inline patch; the existing heading or remarks reused; a section with no change; wrong placement when the existing section is absent. |
| Program, the replay (ruling 8): the owner logs one change writing `AGENTS.md` and `docs/progress.md` before review 1. Correction 1's brief (Claude), review 2's brief (Claude, `since-last`) and a Codex `whole` review's brief each list it once, both paths "has". The corrector then edits `docs/progress.md` (not `AGENTS.md`, which the editing check protects); the next review brief says `AGENTS.md` has, `docs/progress.md` differs. A Codex correction brief lists it too. A correction after an admissible stopped review lists it. | A brief without the change; "has" after the path changed; a client or scope without the section. |
| Program, the two trees of a correction: after review N, an accepted owner change edits `docs/progress.md` so that the reviewed tree and the correction snapshot disagree at that path; the correction brief's earlier entry reflects the snapshot. | The comparison against the reviewed tree. |
| Pointer only: an earlier change whose patch file was made unreadable after it was shown still renders its entry and the command launches; the same unreadable patch on a window change still refuses `ChangePatchUnreadable` as today. | The earlier section reading its patches. |
| A failed comparison (ruling 3), each injected at the earlier comparison's `(to, tree)` pair with drift and the review's other reads succeeding: the runner failing, a non-zero exit, undecodable output; and a second earlier change failing after the first succeeds. Each stops `review` and `correct` with the new tag, the op id and the reason; the CLI's stderr and exit code; no event appended; an armed waiver still armed afterwards; no client started. | A brief launched without the section; a partial section; the generic `ChangedPathsUnread` without the op; a `WaiverExpired` appended. |
| Unchanged where nothing is earlier: every existing brief test's expected text passes unchanged except ruling 10's; the 0.3.6 baseline (ruling 9) matches; `status`'s encoded state read twice from the same recorded log of the replay is the state 0.3.6's fold gives that log (the `OpenSession` keys and `postReviewChanges` unchanged); `close --finished`'s output for the replay keeps `postReviewChanges` to the window; `ReviewChecked.changes` on a correction snapshot other than the reviewed tree holds exactly the window's op ids. | An edited expected string; a new `OpenSession` key; `ReviewChecked.changes` gaining earlier changes. |
| Budget: window patches that fit without the earlier section, plus an earlier section (multibyte paths) that makes exactly one pointer necessary: the largest window patch becomes the pointer, the smaller stay inline, the earlier section is intact. A brief that crosses the limit even with every window patch a pointer refuses `BriefTooLarge` before batch I. | The earlier section truncated or dropped; a character count in place of bytes. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md`, `.claude/` or the lint configuration.
2. Read the design and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep files under
   250 lines: `src/format/brief-changes.ts` (247), `brief-patch.ts`
   (236), `brief.ts` (228), `brief-budget.ts` (218),
   `src/program/attempt-stops.ts` (250) and `session-errors.ts` (247)
   are at or near the limit, so put the new section in its own module
   and extract before adding.
4. Documentation as ruling 7.
5. The coordinator (ruling 8): the 0.3.6 baseline (ruling 9), the full
   suite, the base run on `v0.3.6` (`c17b734`), and the mutations
   (earlier changes limited to those before the first review; the
   cross-session guard dropped; the discarded line's change dropped; the
   comparison against the reviewed tree; any differing path marking all;
   "has" and "differs" swapped; an inline patch for a small earlier
   change; the earlier section reading its patches; a failed comparison
   skipped with the section omitted; a failed comparison expiring the
   waiver; the section on a first review), each with its killing test.

### Rules

As dogfood-31's Rules: no deleted or loosened assertion; TSDoc on every
export; no casts or lint-disable comments; no change to lint
configuration, check scripts, `package.json`, `bun.lock` or CI; no
commits, no `git` but `status` and `diff`; no `claude`, `codex` or `tl`;
Bash runs only `bun run docs`, `bun run check` and `rg`.

### Done when

- Every fact has its test, written before its code, labeled new behavior
  or regression guard, with whether it needs the base stub.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Task review (2026-12-11)

Task review `mxjhvyw7-ucs3k7` (Codex, worktree at `f5a733c`, whose
`src/` and `test/` match `v0.3.6`) found six major and two minor
findings. The owner ruled F2; the coordinator answers the rest. These
answers are rulings of this task.

- F1: ruling 8.
- F2 (owner): ruling 3. A failed comparison is a git read failure: no
  event, the waiver stays armed.
- F3: ruling 9 and the "Unchanged" row: `status` is compared on the
  same recorded log, since a brief's recorded hash changes with its
  bytes; a 0.3.6 baseline with window changes is generated from the
  release worktree.
- F4: the replay and two-tree rows; the corrector edits an ordinary
  path, since an `AGENTS.md` edit is `ProtectedPathChanged`.
- F5: the Tests rows hold the reviewer's cases.
- F6: ruling 10.
- F7: ruling 11 and Steps item 3.
- F8: the design note's status and provenance now match.

### Session record (mxjib97h-6ifsj3, 2026-12-11)

Closed `finished` with the owner's OK after the second Codex gate, whose
one minor finding the owner overruled and carried.

| Step | Client | Result |
|---|---|---|
| implement | Claude | Success ($14.99); tests unrun by ruling 8 |
| coordinator change 1 | | ruling 9's golden (first generator) |
| check 1 | | 2 new tests failed (replay `QuotaHeld`; budget fixture fit) |
| review 1 (`mxjk5qq8-e4kvwn`) | Codex, whole | 4 major, 2 minor; correction 1 |
| coordinator change 2 | | golden regenerated end to end in the `v0.3.6` release worktree |
| check 2 | | 1 failed: live `status` keys against 0.3.6's fold keys (R3) |
| review 2 (`mxjkxbp3-2psxef`) | Claude, since-last | 1 major (R3); correction 2 |
| check 3 | | green |
| review 3 | Claude, since-last | no findings |
| gate 1 (`mxjlnvad-toy8ia`) | Codex, whole | 4 minor (test strength); standing grant; correction 3 |
| coordinator change 3 | | golden regenerated with the replay's `status` |
| check 4 | | green, 6146 passed |
| review 4 | Claude, since-last | no findings |
| gate 2 (`mxjm8zdo-bqz4y4`) | Codex, whole | 1 minor, overruled and carried (owner) |

Review 1's majors: the two failing fixtures; a golden rendered by 0.3.6's
Format from this build's Program inputs, so not independent (now
generated end to end by copying the scenario modules into the `v0.3.6`
release worktree); and a `status` guard comparing the current fold with
itself. Gate 1's minors: the `status` projection unchecked against
0.3.6, mutant 8 killed by a thrown error, the ruling 10 slice unbounded,
and a heading test that searched its own expected text.

Base run on `v0.3.6` with the stubs of correction 1's handoff: every
guard passed and every failing new test failed at a named assertion;
after correction 3 the two tests that passed vacuously fail there too.
Mutations: all eleven killed at assertions (mutant 8 after correction
3). Report: `~/Desktop/tarlatan-runs/dogfood-37/base-and-mutations.md`.
