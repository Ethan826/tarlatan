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
3. **A failed comparison.** Any `ChangedPathsUnread` from a comparison
   refuses the command with a new tagged error in
   `session-errors.ts` (named by the builder) carrying the change's
   `opId` and the reason, before batch I: no `Intended`, no launch, the
   same exit code and stderr shape as `ChangePatchUnreadable`. No partial
   section.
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

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Selection, pure: changes A (before review 1), B (between reviews 1 and 2), C (after review 2): a review of the line after review 2 gets earlier A and B, window C; a correction answering review 2 gets earlier A and B; a first review gets none; another session's change with A's op id is never earlier; log order kept when the window is empty. | Only the changes before review 1; a cross-session change listed; sorted by op id; the window's changes listed twice. |
| Comparison, pure: change paths `[AGENTS.md (modified), docs/x.md (added), old.md (deleted)]` against differing `[docs/x.md, other.md]` gives same, differs, same, in the change's order; an empty differing list gives all same; a differing path the change did not write changes nothing. | One differing path marking every path; a path outside the change listed; reordering. |
| Format, exact text: the section for one change of each kind, the review and correction introductions, the pointer always used for a one-line UTF-8 patch, the placement after the existing section and before what followed it in 0.3.6, and no section with none. | An inline patch; the existing section's heading or remarks reused; a section with no change. |
| Program, real repository, the Waxwing replay: a session logs a change to `AGENTS.md` before review 1; correction 1's brief, review 2's brief (Claude, since-last) and review 2's brief for Codex each list it with "has what the change wrote"; after a corrector edit that changes `AGENTS.md` again, the next brief says "differs" for that path and "has" for the change's other path. | A brief without the change; "has" after the path changed; the comparison against the reviewed tree instead of the brief's tree. |
| A failed comparison: the change's kept `to` tree made unreadable, or the runner stubbed to exit non-zero or print undecodable output, refuses `review` and `correct` with the new error naming the op, exit code as `ChangePatchUnreadable`, nothing appended to the log, no client started. | A brief launched without the section; a section with some changes missing; the generic `ChangedPathsUnread` without the op. |
| Unchanged where nothing is earlier: every existing brief test's expected text passes unchanged; a session whose changes are all in the window gives briefs byte for byte as 0.3.6's (the committed golden `test/fixtures/briefs/v035-all-files-briefs.json` and the existing brief goldens); `status`'s encoded state and `close --finished`'s output for the replay session are byte for byte as 0.3.6 would print. | An edited expected string; a new `OpenSession` key; `ReviewChecked.changes` gaining earlier changes. |
| Budget: with an earlier change whose paths fill a large part of the limit, the existing section's largest patch becomes a pointer first, and a brief that cannot fit refuses `BriefTooLarge` before batch I. | The earlier section truncated or dropped to fit. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md`, `.claude/` or the lint configuration.
2. Read the design and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep files under
   250 lines: `src/format/brief-changes.ts` (247), `brief-patch.ts`
   (236), `brief.ts` (228) and `brief-budget.ts` (218) are near the
   limit, so put the new section in its own module and extract before
   adding.
4. Documentation as ruling 7.
5. The coordinator: the full suite, the base run on `v0.3.6`, and the
   mutations (earlier changes limited to those before the first review;
   the cross-session guard dropped; the comparison against the reviewed
   tree; any differing path marking all; "has" and "differs" swapped; an
   inline patch for a small earlier change; a failed comparison skipped
   with the section omitted; the section on a first review), each with
   its killing test.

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
