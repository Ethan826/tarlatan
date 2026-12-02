# `tl task review`: implementation plan (v0.3.0)

> **For agentic workers:** each slice runs as one tarlatan dogfood cycle.
> The coordinator drafts the slice's task file from this plan, a fresh
> reviewer reads it against the code (by hand until slice 1 lands; with
> `tl task review` itself from slice 2 on), the owner confirms its
> rulings, and `tl` runs implement, the owner's check, and review and
> correct. Everything a task cites lies inside the worktree.

**Goal:** a task file can be reviewed by Codex before `session open`,
the owner's rulings on it carry forward by path into the session, and
`session open` reports, or when configured requires, a usable review at
the task's digest.

**Spec:** [the design](2026-12-02-task-review-design.md), approved by
the owner on 2026-12-02, with [its review](2026-12-02-task-review-design-review.md).

## Global constraints

- Decision-core layering, Effect v4, TSDoc on every export, no casts or
  lint-disable comments (AGENTS.md).
- Log format levels: each event has a minimum format (1, 2 or 3); an
  append raises the log to the highest minimum in its batch; no v0.2
  event ever raises a log at 2 (design "The log").
- No change to how v0.2 events decode or fold.
- The process gate: no new process module; the task review launches
  Codex through the existing client runner.
- CHANGELOG lines under "Unreleased" in each slice.

## Slice 1 (dogfood-17): log format levels, `task review`, `task status`

1. **Format levels.** Replace the yes-or-no `raisesLogFormat`
   (`src/domain/store-version.ts`) with `formatNeeded(event)`; Runtime's
   append raises to the batch's highest; `knownLogVersion` 3. Tests: a
   v0.2 event appended to a log at 2 leaves it at 2; a format-3 event
   raises 1 or 2 to 3 in its own transaction; v0.2.3 (the release
   worktree, as a fixture of its decoder's verdict) refuses a log at 3.
2. **Events.** `TaskReviewIntended`, `TaskReviewLaunched`,
   `TaskReviewRecorded` (format 3), with the rollout events naming a task
   review.
3. **`tl task review <file> [--include <file>]...`** by the design's
   launch protocol, steps 1 to 8: rules (`TaskReview` command:
   lock, held restore, worktree check, no non-quota hold), pin, Codex home
   and login, published copies and digests, intent, launch, rollout,
   record. Classification and findings reuse the reviewer's.
4. **The task-review brief** (Format): the five questions, the embedded
   task, the include copies' paths, the stop rule, read only the worktree
   and the includes. Task rulings in force are added in slice 2.
5. **`tl task status <file>`** (read-only): reviews by digest, usable or
   not, incomplete ones, other paths with the same bytes.
6. **`tl next`** lists `task review`.

## Slice 2 (dogfood-18): task rulings, `session open`, briefs

1. **`tl task ruling add --task <file> --text <text> [--supersedes <id>]`**
   (`TaskRulingAdded`, format 3; ids `T1..` per path; supersedes within
   the path); allowed with or without an open session.
2. **The task-review brief** lists the task rulings in force.
3. **`session open`** copies the rulings in force for the task's path
   (in the open batch, `R1..Rn`, supersedes translated, `fromTaskRuling`,
   format 3); prints the usable review at the digest, the reviewed and
   current HEAD, and unruled findings; refuses with `TaskNotReviewed`
   when `taskReview.required` (a refusal with its exit code).
4. **Configuration**: `taskReview: { client: "codex", required }`.
5. **Briefs**: the implement and correct briefs gain the denial rule
   (route within the worktree, stop on the effect); the review brief
   gains the stop half; the brief tests that pin bytes change, listed.
6. **`status`** shows the open session's task review state.

## Outside the repository

- After slice 2: the coordinator offers each target `taskReview` and the
  workflow (draft, `tl task review`, `tl task ruling add`, edit, review
  again, `session open`), between sessions, with v0.3.0.
- The coordinator's own drafting moves to `tl task review` from slice
  2's task onward.
