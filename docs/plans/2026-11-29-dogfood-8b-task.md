# Dogfood-8b: the session line, and retry

## Task

Slice 3 of v0.2.0, second half, part one
([design](2026-11-25-session-recovery-and-rulings-design.md): "Commands
and events", "Retry and back-up" ("The session's line", "Retry",
"Back-up", "The restore", steps 1 to 5), "Status", "Tests the builder
must provide", "Findings of the second review"; [plan](2026-11-25-session-recovery-and-rulings-plan.md),
tasks 3.2 and 3.5, and the events of task 3.4). Dogfood-8 (on `main`,
ffcbe6d) built the snapshots kept by ref (`SnapshotKept`) and the
restore as two Program functions (`precheckRestoreWith` and
`applyRestoreWith`, `src/program/restore.ts:93,107`) that nothing calls
yet. Dogfood-8c, next, adds the `back-up` command on top of this task.
The fresh task review is [beside this file](2026-11-29-dogfood-8b-task-review.md);
its findings are folded in below.

1. **The line.** A pure Features module computes, from the session's
   events, each attempt's parent, the position, the current line, the
   superseded and withdrawn attempts, the corrections counted, the
   reviewed tree and the back-up targets, as the design's "The
   session's line" states. It covers `StepRetried` and `BackedUp` both,
   so 8c only adds the command.
2. **The events** of retry and back-up, all in Domain now, all raising
   the log to format 2.
3. **The hold**, for both commands, decided by the rules.
4. **`retry --note <reason> --attest`**, the whole command: rules,
   restore, request and result events, the rerun, the crash redo,
   status.

### Input domain (owner ruling of 2026-11-28, carried over)

The session's events are those tarlatan's own commands append, in the
orders its rules allow; the property test generates such sequences, not
arbitrary event lists. For the restore and the kept refs, the scope
ruling of dogfood-8a5 holds: a corrupt or unusual repository state need
only fail closed (refused or held, reported), never lose an ignored
file, never delete or move anything outside the session's own refs, and
never report a restore wrongly. A finding whose only consequence in
such a state is a refusal or a hold the owner can see is a follow-up,
not a defect of this task.

### Owner rulings for this task (do not reopen)

1. The design is approved (2026-11-25) with its two adversarial reviews
   and the owner's rulings: corrections superseded by a back-up are
   refunded by default, `--keep-count` keeps them counted.
2. **Events** in `src/domain/session-events.ts`, each a
   `Schema.TaggedClass` joining `ProjectEvent`, each raising the log
   (`raisesLogFormat` true), each carrying `sessionId` (owner,
   2026-11-29, review I6: one unverified event per command, since
   `src/domain/restore.ts:42` already has a `RestoreUnverified` verdict):
   - `RetryRequested { sessionId, endedOpId, tree, excludeDigest, note }`,
     `StepRetried { sessionId, endedOpId }`, `RetryIncomplete
     { sessionId, endedOpId, paths, messages }`, `RetryUnverified
     { sessionId, endedOpId, reason }`;
   - `BackUpRequested { sessionId, target, tree, excludeDigest, keepCount,
     note }` where `target` is a union of tagged classes `BackUpToOpen`
     and `BackUpToAttempt { opId }` (no string vocabulary), `BackedUp
     { sessionId, target }`, `BackUpIncomplete { sessionId, target,
     paths, messages }`, `BackUpUnverified { sessionId, target, reason }`.
   `note` is non-blank text, checked by the parser as `rounds grant`'s
   note is (`src/facade/cli-arguments.ts:20-22`). In this task only
   `retry` appends; the back-up events are folded and tested with
   hand-built logs.
3. **The line** (new `src/features/session-line.ts`):
   - an attempt's parent is the position when its `Intended` was
     appended: the attempt awaiting handoff then, or open;
   - the position is the last finished attempt, except that
     `StepRetried` puts it back where the withdrawn attempt started and
     `BackedUp` moves it to the target (open or the attempt);
   - the current line is the chain of parents from the position to
     open; a finished attempt off it is superseded; an attempt named by
     `StepRetried` is withdrawn and on no line;
   - corrections counted: corrector attempts on the current line, plus
     every unfinished corrector attempt that is not withdrawn (today's
     behaviour, the stricter reading), plus every corrector attempt
     superseded by a `BackedUp` whose request had `keepCount` true,
     decided by the first `BackedUp` that supersedes it; withdrawn
     attempts never count;
   - a review's tree is the `tree` of the `HandoffApproved` with
     `toRole` reviewer in the batch of that review's `Intended`,
     immediately before it (`src/features/session.ts:196-200`,
     `src/program/review.ts:169-178`), whether or not the review has
     finished, as today; `reviewedTree` is the tree of the nearest
     review at or before the position on the current line, or of the
     incomplete review launched from it, and none when there is none.
     This one rule covers `BackedUp`, `StepRetried` (a withdrawn
     review's handoff no longer counts) and the plain fold;
   - back-up targets: open, and every usable finished attempt on the
     current line (outcome `Success` or `ChangesRequested`); the line
     module decides, the command is 8c's;
   - `BackedUp` clears any rejection: `Rejected` returns to
     `AwaitingHandoff` for the target, or to `OpenNoAttempt` for open.
4. **The fold** (`src/features/session.ts`) takes its facts from the
   line: `OpenSession.corrections` is the corrections counted (today
   `withAttempt` counts every corrector `Intended`,
   `src/features/session.ts:164-173`); `reviewedTree` follows rule 3;
   `openState` never treats a withdrawn attempt as incomplete
   (`session.ts:259`); `lastAttemptState` takes the awaited attempt from
   the position, not the last attempt in the log (`session.ts:278-282`).
   After `StepRetried` the state is what it was before the withdrawn
   attempt's `Intended` (the previous `AwaitingHandoff` or
   `OpenNoAttempt`). A waiver the withdrawn attempt used is not re-armed.
   Round numbers in later briefs count the corrections counted
   (`review.ts:180`, `correct.ts:114`), so they can repeat after a
   refund. `lastEdit` (`src/program/handoff-facts.ts:123-125`) follows
   the current line, not log order.
5. **The hold.** `OpenSession` gains `heldRestore: Option<...>` (the held
   request with its last result, if any). A `RetryRequested` or
   `BackUpRequested` with no result, or whose last result is an
   incomplete or unverified event, holds the session; the state stays
   what it was (`Interrupted` for a retry), so `close --interrupted`
   stays decided by `stateIs(Interrupted)` (`command-rules.ts:289`).
   While held, every command but `status`, the same command again and
   one close is refused with a new refusal `RestoreHeld { request }`:
   every launch and handoff, `reject`, `ruling add`, `overrule`,
   `rounds grant`, `step-ended`, `close --finished` and
   `--unconverged`. The close allowed is `--interrupted` while a retry
   is held and `--abandoned` while a back-up is held; the other close
   is refused, with `RestoreHeld` among its reasons. The hold for a
   held back-up is this task's (tested on hand-built logs); only the
   `back-up` command is 8c's.
6. **The restore as a capability** (review B1). `SessionCapabilities`
   (`src/program/session-context.ts:128-156`) gains an injected
   `restorer: (identity) => { precheck, apply }`. Production builds it in
   `src/program/production.ts` from `precheckRestoreWith` and
   `applyRestoreWith` under the target's attribute allowance, as
   `handoffGit` and `keeper` are built (`production.ts:116,130`). The
   session harness gives the real one with `repository: true` and,
   otherwise, a fake that records each call and returns a scripted
   verdict. A test shows production wires the real one.
7. **`retry`** (facade `retry --note <reason> --attest`; a
   `SessionCommand` member `Retry` in `src/domain/session.ts`; a Program
   module beside `session.ts`'s owner commands; the rules in
   `src/features/command-rules.ts`):
   - allowed only in `Interrupted` with exactly one incomplete attempt,
     which has `StepEndedByOwner` (refused otherwise); with `--attest`
     (a missing `--attest` is a usage error, as for `close --finished`);
     with the startup worktree check passing (owner, 2026-11-29, review
     I12; `worktreeCheckPassed`, as the launches require); and with a
     `KeptAtStart` for that attempt;
   - the kept start comes from the log: Program reads the attempt's
     `SnapshotKept(KeptAtStart)` and passes it to the rules in
     `CommandChecks` as `keptStart: Option<...>`; none is a new refusal
     `NoKeptStart` (a session opened under v0.1.x, or an attempt before
     dogfood-8). Its `tree` and `excludeDigest` are the restore's target;
   - order, under the lock, for the first run: the rules; the pre-check
     (a refusal appends nothing and fails the command with a typed
     error carrying the `RestoreRefused`); append `RetryRequested`; the
     restore; append one result event from the verdict, `StepRetried`,
     `RetryIncomplete` or `RetryUnverified`, the restore's messages in
     the latter two;
   - a rerun while held appends no request: under the lock it checks the
     rules (the held request's attempt, `--attest`, the worktree check),
     runs the pre-check, then the restore, and appends one result event.
     A crash after `RetryRequested` is redone the same way; the log ends
     with exactly one `RetryRequested` and one `StepRetried`;
   - output (owner, 2026-11-29, review I5): `StepRetried` prints on
     stdout with exit 0. For an incomplete or unverified result, Program
     appends the event and then fails with a typed error
     `RetryHeld { event }`, which the facade prints on stderr with exit 1
     as every failure; the facade decides nothing;
   - the retried step itself is launched by the owner afterwards, with a
     fresh opId and fresh refs; nothing here launches.
8. **Status** shows, for an open session: the line (position, each
   attempt's parent and whether it is current, superseded or withdrawn),
   the corrections counted beside the limit, and a held request with its
   paths, messages or reason.

### Tests (each fact with a counterexample it must not pass)

The property test (`it.prop`, as `test/features/settle.test.ts:116`):
the generator is a list of small integers, each choosing among the
actions a separately written reference model allows in its current
state (precedent: `test/features/lifecycle-property.test.ts:44-52`);
back-up targets and every other choice come from the model, never from
the implementation. Actions: implement, review, correct (each finishing
usable or unusable, or left incomplete and ended by the owner), reject,
`rounds grant`, retry (requested with a result of `StepRetried`,
`RetryIncomplete`, `RetryUnverified`, or none), back-up to a model
target with and without keep-count (with `BackedUp`, `BackUpIncomplete`,
`BackUpUnverified`, or none). After each step compare: each attempt's
parent, the position, the current, superseded and withdrawn sets, the
corrections counted, `reviewedTree`, the back-up targets, the state tag
and awaited opId, and `heldRestore`. 40 runs from a fixed seed, at most
24 actions each.

| Fact | Counterexample |
|---|---|
| The line matches the reference model over the generated sequences above. | Hand-picked sequences only. |
| C5, without the model: after `[RetryRequested, StepRetried]` the state equals the state just before the withdrawn attempt's batch I, apart from `reviewedTree` and waivers. | A retry of an attempt that changed nothing. |
| Second review (1): a back-up to an earlier review R1, with a later review R2 on another tree, sets `reviewedTree` to R1's tree. | A back-up to the latest review, where the trees coincide. |
| Second review (2): a superseded attempt is not a target. | Backing up along one line only. |
| Second review (3): two back-ups with mixed keep-count count each superseded correction by the first back-up that supersedes it. | Two back-ups with the same keep-count. |
| Second review (5): the close after overrules is refused for an unusable review. | A usable review only. |
| Second review (7): after a back-up to review R1 at the limit, with a later R2 asking for changes, `close --unconverged` and `correct` are decided on R1. | No later review. |
| Second review (8): the targets are exactly the usable finished attempts on the current line plus open; an unusable one and a superseded one are not. | A line of usable attempts only. |
| A back-up refunds superseded corrections, and with keep-count keeps them. | A back-up past no correction. |
| A back-up clears a rejection, of the target and of a later attempt. | No rejection. |
| A round number repeats after a refund (hand-built log). | No back-up. |
| A held back-up (no result, `BackUpIncomplete`, `BackUpUnverified`), hand-built in `AwaitingHandoff`, refuses every command with `RestoreHeld` among the reasons, and allows `close --abandoned`; each assertion names `RestoreHeld`. | A held retry only, where `Interrupted` already refuses. |
| Retry in `Interrupted` restores the ended attempt's start tree exactly (tree compared, ignored files kept, HEAD and the base unchanged) and returns the state to the one before that attempt (real repository). | Checking the state only, not the tree. |
| A retried correction counts once; its waiver is not re-armed. | A retried implement. |
| A retry refused by a pre-check appends nothing and leaves the files as they were. | A refusal checked by tag only. |
| `RetryIncomplete` and `RetryUnverified` (scripted restorer) hold the session; every command but the rerun and `close --interrupted` is refused with `RestoreHeld` among the reasons; `close --abandoned` is refused; the command fails with `RetryHeld`. | Testing only `review` while held. |
| The rerun appends no request and one result; a crash injected after `RetryRequested` (`appendFails` on the result batch, `test/program/session-tracing.ts:15,54-58`) is redone by the rerun, the log holding exactly one `RetryRequested` and one `StepRetried`. | No crash injected. |
| `retry` is refused outside `Interrupted`, with a failing worktree check, and with no `KeptAtStart` (`NoKeptStart`); without `--attest` it is a usage error. | Testing one refusal. |
| Every new event raises a log at 1 to 2. | A log at 2. |
| The retried launch writes new refs under a fresh opId; no ref is written twice. | A session with no retry. |
| Status shows the line, the corrections counted with the limit, and a held retry's paths. | Status after a clean retry only. |

Real incomplete and unverified restores are already shown by
`test/program/restore.test.ts:455,464`; at the Program level use the
scripted restorer for them.

### Steps

1. Read `AGENTS.md` first and follow it (layering, Effect v4, TSDoc,
   closed vocabularies, readable functional code). The skills it names
   are not available in this session. Do not edit `AGENTS.md`,
   `CLAUDE.md`, `eslint.rules.js` or anything under `.claude/`.
2. Read the design sections above and `src/features/session.ts`,
   `session-phases.ts`, `command-rules.ts`, `command-refusals.ts`,
   `src/domain/session-state.ts`, `session-events.ts`, `session.ts`,
   `restore.ts`, `kept-snapshots.ts`, `store-version.ts`,
   `src/program/session.ts`, `session-context.ts`, `restore.ts`,
   `snapshot-keeper.ts`, `handoff-facts.ts`, `review.ts`, `correct.ts`,
   `production.ts`, `status.ts`, `production-status.ts`,
   `src/facade/cli-arguments.ts`, `cli-commands.ts`, `cli.ts`, and their
   tests, including `test/program/session-harness.ts`,
   `session-tracing.ts`, `restore.test.ts`,
   `test/features/command-fixtures.ts` and `lifecycle-property.test.ts`.
3. Make the change test-first where you can. Run `bun run docs` and
   `bun run check`. Tests that run real git use the repository harness
   and its named timeout.
4. Update the READMEs that describe the session state, the commands,
   status and the raising events.

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list in the handoff each existing test you had to change and why.
  Expected: new events in exact lists; `neutralKinds`
  (`test/features/holds.test.ts:166-175`); the encoded-events fixture,
  one row per new event; the raise test's title, union and count
  (`test/domain/store-version.test.ts:127-132`, 5 to 13); `OpenSession`
  literals for `heldRestore` (`src/features/session.ts:93-109`,
  `test/features/rulings.test.ts:30-41`, and any other); every
  `SessionCapabilities` literal and the harness for `restorer`;
  `CommandChecks` literals for `keptStart`; refusal encodings that carry
  the state; the usage text, keeping the sentence `cli.test.ts:153`
  checks ("status, step-ended <opId> --grant <grantId>, then session
  close --interrupted").
- Do not add held logs to `states` in `test/features/command-fixtures.ts`
  (every `allowedIn` list would change); test the hold on its own logs.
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
file changed, the line's rules with the function that implements each,
the retry's order of steps (file and line), each existing test changed
and why, and anything you were unsure about.
