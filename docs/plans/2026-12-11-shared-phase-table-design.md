# One phase table for a command's admission and for `next`

Design note, 2026-12-11. Status: draft for the owner; nothing here is
approved or built. Read-only drafting at `assisted` 5f679af; no test,
client or `tl` command was run, so every statement about behavior is read
from the code at the cited line. The roadmap item is "`next` and the
commands share one phase order" (v0.4).

## Intent

Owner ruling R9 of dogfood-27: `next` reports what the command reports,
phases included. A command checks in phases and stops at the first one
that refuses. `next` rebuilds that order in its own modules
(`src/program/next-checks.ts`, `next-lines.ts`, `next-line-steps.ts`,
`next-editor-checks.ts`, `next-close-head.ts`), and each rebuild is a
second copy that a gate review then finds out of step. The inventory
(`research/next-phase-inventory-2026-12-08.md`) listed fourteen gaps.
Dogfood-28 closed the verdict-level ones the tree can observe and named
the presumed set. This note designs the structural fix: each command's
order is one value, and both the command and `next` run it.

### The fourteen gaps today

V marks a gap that can flip the verdict. Paths are under `src/`.

| # | Gap | Today | Evidence |
|---|---|---|---|
| 1 | close --finished: `HeadMoved` beside `WrongState` | closed (dogfood-28) | `program/next-checks.ts:75`; `program/next-close-head.ts:93-94`; command `program/handoff.ts:179-184` |
| 2 | Codex implement, correct: pin stops before the rules | open | command checks the pin in `observe`, before any reading (`program/attempt-checks.ts:76`, `implement.ts:122`, `correct.ts:190-193`); `next` appends it after the rules' reasons (`features/next-editor.ts:42-54`, `program/next-lines.ts:86-89`) |
| 3 | Codex implement, correct: preparation reasons beside a first-check refusal | open | preparation runs after the snapshot check (`program/attempt.ts:142`, `:218-224`; `codex-editing-launch.ts:73-74`); same append in `next` |
| 4 | Codex preparation stops at its first failure | open | `features/next-editor.ts:81-91` lists pin, writable paths and home or login together |
| 5 V | Codex review: pin, home, login | closed | `program/next-line-steps.ts:53-58`, `:87-94`; `features/next-phases.ts:51-63` |
| 6 V | task review: pin, login | closed | `program/next-line-steps.ts:52`; command `task-review-checks.ts:40`, `task-review.ts:127` |
| 7 V | close --finished reads its own HEAD | closed | `program/next-close-head.ts:54-63`; `status-checks.ts:74-89` |
| 8 | task review under a hold | closed | `program/next-checks.ts:126-128`; command `task-review-checks.ts:43` |
| 9 | retry under another hold: `WorktreeCheckFailed` added | open | command judges the hold on presumed checks (`program/restore-admission.ts:131-133`); `next` gives retry no log phase (`next-checks.ts:144-149`) and judges on status's readings (`:70-81`) |
| 10 V | construction (setup) | presumed, stated | `format/next.ts:47-49` |
| 11 V | file reads, preparation, `restorer.precheck` | presumed, stated; correct's stopped-review read is modeled | `format/next.ts:47-49`; `program/next-line-steps.ts:70-84` |
| 12 | `WorktreeCheckUnrun`, `AttributeSourcesUnread` shown as `WorktreeCheckFailed` | open | command fails with the typed error (`program/worktree-reading.ts:48-56`); status flattens it (`status-session-reads.ts:79-90`) |
| 13 | review with none scheduled: `next` judges by Codex | open | `program/next-checks.ts:198-202`; command uses the policy's gate client (`review.ts:100-101`, `features/review-schedule.ts:73-76`) |
| 14 | the log phase | closed (dogfood-27) | `program/next-checks.ts:115-129` |

`src/program/README.md:171` lists the same open set (#2 to #4, #9, #12,
#13).

A fifteenth, found while reading for this note and not in the inventory.
On a Codex `implement` or `correct` line `next` judges the Codex home as
status does (`program/next.ts:116`, `next-editor-checks.ts:62`), and
status's judgment refuses an absent directory
(`program/codex-home-judged.ts:50`; `features/codex-home.ts:80-81`). The
command creates what is missing and then judges
(`program/codex-home.ts:132-145`, called at
`codex-editing-launch.ts:74`). With the login present and `home/` absent,
`next` should say `refused (CodexHomeRefused)` where the command would
go on: a false refusal. Dogfood-28 fixed this for the reviewer (task
review F3) and left the editor. Read from the code; not run.

## Goals, non-goals, anti-goals

Goals:

- Each command's phase order exists once, as a pure value in Features.
  The command's admission and `next` both run it through one interpreter
  in Program.
- Gaps #2, #3, #4, #9, #12, #13 and the fifteenth close because the
  second copy is gone, and #10 and #11 become named entries in the
  table.
- `next`'s text and JSON are byte-identical wherever its verdict already
  agrees with the command. Stated here and tested (migration, slice 3).
- The presumed set is derived from the tables and checked against the
  one line `next` prints.

Non-goals: new `next` lines for flags (`review --client`, `close
--without-gate`, `check --again`); observing anything now presumed;
pacing in `next`; changing what `status` reads or shows.

Anti-goals: no change to any refusal's meaning, tag, payload or order
within a phase; no change to any command's outcome, exit code or
output; no change to the project log, the ledger or any state file; no
read in `next` beyond the two dogfood-28 allowed (the Codex home and
close's HEAD); no lock, append or file creation in `next`.

## Approaches

A. Phase tables and one interpreter (recommended; the roadmap's plan
   and the inventory's sketch). Costs a refactor of every command's
   admission. The presumed set becomes a list a test can read.

B. Keep both implementations and add only the parity oracle below. It
   is the cheapest, and it detects drift; it does not prevent it. The
   oracle is slice 1 of A in any case.

C. `next` runs the real command over stub capabilities (no lock, no
   append, writers that pass). It reuses the command's code as it is.
   Rejected: a stop cannot be attributed to a phase, a write hidden in a
   reading step is stubbed without being named, and "takes no lock,
   appends nothing, creates no file" (dogfood-14 ruling 1) then rests on
   an audit of every capability instead of on a list.

## The design

### Needs, readings and phases

A *need* is one thing a phase requires: a fact Program reads (the
worktree check, the installed pin, the Codex home) or a step Program
takes (the lock, the settle step, the snapshot). `Needs` is a closed
vocabulary in Domain, registered as AGENTS.md "Closed vocabularies"
requires. A *phase* is a named stop point: the needs it reads, in order,
and a pure judge over the state and the readings so far. A command's
table is its ordered phases.

```ts
// Domain
export const Needs = { Setup: "Setup", Lock: "Lock", Attest: "Attest",
  Settled: "Settled", Worktree: "Worktree", /* ... */ } as const
export type Need = (typeof Needs)[keyof typeof Needs]

// Features
export class Observed<A> extends Data.TaggedClass("Observed")<{
  readonly value: A }> {}
export class Presumed extends Data.TaggedClass("Presumed") {}
export type Reading<A> = Observed<A> | Presumed

export class PhaseRefused extends Data.TaggedClass("PhaseRefused")<{
  readonly reasons: Arr.NonEmptyReadonlyArray<Refusal> }> {}
export class PhaseFailed extends Data.TaggedClass("PhaseFailed")<{
  readonly failure: OwnCheckFailure }> {}  // CodexPinUnverified, ...

export interface Phase {
  readonly name: PhaseName
  readonly needs: ReadonlyArray<Need>
  readonly judge: (state: SessionState, facts: Facts) =>
    Option.Option<PhaseRefused | PhaseFailed>
}
export const phasesFor: (command: SessionCommand, state: SessionState) =>
  ReadonlyArray<Phase>
```

`Facts` holds one `Reading` per need read so far. The rule phases keep
today's rules untouched: their judge builds a `CommandChecks` from the
readings, each unread or presumed need at the passing value
`presumedChecks` already gives it (`program/command-start.ts:168-178`,
which moves to Features), and asks `allowed`. The hold and log phases
are the same two guards as `requireUnheld` and `requireFromLog`
(`command-start.ts:189-217`): when `holdRefusals` or `logRefusals` is
non-empty, every reason of the rules on the readings so far. The own
checks (a Codex pin's trust, writable paths, the home, the login) are
phases whose judge returns the typed failure the command fails with
today. The table is a function of the command and the state because
some phases exist only in some states (correct's stopped-review read,
back-up's admission snapshot, `restore-admission.ts:150-170`).

The table of a launch, read from `program/attempt.ts:124-224`,
`attempt-checks.ts:70-92`, `implement.ts:138-163`, `correct.ts:175-232`,
`review.ts:193-213` and `codex-editing-launch.ts:67-95`:

| Phase | Needs, in order | Stops with | In `next` |
|---|---|---|---|
| Setup, Lock | Setup, Lock | a typed failure | presumed |
| Hold | none (the log) | rules, when held | judged |
| FromLog | CheckFacts, Attest, StoppedHandoff | rules, when the log rules refuse | Attest presumed |
| Settle | Settled | a ledger failure | presumed |
| StoppedRead (correct) | StoppedHandoff | `StateFileFailed` | judged |
| ClientPin | PinTrust | `CodexPinUnverified` | judged |
| Copy (review) | SinceLastCopy | a file failure | presumed |
| FirstCheck | Reports, Holds, Worktree, InstalledPin | rules; a read failure | judged |
| Snapshot | Snapshot | rules | undecided |
| Inputs | TaskFile, or Findings and Patches | typed failures | presumed |
| WritablePaths (Codex editor) | TestCommands | `WritablePathsNeedClaude` | judged |
| Home (Codex) | CodexHome, HomeCreated | `CodexHomeRefused`, else `CodexLoginMissing` | judged; creation presumed |
| Launch files | StartTree, TestLaunch, Profile, Scratch | typed failures | presumed |
| Admission | Pacing | `QuotaHeld`, `WaiverRefused` | presumed |

The other commands are shorter: close --finished is Hold, FromLog,
Settle, FirstCheck with no HEAD, CloseHead, Snapshot
(`handoff.ts:173-190`); task review is ReviewPin, Hold, Rules,
Uncommitted, Login (`task-review-checks.ts:40-57`, `task-review.ts:127`);
retry and back-up are Hold, FromLog, Rules with the worktree, Snapshot
for back-up, Precheck (`restore-admission.ts:131-140`,
`restore-command.ts:86`); `check` is its three phases
(`check-admission.ts:54-120`); the owner commands are one rule phase.

### How a command runs its table

Program gets one interpreter. It walks the phases; for each it runs the
readers of the needs not yet read, in the listed order, then the judge;
it stops at the first stop and never runs a later reader.

```ts
// Program
type Observer<E> = { readonly [N in Need]:
  (facts: Facts) => Effect.Effect<ReadingOf<N>, E> }

export const runPhases = <E>(phases: ReadonlyArray<Phase>,
  state: SessionState, observer: Observer<E>) =>
  Effect.reduce(phases, walking(noFacts), (walk, phase) =>
    Match.valueTags(walk, {
      Stopped: () => Effect.succeed(walk),
      Walking: ({ facts }) => stepped(phase, state, facts, observer),
    }))
// Passed { facts } | Stopped { phase, stop } with stop one of
// PhaseRefused, PhaseFailed or ReadFailed { failure: E }.
```

A command builds its observer from its capabilities (the worktree
check, `pinReading`, `applySettle`, `takeSnapshot`, the editor's
preparation), calls `runPhases`, and turns a stop back into the failure
it raises today: `PhaseRefused` into `CommandRefused`, `PhaseFailed` and
`ReadFailed` into the typed error itself. On `Passed` it takes the
payloads it needs later (the session, the snapshot, the prepared launch)
from `facts`. `requireLogPhase`, `requireUnheld`, `requireFromLog` and
the repeated `requireAllowed` calls go away. The command's observer type
has no `Presumed`: only `next` may presume.

What runs before the lock (the facade's construction, `waiverNoteOf` at
`handoff.ts:137`, task review's checks before its context is built,
`task-review.ts:186-189`) stays where it is. The table names it as its
leading phases so the presumed set is complete, and the interpreter does
not run it.

### How `next` runs the same table

`next` calls `runPhases` with a second observer and renders the result:
`Passed` as allowed (with `--waive` as today), a stop as `NextRefused`
with the refusal tags or the failure's tag, as dogfood-28 ruling 4 does
for close's HEAD. Each entry of `next`'s observer is one of three
kinds, and the entry list is the whole difference between `next` and the
command:

- the command's own reader (close's HEAD through `readSessionHead`, the
  Codex home reading);
- status's reading of the same fact (the worktree check, the pins, the
  holds, the reports and briefs, the kept trees);
- `Presumed`, for the needs in the presumed set, and the awaited
  snapshot for the undecided ones.

The client a line is judged for comes from the function the command uses
(`editingChoiceOf`, `reviewChoiceOf`), so `providerOf` and its
`legacyPolicy.gate` default go. `logPhaseRefuses`, `withSteps`,
`withEditorRefusals`, `withCloseHead` and `checksFor` are deleted.

### A phase `next` cannot observe

Each need carries its standing for `next`: observed, presumed or
undecided. The text keeps its one line (`format/next.ts:47-49`),
unchanged. A contract test derives the set of presumed and undecided
needs from every command's table, maps each to its word in that line
(setup, settling, file reads, preparation, admission), and fails in
either direction: a presumed need with no word, or a word no need
carries. Whether a line also names its own presumed phases, in `--json`
or in text, is open question 2.

### Each remaining gap, by construction

- #2: ClientPin precedes FirstCheck, so the first stop is the pin alone.
- #3, #4: WritablePaths and Home come after FirstCheck and Snapshot and
  stop one at a time; the interpreter cannot append.
- #9: retry's table starts with the same Hold phase the command runs, on
  presumed readings; the worktree is not read before it.
- #12: the Worktree reader's failure is a `ReadFailed` stop, shown by
  its tag. Status keeps the unrun failure beside its flattened verdict
  so `next`'s observer can return it.
- #13: one function chooses the reviewer.
- Fifteenth: the Home phase's judge is the one the command uses, with
  creation presumed, as `reviewerHomeRefusals` does for the reviewer
  (`features/next-phases.ts:111-118`).
- #10, #11: unchanged in effect; each is now a named need whose standing
  is `Presumed`, covered by the contract test.
- Carried from dogfood-28 (an eager judgment behind a thunk): laziness
  is the interpreter's, tested once with counting observers.

## The parity claim

Fix a command `c` that `next` displays, with the arguments it displays,
and a world `w`: the log, the configuration and every fact a reader can
return, at one instant. Let `w'` be `w` with every presumed need at its
passing value and every undecided need awaited. Let `stop(c, w)` be the
first stop of `c`'s table in `w`, or none.

1. Command: the command's admission outcome in `w` is `stop(c, w)`.
2. `next`: its line for `c` is `stop(c, w')`, rendered.
3. Parity up to presumption: if no presumed or undecided need stops
   `c` in `w` at or before the phase of `stop(c, w')`, the command's
   outcome equals `next`'s line: the same class (allowed, refused,
   failed) and the same tags in the same order.
4. No false refusal: if `next` refuses, the command does not get past
   admission. This needs every judge to be monotone: turning a presumed
   need into any real value never turns a stop into a pass.
5. If `next` allows, the command stops in admission only at a phase
   that reads a presumed or undecided need.

Blind spots. The claim is about one instant; `next` holds no lock, so
the world can change before the command runs. It covers only the lines
and arguments `next` displays. The steps before the lock are named but
not interpreted. The oracle runs on the test harness; production wiring
of the two observers can still differ, which one wiring test per
observed need must cover (as `next-close-head-production.test.ts` does
for HEAD). When a presumed need stops the command first, the claim says
nothing about the reasons.

### Restrictions the table adds

| Restriction | Why believed harmless | Challenge |
|---|---|---|
| The order depends on the command, its flags and the log's state only | every guard read so far is one (`holdRefusals`, state rules) | a phase whose presence depends on a fact read midway; the builder checks each command and gives such a phase a `when` over earlier readings |
| A presumed need has one passing value | `presumedChecks` has one for each field | HEAD and `stoppedReview` have no neutral value; they are never presumed, only observed or absent |
| One stop per phase | rule phases report every reason together, own checks one | back-up's `inTurn` chain (`features/command-rules-matrix.ts:185-191`) stays inside one rule, unchanged |
| Home creation is presumed while the existing entries are judged | dogfood-28 ruling 2 does this for the reviewer | a directory that exists but cannot be entered: must refuse in both |

### The bounded oracle

Nothing below has been run. It is the test that would back claims 1 to
5, written per adversarial-procedure-review.

World model (test code, not read from the tables). Base logs: no log;
`OpenNoAttempt`; awaiting a handoff after a usable implement, after a
review asking for changes, after a passing review, after a stopped
review with and without findings; `Interrupted` with one ended attempt;
`Rejected`; awaiting close with the gate met and owed; corrections
exhausted. Each with no hold, a held retry and a held back-up where the
state allows one. Policies: the default, Codex editing, a Claude gate.
Deviations, one closed list: the worktree check unready, unrun, and
unread at HEAD; HEAD moved, and unreadable with each tag; close's HEAD
differing from status's; the installed pin off, per client; the review
and editing pin untrusted; a quota hold and a non-quota hold; reports
not intact; the stopped-review read failing; checks configured with
none standing; the Codex home with `home/` absent, an unsafe entry, no
login; a test command naming `writablePaths`; a kept tree missing; the
process listing unreadable.

Bounds. Exhaustive, not sampled: every base, hold and policy with no
deviation, with each single deviation, and with each pair. Pairs are the
bound that matters, because a first-stop order is settled by which of
two stopping phases wins. Beyond that, fast-check worlds with up to four
deviations through `it.prop`, a fixed seed and a stated run count, as
`test/features/standing-gate-property.test.ts` does. The file gets its
own stated timeout (roadmap, "A property test near the default
timeout").

What it compares, per world and per displayed line: the command run
through Program on a copy of the world, with the presumed needs made to
pass (`--attest` given, files present, the lock free), against `next` on
the same world: outcome class and exact ordered tags, with dogfood-28's
tag-aware comparison (`test/program/next-order-fixtures.ts`). A second
pass makes one
presumed need fail and asserts claims 4 and 5 only. Also asserted: the
log position and the ledger are unchanged after `next`, and no reader of
a phase after the stop was called.

Its own gate (gate-integrity 3 and 7): a floor on the lines compared;
for every command and every phase not presumed, at least one world
stops there (the phase list read from the tables, both directions:
every `SessionCommand` tag has a table); a named member check
(`implement` stopped at `ClientPin`). Once the commands run the
interpreter the oracle shares it, so claim 1 is backed separately:
slice 1 records each command's outcome on every enumerated world from
the hand-sequenced code, and later slices must reproduce that corpus.

### Distinguishing examples

| Example | Separates the claim from | Today |
|---|---|---|
| Codex implement, pin untrusted, HEAD moved: the command says `CodexPinUnverified` | "both refuse" (weaker; true today) | `next` should show `HeadMoved, CodexPinUnverified` (#2) |
| review awaiting a handoff, no `--attest`: `NotAttested`; `next` allowed | parity with nothing presumed (stronger; false by design) | holds |
| since-last copy missing and HEAD moved: the command fails on the copy; `next` says `HeadMoved` | "a refused line shows the command's reasons" (stronger; false) | claim 4 holds, 3 is silent |
| Codex implement, login present, `home/` absent: the command goes on | one-way parity, allowed implies passes (weaker) | `next` refuses (the fifteenth) |
| retry under a held back-up, worktree check failing | "same reasons as a set, plus extras" | `next` adds `WorktreeCheckFailed` (#9) |
| close --finished in `OpenNoAttempt` with a failing HEAD reader: `WrongState`, zero reads | "right verdict, any number of reads" | holds (dogfood-28) |
| `WrongState, CheckRequired` on a review | equal sets in any order | holds (dogfood-28 guard) |

Claims ledger: 1 to 5, the laziness property, "`next` writes nothing"
and the presumed-line contract are each **argument, not yet checked**
until the tests above exist. No independent reviewer has tried to break
this design; that review is owed before approval.

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Ordered phases, the first that stops decides | A decision table with the First hit policy (OMG, Decision Model and Notation); guards tried in document order in a statechart (Harel 1987; W3C SCXML) | Adapted: rows are evaluated in sequence with reads between them, not over a fully known input |
| The table as data with two interpreters | An interpreter over a first-order description (Swierstra, "Data types a la carte", 2008); needs listed without running, as a free applicative allows (Capriotti and Kaposi 2014) | Adapted: a list of steps with declared needs, not a monad |
| Reading each need once, and only when reached | Call-by-need; Effect's `Effect.cached` and `Cache` | Faithful |
| A presumed need judged at its passing value | Tarlatan's own `presumedChecks` (dogfood-8b, dogfood-22), unchanged | Invented, already in use. Standard alternative: Kleene's three-valued logic, where a presumed need makes the verdict unknown. Cost: the lock and `--attest` are always presumed, so every line would read unknown |
| Claim 4, monotone judges | Monotonicity of connectives in Kleene's strong logic (Kleene 1952) | Adapted: used as a property to test, not proved |
| The parity oracle | Differential testing (McKeeman 1998); property testing (Claessen and Hughes 2000); bounded exhaustive checking on the small-scope hypothesis (Jackson 2006) | Faithful |
| The recorded corpus for claim 1 | Characterization tests (Feathers 2004) | Faithful |

The one invented row is existing behavior the commands already depend
on. This design adds no new rule to it.

## Migration

Each slice passes `bun run check`, `bun run test` and `bun run docs`
and can ship alone. No slice changes an on-disk format.

1. The oracle and the corpus, tests only. The seven open disagreements
   are pinned exactly, each row naming its gap, in a list that may only
   shrink (question 4). No release needed.
2. `Needs`, `Phase`, `phasesFor` for every command and `runPhases`, not
   wired. Guards: pure tests of each table against a hand-written
   reference order; counting-observer tests of the interpreter; the
   lint fixture for the new vocabulary. No behavior change.
3. `next` over the tables; the five `next-*` judging modules go. The
   pins of slice 1 empty for #2 to #4, #9, #13 and the fifteenth.
   Guards: the oracle; the eight goldens under `test/fixtures/next/`
   and every existing `next` test, unchanged except where one pins a
   listed disagreement. Patch, on the precedent of 0.3.1, which changed
   `next`'s verdicts in a patch (`CHANGELOG.md:350-357`).
4. The owner commands, the closes, `change` and `check` onto the
   interpreter. Guard: the corpus. Patch.
5. close --finished, task review, retry and back-up. Guard: the corpus;
   the HEAD read-count tests. Patch.
6. implement, correct and review. Guard: the corpus; the launch
   protocol's existing tests. Patch.
7. #12 (status keeps the unrun failure), the presumed-line contract
   test, any per-line presumed output, the last pin removed and the
   list deleted. Minor (v0.4.0) if `--json` gains a key or the text
   changes; otherwise patch.

Slice 3 comes before the commands so that the oracle judges `next`
while the commands are still hand-sequenced and independent of the
table.

## Open questions for the owner

1. An unscheduled review whose policy gate client is Codex with an
   untrusted pin: the command stops at `CodexPinUnverified` before
   `WrongState` (`review.ts:201-203` runs before the first check).
   Under R9 `next` would show that, which reverses dogfood-28's
   correction 4 for that policy. Recommendation: follow the command.
2. Should a line name the presumed phases its own verdict rests on?
   Recommendation: text unchanged; `--json` gains an optional
   `presumed` list per line in v0.4.0.
3. #12: show `WorktreeCheckUnrun` and `AttributeSourcesUnread` on a
   line while status still shows the check as failed? Recommendation:
   yes; it is what the command reports.
4. The pinned list of known disagreements in slice 1 is an exemption
   channel. Recommendation: allow it, exact per row and shrink-only,
   deleted in slice 7; the alternative is to land slices 1 and 3
   together.
5. The fifteenth gap is a false refusal in a released version. Fix it
   alone in a patch now, or with slice 3? Recommendation: with slice 3,
   unless a target meets it.
6. Should the facade's construction move under the interpreter later,
   so setup stops being a blind spot? Recommendation: no; it is presumed
   and first.

## Prior-art lessons

From `docs/plans/2026-11-23-prior-art-lessons.md`, "Pacing and
admission": "A missing reading must hold, not fall back to fixed caps"
applies as the rule that only `next`'s observer may return `Presumed`;
the command's observer type cannot. "Fail closed on a reading that is
stale" is why admission stays presumed in `next` and is not estimated.
No other row applies.

## Left to the builder

The exact need list per command; how `Facts` is typed so a judge sees
only the needs its phase declared; whether `check`'s `phased` rule
(`features/command-rules-check.ts:61-68`) folds into the table or stays
inside one phase; file splits under the 250-line limit.
