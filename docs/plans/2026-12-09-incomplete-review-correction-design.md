# A stopped review's findings feed a correction (dogfood-34 design)

Adopted by the owner, 2026-12-09, with the rulings at the end. The task
is `2026-12-09-dogfood-34-task.md`.

## The problem

A reviewer that cannot finish writes `Review incomplete:` with its
reason. Tarlatan records the review with an unusable outcome
(`Unclassified`, `Crashed`, `RateLimited` or `MaxTurns`). Since
dogfood-33 (owner rulings R3, R5 and R8) the findings the reviewer did
report are kept, in the findings draft's format, at
`<stateDir>/<sessionId>.<opId>.incomplete-findings.md`, and the launch
notice and `status` name that file
(`src/program/review-incomplete-findings.ts`).

Nothing can act on that file yet. `correct` runs only when the awaited
step is a review that recorded `ChangesRequested` (`awaitsCorrection`,
`src/features/session-phases.ts:67`), so after a stopped review it
refuses for its state. The recovery `status` prints is to back up to
before the review and run it again. That spends a second review on the
same tree, and the findings reach a corrector only if the owner copies
them by hand into the findings of a later review that asks for changes. Pinnule's
first lost gate (session mxfeoymp-h0ul23) had two valid findings this
way. This is Pinnule's second ask (roadmap, "The Codex reviewer cannot
write a temporary file"), pulled forward from v0.4 because it loses
work.

## What the code already allows

- The fold does not stand in the way. A correction's batch I
  (`ReviewChecked`, `HandoffApproved`, `Intended`, `BriefRecorded`,
  `SnapshotKept`) folds the same after any review; only the rules in
  `src/features/command-rules-attempts.ts` refuse it.
- The schedule is already right. `nextReview`
  (`src/features/next-review.ts:22`) never takes an unusable review as
  *last*, so the review the stopped one was meant to be is still owed.
  After a correction that follows a stopped review, rule 2 gives
  `between` when an earlier review was usable and rule 1 gives `first`,
  whole, when none was. A stopped gate stays owed.
- The correction limit counts every corrector attempt on the current
  line that is not withdrawn (`correctionsCounted`,
  `src/features/session-line-walk.ts:65`), so a correction after a
  stopped review counts like any other.
- `correct --findings <file>` already takes the owner's file, publishes
  its copy by hash and records the hash in `HandoffApproved`
  (`src/program/findings-file.ts`). The kept file is in the format that
  path expects.

## Proposal

D1. `correct` also runs when the awaited step is a stopped review: a
review whose outcome is unusable, whose recorded final message holds the
marker outside fences and quotes, and whose findings block decodes with
at least one finding. These are the same conditions under which R3 and
R8 keep the file (`markerNoticed` and `reportedFindings`), judged by
the same functions and not restated.

D2. The rules cannot see the marker or the findings as they stand:
both are in the recorded handoff, and the log has neither. Program reads the
awaited review's handoff, as `status` already does
(`src/program/status-incomplete-review.ts`), and passes one new fact
into `CommandChecks`: whether the awaited review stopped with findings.
The rules stay pure, and a new phase predicate,
`awaitsCorrectionAfterStop`, joins `awaitsCorrection` in `correct`'s
state rule.

D3. The owner still gives `--findings`. The usual input is the kept
file, edited as the owner edits a findings draft. Tarlatan does not pass
it on by itself, so the owner reads the findings before any corrector
does, as for every correction today.

D4. The correction brief says the review stopped, gives the reviewer's
reason (the first 300 characters, as `status` shows it) and says the
reviewer did not finish verifying. The corrector then knows that the
findings are not the whole review.

D5. No new event and no format change: the correction's `ReviewChecked`
and `HandoffApproved` name the stopped review's op, and the log already
records that review as unusable. This keeps it a patch (0.3.4). The v0.4
"incomplete review as an outcome" can later record the same thing as a
distinct outcome without changing what D1 admits.

D6. The correction's start tree is the stopped review's tree, or one
that changes logged since then reached, under the existing accepted-set
rule (`onAcceptedTree`). Nothing changes there.

D7. A stopped review's findings are not recorded findings, so `overrule`
does not apply to them. The owner drops a finding by deleting it from
the file before `correct`. `close --finished` is unaffected: a stopped
review never passes, and the gate it was meant to be is still owed.

D8. Back-up stays available. The notice and `status` print both
recoveries: correct from the kept file, or back up and review again.

Out of scope: task reviews. A stopped task review's findings already go
to `task-review.<opId>.incomplete-findings.md`, and the coordinator
answers them in the task file. There is no `tl` step to feed.

## What the task would cover

- The new fact in `CommandChecks`, read only when the awaited step is
  an unusable review. A handoff that cannot be read is refused with its
  path in the message; it does not crash.
- `awaitsCorrectionAfterStop` and `correct`'s state rule; the refusal
  for a stopped review with no findings names back-up as the recovery.
- The brief's stopped-review paragraph (Format).
- The notice and `status` recovery text.
- Tests: a correction after each of the four unusable outcomes with the
  marker. Refusals for an unusable review without the marker, for one
  with the marker but no findings, and for an undecodable block. The
  schedule after such a correction in three cases: an earlier usable
  review, none, and the stopped review as the gate. The correction
  limit. The brief text. Each new test is proved with a mutant (test-first).
- A dogfood run on a provoked stop. The R1 and R6 rules make a natural
  stop rare, so the task review should rule on how to provoke one (for
  example, a fixture client whose final message ends with the marker).

## Owner rulings (2026-12-09)

Q1. A patch (0.3.4): no new event and no log format change (D5).

Q2. Only a review whose final message holds the marker qualifies (D1).
An unusable review whose findings block decodes without the marker does
not.

Q3. The correction counts against `maxCorrections` like any other.

Q4. The brief gives the marker's reason only. The checks the reviewer
reported as not runnable wait for v0.4's outcome (#7).
