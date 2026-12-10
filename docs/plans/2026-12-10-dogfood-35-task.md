# Dogfood-35: a timed-out check does not satisfy the gate

## Task

A check command that passes its `timeoutSeconds` ends `TimedOut`
(`endingOfRun`, `src/features/check-outcome.ts`), and `checkOutcome`
then records the check `Failed`, as if the command had run to a verdict
and failed. A `Failed` check is completed (`isCompleted`,
`src/features/check-admission.ts`), so it satisfies `CheckRequired`
(`satisfiedOn`, `src/features/command-rules-checked.ts`), refuses a
rerun with `AlreadyChecked`, and stands in the review brief's "Checks on
this tree". Waxwing-10 hit this: check op `mxgtlal8-b1cr1y`, its
`verify` command stopped at its 7,200 s limit with nothing failed, the
check was recorded `Failed`, and `CheckRequired` let the next review
launch (roadmap, "Carried from Waxwing-10", first item, on `main` since
`6aef944`; that record is the evidence this task needs).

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

1. **Shape (owner, 2026-12-10).** A read-only reason `TimedOut`,
   documented as `Interrupted` is (only ever read, never appended). The
   persisted vocabulary does not widen (task review F4): the schema
   that decodes and encodes `CheckEnded` in the log accepts exactly what
   0.3.4 accepts, `Interrupted` included as today, and refuses a
   `CheckEnded` holding `NotRun(TimedOut)`. The read outcome is its own
   schema (the persisted outcome or `NotRun(TimedOut)`), used only by
   what is printed. One pure function in Features gives a check's read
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
   in the log, those 0.3.4 ended included. Targets still upgrade between
   sessions (roadmap, "Versioning"); as compatibility behavior, a
   session opened under 0.3.4 and continued under this build, whose
   current tree's only check timed out, owes `tl check` or `tl check
   waive` again. Say so in the CHANGELOG entry.
4. **`await` (owner, 2026-12-10, task review F3).** `tl await
   <checkOpId>` keeps its JSON shape, `{_tag: "CheckEnded", opId,
   outcome}`, with no entries; only `outcome` is the read outcome. Both
   paths that return an end do so: a poll that finds `CheckEnded`, and
   the reread after the launcher is gone. An `await --timeout` that
   expires while the check still runs is `AwaitTimedOut`, as today.
5. **`tl check`'s output and exit.** `tl check` prints the read outcome,
   so a check that timed out prints `NotRun(TimedOut)`, and exits as it
   does today for a `NotRun` (`cli-check-run.ts`: a result is printed
   and exits 0, except `OutputUnpublished`). Its entries still show each
   command's own ending, `TimedOut` among them.
6. **Precedence.** The recorded outcome decides first: `NotRun` with any
   recorded reason (`CommandLost`, `SetupFailed`, `OutputUnpublished`,
   `ExportFailed`) stays that reason even when a command timed out. Only
   a recorded `Failed` is read again.
7. **Output.** `status`, `await` and `tl check` print JSON; no human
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
| `status`: `latest` is the timed-out check as `NotRun(TimedOut)`; `satisfied` is absent, or the earlier satisfying check of the tree when there is one. `tl check` prints `NotRun(TimedOut)` with each entry's own ending and exits as for a `NotRun`; `status` shows each entry's own ending. `await <opId>` prints ruling 4's shape on both return paths. | `satisfied` holding the timed-out check; `Failed` printed; the entries' `TimedOut` hidden; entries added to `await`. |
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
   read outcome replaced by the recorded one in each read site in turn:
   `checkStanding`, `isCompleted`, `status`'s `latest`, `await`'s poll
   path, `await`'s reread path, `tl check`'s result, the brief's
   selection; `TimedOut` overriding a recorded `NotRun`; a mixed check
   read `Failed`; the scan reading only the first entry or stopping at
   the first failure; entries of another op counted; the log codec
   accepting `NotRun(TimedOut)`; `checkOutcome` appending
   `NotRun(TimedOut)`), each with its killing test.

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

### Task review (2026-12-10)

Task review `mxhvij3i-w3iheb` (Codex) read the supervisor worktree at
`86aa287`, which predates the roadmap's Waxwing-10 section (`6aef944`);
`src/` and `test/` are identical there and on `main` (`a491eb0`). It
found seven major and one minor findings. The owner answered F3 and F8;
the coordinator answers the rest. These answers are rulings of this
task.

- F1, dispatch: Dogfood-32's ruling 5 holds. The base is `v0.3.4`
  (`4e66704`); each new test states its expected result there. The
  coordinator verifies dependencies (Bun 1.4.5, Python 3, Node 26 or
  later), readable Git metadata, scratch space and writable
  deliverables, `site/` included, and runs the suite, the base run, the
  mutations and the README humanizer. The production-path fixture runs
  use the real holder and the fake clients; no live client run.
- F2, evidence: The roadmap section is on `main`; the task's opening
  now says what the Waxwing record shows (a check recorded `Failed`
  that let the next review launch), not that a review stopped.
- F3, `await` (owner): ruling 4. The table's `await` row is corrected.
- F4, the log codec: ruling 1. Test: decoding a serialized
  `CheckEnded` holding `NotRun(TimedOut)` from the log fails; one
  holding `NotRun(Interrupted)` decodes as in 0.3.4; the existing event
  golden (`test/domain/check-events.test.ts`) is unchanged.
- F5, sharper cases: Accepted, added to the table's rows:
  - Read outcome: the timeout both before and after an `Exited(1)`; a
    synthetic recorded `Passed` with a `TimedOut` entry reads `Passed`;
    the setup's entry told apart from the commands' (a setup `TimedOut`
    with every command `Exited(0)` stays `NotRun(SetupFailed)`);
    `Interrupted` in the precedence table.
  - Gate: a plain `Failed` and a waiver on separate paths; the close
    fixture otherwise eligible, and `CheckRequired` names the exact
    tree.
  - Admission: `tl check` without `--again`, and `tl check waive`, each
    in its own timeout-only history; with an earlier completed check
    and a later timeout, `AlreadyChecked` names the earlier op for both.
  - Status and `await`: both `satisfied` cases with their op ids; both
    `await` return paths; a check that timed out told apart from an
    `await --timeout` that expires while the check runs; exit statuses.
  - Brief: `checksOnTree` (`src/program/review-checks.ts`) with only a
    timeout gives no section and reads no output; a later check or
    waiver stands; a later timeout leaves the earlier standing check in
    place.
  - Log: a fixed 0.3.4 serialized fixture and its expected fold; with
    fixed ids and timings, the append sequence and payloads of a
    timed-out `tl check` equal the base's; the stored `Failed` asserted
    beside the printed `NotRun(TimedOut)`.
  - Unchanged paths: the base goldens for an ordinary `Failed`, an
    interrupted check, and `OutputUnpublished` (empty stdout, exit 1);
    the brief's lead bytes.
- F6, `next`, close and op isolation: Accepted. `next` agrees with
  `review`, `session close --finished`, `check` and `check waive` on a
  timeout-only history and after a later check or waiver. A finished
  close's `check` field names the standing check or waiver. A
  `TimedOut` entry of another op beside a plain `Failed` check leaves
  that check `Failed`; an unended check with a `TimedOut` entry reads
  as running or interrupted, as today. The gate oracle
  (`test/features/check-gate-judge.ts`) and its event generator learn
  timed-out entries.
- F7, existing tests: The one assertion update allowed is
  `test/program/check-run-real.test.ts:98` (`result.outcome` becomes
  `NotRun(TimedOut)`), with a new assertion that the appended
  `CheckEnded` holds `Failed`; its entry, export, cleanup and output
  assertions stay. The brief's lead (`src/format/brief-checks.ts`,
  golden `test/format/brief-checks-fixtures.ts:17`) stays byte for
  byte, since it describes every check's endings. Format does not
  import Features: Program passes the brief only standing items, as
  today.
- F8, schedule (owner): the roadmap's schedule is renumbered:
  dogfood-35 is this task, the cause on every finding is dogfood-36 and
  `tl codex probe` dogfood-37. Upgrades stay between sessions (ruling
  3).

### Session record (mxhw4s46-9acptj, 2026-12-10)

Closed `finished --without-gate` with the owner's OK, under the Codex
economy (Codex runs the first review and the first gate; later gates run
on Claude). The steps:

| Step | Client | Result |
|---|---|---|
| implement | Claude | Success |
| review 1 (`mxhyg3uw-e2bo42`) | Codex, whole | 3 major, 2 minor; correction 1 |
| review 2 (`mxi0x63p-xtdn59`) | Claude, since-last | no findings |
| gate 1 (`mxi0yoxw-stbsef`) | Codex, whole | 1 major, 2 minor; correction 2 |
| review 3 (`mxi1ktmq-l0ue7e`) | Claude, since-last | no findings |

Review 1's findings: the append and fold checks compared two runs of
the new build instead of fixed 0.3.4 expectations (F1); the CLI close
refusal ran before any review (F2); no CLI assertions for `await` and
no `OutputUnpublished` guard (F3); setup-timeout and `stopOnFailure`
fixtures that did not match their intents (F4); README, CHANGELOG and
the `TimedOut` comment overstating the reading (F5). Gate 1's: the log
guards could not load on 0.3.4 (F1); every recorded-`NotRun` precedence
row held a `Lost` entry, so a timeout overriding a recorded `NotRun`
without one survived (F2); `how-it-works.md` said a timed-out command
never finished (F3).

The owner's check failed once, on the first slice, when
`test/features/session-line.test.ts` timed out at 5,000 ms under a load
average near 190; paired runs showed the base as slow, so it is recorded
in the roadmap ("A property test near the default timeout"). It passed
after each correction (last: 6021 passed, 1 skipped).

Mutations (`~/Desktop/tarlatan-runs/dogfood-35/base-and-mutations.md`,
run on the slice before correction 1): 15 run, 15 killed, every mutant
of Steps item 5 among them; the base run failed every new-behavior test
and passed every guard. After correction 2 the coordinator confirmed on
copies that the split log guards (`test/domain/check-log-codec.test.ts`)
pass on `v0.3.4` (3 of 3), and that gate 1's F2 mutant fails 12 rows of
`test/features/check-read-outcome.test.ts`.
