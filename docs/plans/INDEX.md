# Index of plans

A file in `docs/plans` that is not listed here is a historical record: a
task, a review, an account, or a shipped design. It is kept for
provenance. Nobody edits a historical file except to mark its status, as
the archived roadmap's banner does, or to append a session's record at
the end of its task file, as [Coordinating a
session](../coordinating.md#accounting-for-the-diff) directs. A task file
becomes historical when its session closes; until then the coordinator
revises it as that page directs. The plan of
record is [the backlog](../backlog.md).

## Live

- `2026-12-25-dogfood-41-decisions.md`: the owner's decisions on dogfood-41.
  It governs the next slices and takes precedence where either design
  below differs from it.
- `2026-12-13-dogfood-41a-design.md`: the finding ledger, as amended by the
  decisions note.
- `2026-12-13-dogfood-41-design.md`: the close rules and the gate budget
  (the 41b rule set), as amended by the decisions note.
- `2026-12-25-triage-docket.md`: the first docket of decisions for the
  owner, with his rulings of 2026-12-26.
- `2026-12-26-measurement-report.md`: the final report of the study
  that compared Claude Code and Codex CLI by role, with
  `2026-12-26-measurement-report-cohort.md` as its table of past launches.
  Codex signed it, and the owner accepted it on 2026-12-26.

## Closed by the docket

The owner ruled on these designs on 2026-12-26. The code builds none of
them as drafted. Test commands, `rg`, and the denial rules, which the
command-set design also covers, shipped in 0.3.0. The first three rulings
below reverse approvals of 2026-12-11.

- `2026-12-11-agent-command-set-design.md`: which commands editors and
  reviewers may run. Killed, except `denyRead`, which is Q10 in the
  backlog.
- `2026-12-11-shared-phase-table-design.md`: one phase table for a command's
  admission and for `next`. Moved to Someday.
- `2026-12-11-mutation-testing-design.md`: mutation testing and the base run
  as commands. Killed.
- `2026-12-11-accepted-set-dossier.md`: statements about the accepted set
  and the holding rule. None is proved. Adopted with a wording fix, which
  is part of Q13 in the backlog.
- `2026-12-16-implementation-panel-proposal.md`: a panel comparing the two
  clients as implementers. Killed.

## Dormant

- `2026-12-09-holder-death-diagnosis.md`: why `tl check`'s holder died on
  another machine (GitHub issue 5). The diagnosis cannot go further
  until the failure recurs on the owner's work machine; nobody is
  collecting data for it.

## References

The coordinator uses these two when a ruling or the admission rules are in
question.

- `2026-11-19-assisted-cycle-plan.md`: the running record of owner rulings
  through v0.3.x.
- `2026-11-15-admission-contract.md`: the owner's ruling on what admission
  may claim.

## Historical, with a note

- `2026-11-14-agent-supervisor-design.md` and
  `2026-11-15-implementation-plan.md`: historical as of 2026-12-25, under
  D4-B, the owner's decision of that day to park pacing and unattended
  operation. The spec of record is
  [docs/how-it-works.md](../how-it-works.md),
  [CHANGELOG.md](../../CHANGELOG.md), and the decisions notes (files
  named `<date>-<subject>-decisions.md`, such as the note of 2026-12-25
  above). Parts B12 to B18 and live test L4 are now in the backlog's
  "Someday".
- `2026-12-09-review-convergence-design.md`: superseded where the dogfood-41
  decisions differ.
- `2026-12-14-measurement/`: the study's frozen procedure. Do not
  modify it; its results and anything named sealed are off limits to
  agents.
