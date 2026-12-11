# Earlier logged changes in every later brief (Waxwing-10)

Short design, 2026-12-11. Status: approved by the owner (compact
section, per-path content check); the comparison revised while drafting
the task (see Approach); task `2026-12-11-dogfood-37-task.md`.

## Intent

A change logged with `tl change` reaches only the briefs whose window
holds it. The review brief lists the changes logged since the last
review (since the open for a first review), and the correction brief
lists those since the review it answers. Both come from
`postReviewChangesOf` (`src/features/session-changes.ts`), which cuts
the session's changes at the `Intended` of the review that
`reviewedPointOf` selects. A change logged before that review is in no
later brief.

Observed in Waxwing-10 (session `mxgrglb0-s6fa72`, Waxwing's state
directory). The task asked for an AGENTS.md paragraph and the
implementer's sandbox refused it, so the coordinator logged it as change
`mxgskd2j-s22zee`, before review 1:

| Step | Brief lists | What the step did with AGENTS.md |
|---|---|---|
| review 1 `mxh0giyb` (Codex) | `mxgskd2j`, `mxgsktwr` | no finding |
| correction 1 `mxh0jwgx` | nothing | handoff: "Still open from the previous round: the `AGENTS.md` rule paragraph" |
| review 2 `mxh39q9c` (Claude) | `mxh14aox` | had to establish that the paragraph "is already in this tree" |
| review 3, correction 2, reviews 4 and 5 | `mxh3wluk` or nothing | `mxgskd2j` absent |

The corrector carried the implementer's "still open" forward because
nothing in its brief said the edit had been made. The review after it
spent its turn re-deriving a fact the log already held.

## Goals and non-goals

- Goal: every review and correction brief names every change logged in
  the session, so no step reads an edit the coordinator made as still
  owed.
- Goal: for a change logged before the brief's window, the brief states
  a fact about the tree in front of the agent: whether, at each path
  the change wrote, this tree has what the change wrote.
- Goal: today's section ("Logged changes since the last review",
  "Changes logged since the review") and its wording, holding rule and
  patch bounds stay exactly as they are.
- Non-goal: `status`'s `postReviewChanges`, `close --finished`'s
  output, the accepted set and the close's tree rule. They keep the
  review's cutoff (dogfood-25 rulings 1, 6 and 7).
- Non-goal: the implementer's brief. It has no changes section today; a
  change logged between the open and the implement is already in the
  tree the implementer starts from. Carried to the roadmap if wanted.
- Non-goal: choosing only the changes that "answer the task's
  requirements" (Waxwing's weaker alternative). Nothing in the log says
  which requirement a change answers.
- Anti-goal: any claim that a change was undone, reverted or lost. The
  check reports content at paths, nothing about intent.

## Approach (owner's pick)

A new section after today's, "Changes logged earlier in this session",
present only when such changes exist: every `ChangeRecorded` of the
open session appended before the window's cutoff, in log order. Each
entry:

- `Change <opId>, logged by <by>: "<note>"`, the same header line as
  today's.
- One line per path: its status from the change, then what this tree
  has there: `this tree has what the change wrote` or `this tree
  differs from what the change wrote`.
- `Patch in the session record: <patchFile>`. Never inline, so the
  section stays small and the brief fitter (`fittedBrief`) is
  untouched in what it may shrink.

The introduction says these edits were made by the owner or the
coordinator before the last review, are not the agent's work, and that
the per-path lines compare this tree with the tree the change
produced, at those paths only.

The per-path comparison reuses Program's `pathChangesBetween`
(`src/program/path-changes.ts`): `git diff-tree -r -z --no-renames <to>
<tree>`, the drift form, through the handoff git's pinned text runner,
decoded by Format's `raw-diff.ts`. No pathspecs, so no path is read as a
glob or pathspec magic and no argv grows with the change. A pure
Features function intersects the change's paths with the differing
paths: a path among them differs, any other is the same. A change that
deleted a path compares the same when the tree also lacks it. The
change's `to` is kept on `refs/tarlatan/<sessionId>/<opId>/change`, so
the object exists. Program runs one comparison per earlier change before
batch I, beside the patch reads; Format gets the result and reads
nothing.

Failures: a comparison that fails refuses the launch with a new error
naming the change's operation and carrying `ChangedPathsUnread`'s
reason, as an unreadable patch refuses with `ChangePatchUnreadable`
today. No partial section.

(Revised 2026-12-11 while drafting the task: the first draft used
pathspecs; whole-tree diff plus intersection avoids pathspec parsing and
reuses the existing read.)

For the correction brief, "this tree" is the snapshot it corrects; for
the review brief, the tree under review.

## Alternatives considered

- Today's full section for every change (patches inline): simplest
  rule, but long sessions push patches to pointers and the earlier
  changes' "holds" marking is undefined under the chain rule.
- Notes and paths only, no tree fact: leaves the agent to check the
  tree, which is the step Waxwing's corrector skipped.
- History only, with a pointer: same gap.

## Compatibility and release

Brief text only. No event, log format, ledger, binding or state file
changes; `status` and `close` output unchanged. A patch release
(0.3.7). The briefs' golden tests gain cases; existing goldens without
earlier changes must stay byte-identical.

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Per-path tree comparison | `git diff-tree -r -z --no-renames` of whole trees (git documentation), through the existing `pathChangesBetween`, intersected with the change's paths | Faithful reuse |
| Kept change trees | the existing `KeptAtChange` refs | Faithful reuse |
| Changes and cutoff | the existing session fold (`postReviewChangesOf`) | Faithful reuse |

Prior-art lessons (`2026-11-23-prior-art-lessons.md`): no row covers
what a brief shows of earlier session history; the append-only intent
row is already held and unaffected.

## Open questions for the task review

- The section's heading and wording, and whether a path line should
  name the tree id.
- Whether a change logged before the window that is also on a chain
  into this tree (as after a back-up and re-log) needs any note beyond
  the per-path lines.
- Cost: one whole-tree `diff-tree` per earlier change per launch;
  sessions log a handful.
