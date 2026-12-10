# Dogfood-35: a timed-out check does not satisfy the gate

## Task

A check command that passes its `timeoutSeconds` ends `TimedOut`
(`endingOfRun`, `src/features/check-outcome.ts`), and `checkOutcome`
then records the check `Failed`, as if the command had run to a verdict
and failed. A `Failed` check is completed (`isCompleted`,
`src/features/check-admission.ts`), so it satisfies `CheckRequired`
(`satisfiedOn`, `src/features/command-rules-checked.ts`), refuses a
rerun with `AlreadyChecked`, and stands in the review brief's "Checks on
this tree". Waxwing-10 hit this: op `mxgtlal8-b1cr1y`, `verify` at
7,200 s, nothing failed, the gate held (roadmap, "Carried from
Waxwing-10", first item; `~/Desktop/tarlatan-feedback/waxwing.md`).

After this task a check in which any command timed out reads as
`NotRun(TimedOut)` everywhere a check's outcome is read. It does not
satisfy the gate, does not refuse `tl check` with `AlreadyChecked`, and
does not stand in a brief. The log is unchanged: `CheckEnded` is still
appended with the outcome `checkOutcome` gives today.

Read `src/domain/check-endings.ts` (`CheckOutcome`,
`CheckNotRunReasons`, where `Interrupted` is "only ever read, never
appended"), `src/features/check-outcome.ts`,
`src/features/check-record.ts`, `src/features/check-liveness.ts`
(`checkStanding`), `src/features/check-admission.ts`,
`src/features/check-status.ts`, `src/features/check-shown.ts`,
`src/features/await-check.ts`, `src/format/brief-checks.ts`,
`src/program/check.ts` and `src/facade/cli-check-run.ts`.

Prior art: none beyond this codebase. The reading follows
`NotRun(Interrupted)`, which is derived from the log and a listing and
never appended. The lessons note
(`docs/plans/2026-11-23-prior-art-lessons.md`) has no row on check
timeouts.

### Input domain

A check's setup is absent, or ended `Exited(0)`, `Exited(n)`,
`TimedOut`, `Signaled`, `NotStarted` or `Lost`. Each command ended
`Exited(0)`, `Exited(n)`, `TimedOut`, `Signaled`, `NotStarted`,
`Skipped` or `Lost`, with `stopOnFailure` on or off. The recorded
outcome is `Passed`, `Failed` or `NotRun` with any reason. The check is
of the open session or another, on the current tree or another, ended or
running or interrupted. A waiver of the tree exists or does not. The log
was written by 0.3.4 or by this build.

Out of scope (do not build): any change to what is appended (a new
event, field, outcome or reason in `CheckEnded`); a change to
`timeoutSeconds`, its default or how a limit is enforced; a change to
how a setup that timed out reads (it stays `NotRun(SetupFailed)`); the
rest of "Carried from Waxwing-10".

### Rulings for this task (do not reopen)

1. **Shape (owner, 2026-12-10).** A read-only reason: add `TimedOut` to
   `CheckNotRunReasons`, documented as `Interrupted` is (only ever read,
   never appended). One pure function in Features gives a check's read
   outcome from its record: the recorded outcome, except that a
   recorded `Failed` with any command entry (`CheckCommandRecorded`)
   ending `TimedOut` reads `NotRun(TimedOut)`. `Passed` and every
   `NotRun` read as recorded. Every reader of a check's ended outcome
   goes through it: `checkStanding`, `isCompleted` (so admission's
   `AlreadyChecked`, the gate and `status`'s `satisfied`), `status`'s
   `latest`, `await` of a check, `next`, the brief's "Checks on this
   tree" and what `tl check` prints. `checkOutcome` and the appended
   `CheckEnded` do not change, so the log is byte for byte what 0.3.4
   would append. A patch release (0.3.5).
2. **Mixed endings (owner, 2026-12-10).** One command timing out makes
   the check `NotRun(TimedOut)` whatever the other commands did, one
   that exited non-zero included: some command never reached a verdict.
3. **Old logs (owner, 2026-12-10).** The reading applies to every check
   in the log, those 0.3.4 ended included. A session open across the
   upgrade whose current tree's only check timed out owes `tl check` or
   `tl check waive` again. Say so in the CHANGELOG entry.
4. **`tl check`'s output and exit.** `tl check` prints the read outcome,
   so a check that timed out prints `NotRun(TimedOut)`, and exits as it
   does today for a `NotRun` (`cli-check-run.ts`: a result is printed
   and exits 0, except `OutputUnpublished`). Its entries still show each
   command's own ending, `TimedOut` among them.
5. **Precedence.** The recorded outcome decides first: `NotRun` with any
   recorded reason (`CommandLost`, `SetupFailed`, `OutputUnpublished`,
   `ExportFailed`) stays that reason even when a command timed out. Only
   a recorded `Failed` is read again.
6. **Output.** `status`, `await` and `tl check` print JSON; no human
   text renders a `NotRun` reason today, and none is added. The reason
   `TimedOut` and the entries' own endings say which commands timed
   out. The doc comments that say a timed-out command fails the check
   (`check-outcome.ts`, `check-endings.ts`'s `TimedOut`) say what it
   does now.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The read outcome, table-driven over the input domain: recorded `Failed` with one command `TimedOut` and the rest `Exited(0)`; with one `TimedOut` and one `Exited(1)`; with `TimedOut` then `Skipped` under `stopOnFailure`: each `NotRun(TimedOut)`. Recorded `Failed` with no `TimedOut`: `Failed`. Recorded `Passed`: `Passed`. Recorded `NotRun` of each reason with a `TimedOut` entry: that reason. A setup `TimedOut`: `NotRun(SetupFailed)`. | Reading keyed on the recorded outcome alone; a `TimedOut` entry overriding a recorded `NotRun`; a mixed check read `Failed`. |
| The gate, through the CLI: after a check whose command timed out, `review` and `close --finished` refuse `CheckRequired` naming the tree; after `tl check` on the same tree ends `Passed` or `Failed` with no timeout, or `tl check waive`, they launch or close as in 0.3.4. | The timed-out check satisfying the gate; a later completed check not satisfying it. |
| Admission: after a timed-out check, `tl check` without `--again` is admitted (no `AlreadyChecked`), and `tl check waive` is admitted. After a completed check, `AlreadyChecked` as in 0.3.4. | `AlreadyChecked` naming the timed-out check. |
| `status`: `latest` is the timed-out check as `NotRun(TimedOut)`; `satisfied` is absent, or the earlier satisfying check of the tree when there is one. `await <opId>` and `tl check` print `NotRun(TimedOut)` with each entry's own ending, and exit as for a `NotRun`. | `satisfied` holding the timed-out check; `Failed` printed; the entries' `TimedOut` hidden. |
| Brief: a timed-out check does not stand in "Checks on this tree"; a later completed check or waiver of the tree does. | The section built from the timed-out check. |
| The log: `tl check` whose command times out appends the same events as 0.3.4 (a `CheckEnded` with `Failed`). A 0.3.4 log holding such a check folds to the same session state; only the read outcome differs. No appended event holds `TimedOut` as a `NotRun` reason. | `NotRun(TimedOut)` appended; a fold that changes. |
| Unchanged paths: checks with no `TimedOut` entry read, gate, admit, print and brief byte for byte as in 0.3.4. | Any change there. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md`, the lint configuration or `.claude/`.
2. Read the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep files under
   250 lines.
4. Documentation: `docs/how-it-works.md` (what a check's outcome is and
   what satisfies the gate), `README.md` where it says what a check that
   fails or times out does, the layer READMEs (`src/domain`,
   `src/features`, `src/format` where the brief's checks are described),
   the CHANGELOG under "Unreleased" with ruling 3's note.
5. The coordinator: the full suite, the base run, and the mutations (the
   read outcome replaced by the recorded one in each reader in turn;
   `TimedOut` overriding a recorded `NotRun`; a mixed check read
   `Failed`; `isCompleted` accepting `NotRun(TimedOut)`; `checkOutcome`
   appending `NotRun(TimedOut)`), each with its killing test.

### Rules

As dogfood-32's Rules (which dogfood-33 and dogfood-34 kept).

### Done when

- Every fact has its test, written before its code, labeled new behavior
  or regression guard, with whether it needs the base stub.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Owner answers (2026-12-10)

Read-only `NotRun(TimedOut)` in a patch, log unchanged; one timed-out
command makes the check not run whatever else failed; the reading
applies to checks already in the log.
