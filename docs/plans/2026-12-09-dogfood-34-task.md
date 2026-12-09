# Dogfood-34: a stopped review's findings feed a correction

## Task

A reviewer that cannot finish writes `Review incomplete: <reason>` and
the review is recorded unusable (`Unclassified`, `Crashed`,
`RateLimited` or `MaxTurns`). Since dogfood-33 (owner rulings R3, R5,
R8) the findings it reported are kept at
`<stateDir>/<sessionId>.<opId>.incomplete-findings.md`, but nothing can
act on them: `correct` runs only after a review recorded
`ChangesRequested` (`awaitsCorrection`,
`src/features/session-phases.ts:67`), so it refuses `WrongState`. The
only recovery is to back up and review again, and the findings reach a
corrector only if the owner copies them by hand. Pinnule lost two valid
findings this way (session mxfeoymp-h0ul23).

After this task, `tl correct --findings <file> --waive --attest` runs
after a stopped review that reported findings, as it does after a
review that asked for changes, and the corrector's brief says the review
stopped and why.

Read the design, `2026-12-09-incomplete-review-correction-design.md`
(D1 to D8 and the owner's rulings), and dogfood-33's rulings R3, R5 and
R8 (`2026-12-09-dogfood-33-task.md`, "Session rulings") with their code:
`src/program/review-incomplete-findings.ts` (`reportedFindings`),
`src/features/review-stopped.ts` (`markerNoticed`),
`src/program/status-incomplete-review.ts` (how `status` reads the
stopped review's handoff at its recorded digest) and
`src/format/incomplete-notice.ts` (the recovery text).

Prior art: none beyond the design. The admission follows the existing
prerequisite matrix (`src/features/command-rules-attempts.ts`), and the
new fact follows `CommandChecks`' pattern of facts Program observes
before the pure rules decide (`src/features/command-checks.ts`).

### Input domain

The awaited step is a review (Claude or Codex, `whole` or `since-last`,
the gate or not) recorded `Success`, `ChangesRequested`, `Unclassified`,
`Crashed`, `RateLimited` or `MaxTurns`. Its final message holds the
marker on its own line outside fences and quotes, holds it only inside a
fence or a quote, or does not hold it. Its findings block decodes with
one or more findings, decodes with none, does not decode, or is missing.
Its handoff is at its recorded digest, changed, or missing. An earlier
usable review on the current line exists or does not. Corrections used
are below the limit or at it. The `--findings` file is the kept file,
an edited copy of it, or another file.

Out of scope (do not build): a new outcome or event for a stopped review
(v0.4); parsing the reviewer's not-runnable lines (#7, v0.4); task
reviews (their findings are answered in the task file); `overrule` of a
stopped review's findings; changes to the kept file's name, format or
the conditions under which it is written.

### Rulings for this task (do not reopen)

1. **Admission (owner, 2026-12-09, Q2; design D1).** `correct` is also
   admitted when the awaited step is a review whose outcome is unusable
   (`markerNoticed`), whose recorded final message holds the marker as
   `incompleteReason` finds it, and whose findings block, read without
   the marker, decodes with at least one finding (`reportedFindings`).
   Judge with those functions; do not restate them. Without the marker
   nothing changes: `WrongState`, as today.
2. **The fact (design D2).** The rules stay pure. Program reads the
   awaited review's handoff only when the awaited step is an unusable
   review, through the same reading `status` uses, and gives the rules
   one fact (for example `stoppedReview: Option<StoppedReviewFact>`, or
   a boolean with the reason beside it for the brief). A handoff that is
   missing or not at its recorded digest is already refused by the
   handoff rules (`reportsIntact`); keep that refusal and do not add a
   second. A read that fails for another reason keeps its
   `StateFileFailed`, a failure, as `ownerFindings` does.
3. **The state rule.** A new phase predicate in
   `src/features/session-phases.ts`, beside `awaitsCorrection`, judges
   the awaited stopped review together with the fact; `correct`'s
   `stateIs` and `inState(..., onCurrentTree)` accept either. No other
   command's rules change: `review`, `back-up`, `retry`, `next` and
   `close` behave as today.
4. **Marker and no findings.** A stopped review whose block decodes with
   no findings, or does not decode, is refused with a new refusal (name
   it in the handoff), whose message says the review left no findings
   to correct and gives the back-up recovery as
   `sessionReviewRecovery` prints it. Not `WrongState`.
5. **Findings (design D3).** The owner still gives `--findings`. The
   file is read, published by hash and recorded in `HandoffApproved`
   exactly as today; tarlatan never passes the kept file on by itself.
6. **Log (owner, Q1; design D5).** No new event, no new field and no
   change to the log format. Batch I is the usual one; its
   `ReviewChecked` and `HandoffApproved` hold the stopped review's
   op. A log written by 0.3.3 folds to the same state under this build.
7. **Count and schedule (owner, Q3; design D4, D7).** The correction
   counts against `maxCorrections` (`correctionsLeft` unchanged). The
   schedule (`nextReview`) is unchanged: after such a correction the
   next review is `between` when an earlier usable review exists and
   `first`, whole, when none does; a stopped gate is still owed.
8. **Brief (owner, Q4; design D4).** Claude's and Codex's correction
   briefs, after a stopped review, hold one paragraph saying the
   review stopped before it finished verifying, with the reviewer's
   reason as `status` shows it (its first 300 characters, escaped as
   `shownIncompleteReason` does). Nothing else: not the not-runnable
   lines. After a review that asked for changes the brief is byte for
   byte as in 0.3.3.
9. **Recovery text (design D8).** The launch's stderr line and
   `status`'s `incompleteReview.recovery`, when the stopped review kept
   findings, name both recoveries: `tl correct --findings <the kept
   file> --waive --attest` (after editing the file), or the back-up as
   today. With no kept findings, the text is unchanged. The task review
   line is unchanged.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Admission, through the CLI, for a Claude and a Codex review. A stopped review recorded `Unclassified`, `Crashed`, `RateLimited` or `MaxTurns` (each its own case), with the marker and two findings, admits `correct` with the kept file. Batch I is the usual one and holds the stopped review's op and the file's hash. | Admission keyed on the outcome alone, or on the kept file's presence; batch I that holds another review's op. |
| Refusals: an unusable review without the marker, with the marker only inside a fence and only inside a quote: `WrongState`. The marker with an empty block, and with an undecodable block: ruling 4's refusal, whose message gives the back-up. A changed or missing handoff: the existing handoff refusal, once. Corrections at the limit: `CorrectionsExhausted`. Each refusal appends nothing and publishes nothing. | A fenced marker admitted; `WrongState` for a stopped review with no findings; two refusals for a changed handoff. |
| Unchanged paths: `correct` after `ChangesRequested` (Claude and Codex): state, batch I and brief byte for byte as in 0.3.3. `review`, `back-up`, `next` and `close --finished` after a stopped review: as in 0.3.3. A 0.3.3 log with a stopped review folds to the same state. | Any change in the default path. |
| Schedule after such a correction: with an earlier usable review, `between` on `betweenScope`; with none, `first`, whole; with the stopped review as the gate, a later passing review still owes the gate. Corrections counted include this one. | The stopped review taken as *last*; the gate counted as held; the correction not counted. |
| Brief: after a stopped review with a 400-character, non-uniform reason, Claude's and Codex's correction briefs hold the paragraph exactly once with the first 300 characters escaped; after `ChangesRequested`, no paragraph. Through the production path, the captured brief shows it. | The whole reason; an unescaped control character; the paragraph after a usable review. |
| Recovery: the stderr line and `status` for a stopped review with kept findings name the `correct` command with the kept file's path as one shell word, then the back-up; without kept findings, both are byte for byte as in 0.3.3. | The `correct` command offered when no findings were kept; a path with a space split in two. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md`, the lint configuration or `.claude/`.
2. Read the design and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep files under
   250 lines.
4. Documentation: `docs/how-it-works.md` (the incomplete review
   paragraph and `correct`'s states), `README.md` where it lists when
   `correct` runs, the layer READMEs, the CHANGELOG under "Unreleased".
5. The coordinator: the full suite, the base run, and the mutations
   (admission without the marker check; admission on the outcome alone;
   the no-findings refusal replaced by `WrongState`; the fact read for
   every state; the brief paragraph after a usable review; the
   paragraph with the whole reason; the `correct` recovery offered
   without kept findings; the stopped review taken as *last* in the
   schedule), each with its killing test.

### Rules

As dogfood-32's Rules (which dogfood-33 kept).

### Done when

- Every fact has its test, written before its code, labeled new behavior
  or regression guard, with whether it needs the base stub.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Owner answers (2026-12-09)

Ship as a patch (0.3.4) with the log unchanged; the marker alone
qualifies a review; the correction counts against `maxCorrections`; the
brief gives the reason only.
