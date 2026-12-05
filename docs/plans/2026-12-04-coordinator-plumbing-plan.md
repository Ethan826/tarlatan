# Coordinator plumbing: implementation plan (v0.3.0)

> **For agentic workers:** each slice runs as one tarlatan dogfood cycle.
> The coordinator drafts the slice's task file from this plan, `tl task
> review` reviews it, the owner confirms its rulings, and `tl` runs
> implement, the owner's check, and review and correct. Everything a
> task cites lies inside the worktree.

**Goal:** a launch prints one JSON result, `tl await` waits on a
launched step by its end record, and every step's cost is recorded per
model in the log and shown by `status` and `task status`.

**Architecture:** the output change is in Program's launch path and the
Facade; cost decoding is in Format, its arithmetic in Features, and its
record a new format-4 event appended in the end batch; `await` is a
read-only Program loop over the log and the process listing, like
`status`.

**Spec:** [the design](2026-12-04-coordinator-plumbing-design.md),
approved by the owner on 2026-12-04, with its builder check and
adversarial review folded in.

## Global constraints

- Decision-core layering, Effect v4, TSDoc on every export, no casts or
  lint-disable comments; readable-functional-code's limits (250-line
  modules, 80 columns, declaration budgets), enforced by `bun run
  check` (AGENTS.md).
- Log format levels: `LauncherRecorded` and `StepCostRecorded` need
  format 4 (`coordinatorFormat`); `knownLogVersion` becomes 4; no v0.2
  or v0.3 event's format changes; v0.2.x refuses a log at 4
  (`StoreVersionNewer`).
- Printed results: on success, stdout holds exactly one JSON document
  for a launch or a task review, formatted as the printer formats it
  today; on a failure or a usage error stdout is empty, the failure on
  stderr with exit 1 and a usage error with exit 2 (corrected after
  dogfood-19's task review, finding F2).
- The process gate: no new process module; `await` reads processes
  through the existing `ps` capability, extended.
- Each slice adds its CHANGELOG lines under "Unreleased" and updates
  `src/facade/README.md` and `docs/how-it-works.md` where they describe
  what changed.
- After a restructuring inside a slice, `bun run comments -- --rev
  <slice base>` lists no comment lost without a reason.

## Provenance

- Waiting on the log by polling read-only snapshots: SQLite's reader
  isolation (WAL, each read its own transaction), faithful.
- Process identity by pid and start time: the technique `status`
  already uses (`processEvidence`), with the start time as UTC epoch
  seconds and a slack, adapted for the reasons in the design's finding
  3, approved with the design.
- Cost from the clients' own reports: Claude's last `result`
  (`total_cost_usd`, `modelUsage`) and Codex's summed `turn.completed`
  usage, faithful; no estimate.

## Review Focus

- A Claude stream with several results, a repeated total or a cut-off
  last line: dollars from the last decoded result, `endedOnResult`
  false when anything follows it (slice B, the design's oracle 1 cases
  as fixtures).
- A Codex run cut off by its usage limit (`turn.failed`, no
  `turn.completed`): `CostUnreported`, and the step's outcome unchanged
  (slice B).
- A launcher that exited but is not yet reaped (`ps` state `Z`):
  `await` reports it gone, never waits on it (slice C).
- A crashed task review, or one with no launcher start time, already in
  the log: `await` with no `opId` does not choose it (slice C).
- A time-zone change during a step: the launcher still reads as alive
  (slice C: compare epoch seconds, a test rendering `lstart` under two
  zones).

## Slice A (dogfood-19): quiet launches and `--follow`

1. **Quiet stdout.** `implement`, `review`, `correct` and `task review`
   keep calling `show`, which Program's production builder makes a
   stderr writer under `--follow` and a no-op otherwise (changed from a
   new `showProgress` capability by the dogfood-19 task, finding F3). Tests: a launch's
   stdout is one JSON line in both cases; with `--follow` stderr holds
   the stream's decoded lines and today's non-UTF-8 notice.
2. **The announcement.** After the batch holding `Intended` (or
   `TaskReviewIntended`) is appended, the launch writes
   `{"_tag":"Launching","opId":"<opId>"}` on stderr. Test: absent when
   the attempt is refused before `Intended`.
3. **`AttemptRecorded` fields.** Add `rawPath` and `handoffPath` from
   the `ReportRecorded` of the attempt. Test: they name the published
   files.
4. **dogfood-18 follow-ups** (roadmap), each with its test: `task ruling
   add` on a ledger directory whose ancestor lost search permission (the
   owner chooses, in the task's rulings, between comparing the binding
   and running on the recorded target); `tl next` with no project log
   lists `task ruling add`; the CLI test of `session open`'s stderr
   checks both unsettled ids. The lint or review rule for variadic
   functions passed point-free as callbacks is the coordinator's work,
   outside the session, since a session may not change lint
   configuration (dogfood-19 task, finding F3).

## Slice B (dogfood-20): step cost

1. **Format 4.** `coordinatorFormat`, `knownLogVersion` 4, and
   `StepCostRecorded { opId, client, reported }` with `reported` one of
   `ClaudeCost`, `CodexCost`, `CostUnreported` (design section 3).
   Tests: a format-4 event raises a log at 1, 2 or 3 to 4 in its own
   transaction; the v0.2.3 release worktree's decoder refuses it.
2. **Decoders** in Format: Claude's last result and its `modelUsage`,
   and Codex's `turn.completed` usage, from the raw file's bytes, never
   failing on a malformed field. Fixtures copied from the five state
   directories into `test/fixtures/` with the dates and paths they came
   from, covering the Review Focus cases.
3. **Recording.** `StepCostRecorded` in the end batch of every step and
   of a task review; `AttemptRecorded.cost`. Test: one batch holds
   `Finished`, `ReportRecorded` and `StepCostRecorded`.
4. **`status` and `task status`.** Each attempt's cost, the session's
   totals by client, `CostUnreported` attempts and attempts with no cost
   record counted apart; each task review's cost. The status output
   contract in `src/facade/README.md` names the fields.

## Slice C (dogfood-21): `tl await`

1. **The launcher record.** `LauncherRecorded { opId, pid, startedAt }`
   (format 4) in the intent's batch, the start time in UTC epoch
   seconds; the `ps` listing gains a `stat` column and a mode run with
   `TZ=UTC0`. Tests: decoding a zombie row; one launcher rendered under
   two zones gives one epoch.
2. **Selection** (design section 2): an `opId` given or the one launcher
   seen alive; `AwaitOpNotFound`, `AwaitNothingRunning`,
   `AwaitAmbiguous`, `AwaitLauncherUnknown`, `AwaitLivenessUnavailable`.
3. **The loop**: end record, owner's end, launcher gone with the second
   read, `awaitPollMillis` 2,000, `awaitPsFailureLimit` 5,
   `startTimeSlackSeconds` 2, `--timeout`, and a failed log read ending
   `await` with exit 1. Tests against a fake log and
   process table: one per claim A1 to A5 in the design's ledger, and the
   zombie, ps-failure and owner-end-on-re-read cases.
4. **The printed result**, rebuilt from the log, equal to what the
   launch printed. Test: for one attempt, the launch's JSON and
   `await`'s are equal.

## After slice C

Linux CI, the v0.3.0 changelog section stating that a log moves to 4 on
the first v0.3.0 launch and cannot go back, and the release steps wait
for projects 2 and 3.
