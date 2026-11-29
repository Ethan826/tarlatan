# Dogfood-8c: back-up

## Task

Slice 3 of v0.2.0, the last command
([design](2026-11-25-session-recovery-and-rulings-design.md): "Commands
and events", "Back-up", "The restore", "Status", "Tests the builder must
provide", "Findings of the second review"; [plan](2026-11-25-session-recovery-and-rulings-plan.md),
task 3.4). Dogfood-8b (on `main`, a2f966a) built what `back-up` stands
on, and this task adds the command. The fresh task review is
[beside this file](2026-11-29-dogfood-8c-task-review.md); its findings
are folded in below.

What 8b already does, verified by the task review:

- the events `BackUpRequested`, `BackedUp`, `BackUpIncomplete`,
  `BackUpUnverified` and the targets `BackUpToOpen`, `BackUpToAttempt`
  (`src/domain/session-events.ts:234-301`), folded: `BackUpRequested`
  sets the hold, `BackedUp` releases it and clears any rejection,
  `BackUpIncomplete` and `BackUpUnverified` keep it
  (`src/features/session.ts:178-193`);
- the line (`src/features/session-line.ts`): `backUpTargets` (line 347),
  refunds and keep-count, the keep-count of the latest request
  (lines 113-115), the first `BackedUp` deciding each superseded
  correction (lines 179-194);
- the hold: `holdExemption` (`src/features/command-rules.ts:228-240`)
  and `closeExemption` (`:242-248`), which already lets a held back-up
  close `--abandoned`; status already shows any held request with its
  paths, messages or reason (`src/program/status.ts:178-183,234`);
- `retry` (`src/program/retry.ts`): the hold checked first from the log
  alone (`requireUnheld`, lines 68-70), the injected `restorer`, the
  order of steps, the rerun, the crash redo, `RetryRefused` and
  `RetryHeld` (`src/program/session-errors.ts:26-28`).

`back-up <target> [--keep-count] --note <reason> --attest` restores the
worktree to the target's tree and returns the session to
`AwaitingHandoff` for that attempt, or to `OpenNoAttempt` for `open`, as
if the later attempts had not happened.

### Input domain (owner rulings, carried over)

The session's events are those tarlatan's own commands append, in the
orders its rules allow. For the restore and the kept refs, the scope
ruling of dogfood-8a5 holds: a corrupt or unusual repository state need
only fail closed (refused or held, reported), never lose an ignored
file, never delete or move anything outside the session's own refs, and
never report a restore wrongly. The owner's rulings of dogfood-8b also
hold: the order in which refusals are reported is not specified (a busy
ledger may show `LedgerBusy` before `RestoreHeld`); `RestoreHeld` is a
deliberate refusal and expires armed waivers; the line's property test
is production-shaped in the events the line and the fold read, and
admission events are outside its domain.

### Owner rulings for this task (do not reopen)

1. The design is approved (2026-11-25) with its two adversarial reviews
   and the owner's rulings: corrections superseded by a back-up are
   refunded by default, and `--keep-count` keeps them counted. Rulings
   and overrules made after the target stay in force. A back-up clears
   any rejection.
2. **Where the types live** (review B1). `BackUpToOpen`, `BackUpToAttempt`
   and `BackUpTarget` move to `src/domain/session.ts` (which imports only
   `effect` and `./ids.ts`), so the command and the events can both use
   them without an import cycle; `session-events.ts` and `events.ts`
   re-export them, so every existing import keeps working. Their tags
   and encodings do not change, and neither does the encoded-events
   fixture. `SessionCommand` gains `BackUp { target, keepCount }` in
   `session.ts`, its matches exhaustive.
3. **The grammar** (review I9). The first word after `back-up` is the
   target: the literal `open` (a named constant in the parser) always
   means `BackUpToOpen`; any other word is decoded as an `OpId`, and one
   that does not decode, or a missing target, is a usage error; a first
   word starting with `--` is a usage error, as for `step-ended`
   (`src/facade/cli-arguments.ts:254-261`). Then, in any order: `--note
   <reason>` (non-blank, as `retry`'s), `--keep-count` and `--attest`
   (switches); a missing `--attest` is a usage error.
4. **The targets reach the rules through the state** (review B2).
   `OpenSession` gains `backUpTargets`, set in `openState` from the line
   as `corrections` and `reviewedTree` are (`src/features/session.ts:323-328`).
   Status shows them from the encoded state. They are not filtered by
   whether a tree was kept (review M6): a target without one is listed,
   and `noKeptEndTree` beside it names the gap.
5. **The tree a back-up restores** (owner, 2026-11-29, review I8): for a
   review target, the tree it was given, its `SnapshotKept(KeptAtStart)`
   (equal to its `HandoffApproved` tree and to `reviewedTree` after the
   back-up, so `correct` runs on it); for an implement or correct target,
   its `SnapshotKept(KeptAtEnd)`; for `open`, the session's `KeptAtOpen`.
   The lookup filters by the open session's `sessionId`, and one Features
   predicate serves both this lookup and status's `noKeptEndTree`. The
   kept tree reaches the rules in a new `CommandChecks` field
   `keptTarget: Option<SnapshotKept>`, none unless the command is
   `back-up` (update `keptStart`'s TSDoc beside it).
6. **The rules** (`src/features/command-rules.ts`), each judged only when
   the one before it passes, as `startKept` does (`:293-303`), so each
   refusal stands alone (review I3):
   - the hold first (below);
   - the state: any open state with no incomplete attempt
     (`OpenNoAttempt`, `AwaitingHandoff`, `Rejected`); refused in
     `Interrupted` and `AttemptIncomplete`;
   - the target is one of `OpenSession.backUpTargets`, otherwise a new
     refusal `NotABackUpTarget { target }` (a superseded, withdrawn,
     unusable, incomplete or unknown attempt);
   - the startup worktree check passes, as for `retry`;
   - the target's tree was kept, otherwise a new refusal
     `NoKeptTree { target }` (a session opened under v0.1.x, an attempt
     before dogfood-8, an end snapshot that was not kept, or no
     `KeptAtOpen`).
7. **The hold and the rerun** (review I4). As `retry` does, Program checks
   the hold first from the log alone, before the worktree check can fail
   (`requireUnheld`). `holdExemption` gains a `BackUp` branch that exempts
   only a held `BackUpRequested` with an equal `target` and `keepCount`;
   anything else is refused with `RestoreHeld`. The rerun appends no
   request and restores the held request's `tree` and `excludeDigest`; its
   note is neither compared nor recorded. Under the lock it checks the
   rules, `--attest` and the worktree check, runs the pre-check (a
   refusal appends nothing and the session stays held), then the restore,
   and appends one result event. A crash after `BackUpRequested` is
   redone the same way.
8. **The first run's order, under the lock**: the rules; the pre-check
   (a refusal appends nothing and fails the command with
   `BackUpRefused { refusal: RestoreRefused }`); append `BackUpRequested
   { target, tree, excludeDigest, keepCount, note }`; the restore; one
   result event from the verdict, `BackedUp`, `BackUpIncomplete` or
   `BackUpUnverified`, with the restore's messages in the latter two.
9. **Output** (the owner's ruling for `retry`, dogfood-8b I5, applied to
   `back-up` by the coordinator): `BackedUp` prints on stdout with exit 0;
   for an incomplete or unverified result Program appends the event and
   fails with `BackUpHeld { event: BackUpIncomplete | BackUpUnverified }`,
   printed on stderr with exit 1. `BackUpRefused` and `BackUpHeld` go in
   `session-errors.ts` beside `RetryRefused` and `RetryHeld`, which do not
   change (review I7). What the two commands share (the locked order, the
   rerun, the verdict-to-event step) lives in one place; their names and
   errors stay their own.

### Tests (each fact with a counterexample it must not pass)

Crash injection uses `appendFails` on the result batch
(`test/program/session-tracing.ts:15,54-58`), as `retry.test.ts:70-74`
does. The hold is exercised through each Program entry point, as
`retry.test.ts:127-140` (`heldAmong`) does, beside the pure matrix.

| Fact | Counterexample |
|---|---|
| A back-up to an implement or correct restores its kept end tree exactly (tree compared, ignored files kept, HEAD and the base unchanged) and returns the session to `AwaitingHandoff` for it (real repository). | Checking the state only, not the tree. |
| A back-up to a review restores the tree it was given (its kept start), even when the worktree changed during that review, and `correct` then runs. | A review whose end tree equals its start. |
| `back-up open` restores the open tree and returns to `OpenNoAttempt`; so does a back-up to open from an unusable position (a crashed implement). | A usable position only. |
| A back-up refunds superseded corrections, and with `--keep-count` keeps them: the next `correct` is allowed or refused at the limit accordingly, through the command. | A back-up past no correction. |
| After a back-up to review R1, with a later review R2 on another tree: the next correction's batch I names R1 (`ReviewChecked.reviewOpId`, `HandoffApproved.fromOpId`, `reviewedTree` R1's tree, the findings copy path R1's opId); `correct` on R2's tree is refused with `TreeChanged`; `overrule` is decided on R1's recorded findings, and an id only R2 recorded is refused with `FindingNotRecorded`. | A back-up to the latest review. |
| After a back-up to review R1 at the limit with a later R2 asking for changes, `close --unconverged` and `correct` are decided on R1 (second review, finding 7), through the command. | No later review. |
| A superseded attempt, a withdrawn one, an unusable one and an unknown opId are each refused with `NotABackUpTarget` alone. | Backing up along one line only. |
| An attempt with no `KeptAtEnd` and a session with no `KeptAtOpen` are each refused with `NoKeptTree` alone. | Another session's `KeptAtOpen` counts. |
| A back-up from `Rejected` clears the rejection, both to the rejected attempt and to an earlier one. | No rejection. |
| `back-up` is refused in `Interrupted` and with a failing worktree check, each alone; without `--attest`, without a target, with a target that is not a slug, and with `--` first, it is a usage error. | Testing one refusal. |
| A back-up refused by a pre-check appends nothing and leaves the files as they were. | A refusal checked by tag only. |
| An unremovable path gives `BackUpIncomplete` with that path and moves nothing in the session (state, position, counts unchanged); the command fails with `BackUpHeld`; through each Program entry point, every command but the matching rerun and `close --abandoned` is refused with `RestoreHeld` among the reasons, and `close --interrupted` is refused. | Testing only `review` while held. |
| While held, `close --abandoned` closes the session through Program and the refs stay. | A held state whose restore completes on the rerun. |
| A rerun with another target or `keepCount` is refused with `RestoreHeld`, even when the worktree check cannot run. | A rerun whose worktree check passes. |
| A rerun whose pre-check refuses appends nothing and the session stays held. | A rerun whose pre-check passes. |
| A rerun with the same target and `keepCount` appends no request and one result; a crash after `BackUpRequested` is redone, the log holding exactly one `BackUpRequested` and one `BackedUp`. | No crash injected. |
| `BackUpUnverified` (scripted restorer) holds the session the same way. | A restore whose snapshot always succeeds. |
| Rulings and overrules made after the target stay in force after the back-up (the next brief carries them). | A back-up with no later ruling. |
| A launch after a back-up writes new refs under a fresh opId; no ref is written twice. | No launch after the back-up. |
| The line's property test also checks each generated back-up against the rules: `decide(new BackUp(...))` allows every model back-up, given the kept tree read from the generated log (`session-line-model.ts:259-265`), as `retryAllowed` does for retries (`session-line.test.ts:231-247`). | Rules whose targets differ from the line's. |
| Status shows the open session's back-up targets, and a held back-up's target, `keepCount` and paths. | Status after a clean back-up only. |

### Steps

1. Read `AGENTS.md` first and follow it (layering, Effect v4, TSDoc,
   closed vocabularies, readable functional code). The skills it names
   are vendored in `.claude/skills/` (`effect-v4`,
   `readable-functional-code`, `decision-core-architecture`); load them
   before writing code. Do not edit `AGENTS.md`, `CLAUDE.md`,
   `eslint.rules.js` or anything under `.claude/`.
2. Read the design sections above and `src/program/retry.ts` with its
   tests (`test/program/retry.test.ts`, `production-retry.test.ts`,
   `test/facade/cli-retry.test.ts`), `src/features/session-line.ts`,
   `session.ts`, `command-rules.ts`, `command-refusals.ts`,
   `kept-refs.ts`, `src/domain/session.ts`, `session-events.ts`,
   `session-state.ts`, `src/program/session-errors.ts`, `correct.ts`,
   `status.ts`, `production-status.ts`, `command-start.ts`,
   `src/facade/cli-arguments.ts`, `cli-commands.ts`, `cli.ts`,
   `test/program/session-harness.ts`, `test/features/command-restore.test.ts`,
   `command-fixtures.ts`, `session-line.test.ts` and
   `session-line-model.ts`.
3. Make the change test-first where you can. Run `bun run docs` and
   `bun run check`. Tests that run real git use the repository harness
   and its named timeout.
4. Update the READMEs that describe the commands, status and the
   refusals, and these TSDocs, which go stale (review M3):
   `session-state.ts:131-134,152-155` (what remains in `Rejected` and an
   unusable `AwaitingHandoff`), `session.ts:106` (`Reject`),
   `session-context.ts:150-155` (`restorer`), and the `allowed` matrix
   (`command-rules.ts:159-185`).

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list in the handoff each existing test you had to change and why.
  Expected: exhaustive `SessionCommand` matches; the session-command
  list in `test/features/command-restore.test.ts:79-94`; its held back-up
  test (`:124-131`) becomes "every command but the matching rerun and
  `close --abandoned`", and its held-retry test (`:156-162`) expects
  `RestoreHeld` for `BackUp`; `CommandChecks` literals for `keptTarget`
  (`command-start.ts:166-177`, `attempt.ts:209`,
  `command-fixtures.ts:44-68`); `OpenSession` literals for
  `backUpTargets` (`session.ts:117-129` `openedBy`,
  `test/features/rulings.test.ts`, and any other); the usage text,
  keeping `cli-retry.test.ts:45`'s string and the sentence
  `cli.test.ts:153` checks.
- Do not add held logs to `states` in `test/features/command-fixtures.ts`.
- In new code use the Effect modules, never native array or string
  methods; named numbers; callback nesting within three levels.
- No lint-disable comments, casts, non-null assertions, or changes to
  lint configuration, check scripts, `package.json`, `bun.lock`,
  `CHANGELOG.md` or CI.
- Do not commit; run no `git` command other than `git status` and
  `git diff`, except inside a test's own disposable repository.

### Done when

`bun run docs` and `bun run check` pass in your step, the owner's
`bun run test` passes after it, and every fact in the table has a test
that would fail on its counterexample. End with a handoff listing every
file changed, the back-up's order of steps (file and line), what it
shares with `retry` and where, each existing test changed and why, and
anything you were unsure about.
