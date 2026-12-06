# Dogfood-23: the Claude reviewer, scoped reviews and the gate

## Task

Slice 1 of [the client selection plan](2026-12-06-client-selection-plan.md),
which implements, against the legacy plain map (every review scheduled
for Codex, on the whole tree), the design's "Launch", "When `review`
may run", "The gate at close", "The Claude reviewer" and "The scoped
brief" ([the design](2026-12-06-client-selection-design.md), approved
by the owner on 2026-12-06), the owner's ruling that the editing
profile denies the same outward tools (plan, slice 1 item 10), and the
four findings of dogfood-22 the owner carried here
([the roadmap](2026-11-24-robustness-roadmap.md), "Carried from
dogfood-22"). Read the design (above all "The policy", "The next-review
rule", "When `review` may run", "The gate at close" and its
"Adversarial review"), the plan's "Global constraints", "Review Focus"
and "Slice 1", and
`research/live/claude-reviewer-probe-2026-12-06.md` first; they are
inside this worktree.

Today every review is Codex's, of the whole tree, and any passing review
lets `close --finished` run. After this task `review --client claude
--scope since-last --reason <text>` launches a read-only Claude Opus
reviewer with a brief scoped to the changes since the last review; every
review records its scope (`ReviewScoped`), and a review that departs
from the schedule records why (`ClientChosen`); `close --finished`
refuses unless a gate review stands (a passing whole-tree Codex review
with no correction after it), and `--without-gate --note <text>` closes
anyway, recorded as `GateWaived`; `review` may run when the session
awaits close and no gate stands, on the current tree; `next` judges each
review by its own client. Slice 2 adds the recorded policy and the
default schedule; until then the schedule is the legacy map.

The code: the review rules are `attemptRules`
(`src/features/command-rules-matrix.ts:114-145`), `reviewSnapshot`,
`onReviewedTree`, `snapshotPasses` and `closeRules`
(`src/features/command-rules-review.ts:38-117`); the phases
`awaitsClose`, `awaitsReReview` and `reviewable`
(`src/features/session-phases.ts:74-109`) and `everyFindingOverruled`
(`src/features/rulings.ts:80-95`); the fold's derived facts
(`src/features/session-state-of.ts:37-55`) with `reviewedTreeOf`
(`src/features/session-line-reviewed.ts:22-38`) as the model for a
fact read from the current line; `OpenSession` and `SessionAttempt`
(`src/domain/session-state.ts:34-40`, `:104-118`). The commands are
`Review` and `SessionClose` (`src/domain/session.ts:114`, `:132-135`),
parsed in `src/facade/cli-launch-arguments.ts` (`reviewOf`, `:59-`) and
`src/facade/cli-step-arguments.ts` (`closeSwitches`, `closeOf`,
`:76-146`). The reviewer's plan is `src/program/review.ts:96-199`
(`reviewPlan`, `pinVerified`, `decodedReview`, `findingsRecorded`,
`lastMessage`); its preparation `src/program/review-prepared.ts`
(`consentEvents` and `reReviewCheck`, `:96-149`; `briefOf`, `:72-95`);
the brief `reviewBrief` (`src/format/brief.ts`). Claude's launch pieces
are `claudeEditingArgv` (`src/domain/profiles.ts:121-142`),
`claudeEditingSettings` and `profileFor`
(`src/format/claude-settings.ts`), the publication
(`src/program/claude-profile.ts`), `clientEnvironment` and
`reviewerEnvironment` (`src/features/client-environment.ts:58-87`),
`claudeDecoded` and `claudeHandoff` (`src/program/client-output.ts:39-73`),
the step cost (`src/program/step-cost.ts`). The findings copy is
`findingsCopyPath` (`src/program/findings-file.ts:26-31`). The close is
`src/program/handoff.ts:107-230`. `next` takes a command's client from
`providerOf` (`src/program/next-checks.ts:58-65`). Formats are
`src/domain/log-format.ts` (`formatFiveEvents`, `:169-176`) and the
union `src/domain/project-event.ts:155-170`.

This task was reviewed with `tl task review` (run
`task-review.mxbzzqhh-6qw8cz` on 8cd027f, eleven findings: one blocking,
seven major, three minor). Rulings 15 to 24 and the added test rows
answer them; the coordinator's calls among them are marked.

### Input domain

Open sessions in every state, with reviews by Codex and by Claude, of
scope whole and since-last, that succeeded, asked for changes with
findings, asked for changes with no findings block, crashed, hit a usage
limit or were unclassified; overrules of some and of all findings;
corrections, `tl change`s, back-ups and retries between them. Sessions
opened before this release, whose reviews have no `ReviewScoped`. Claude
reviewer output with a valid findings block, none, a malformed one, and
a stream with no result. `--client`, `--scope`, `--reason` and `--note`
values of every shape. A log at 1 to 5.

Out of scope (do not build): `ClientPolicy`, `PolicyRecorded`, the
`clients` configuration key and `session open`'s flags, `nextReview`'s
between and first clients, `--client` on `implement` and `correct`, the
policy in `status` (slice 2); the accepted set (shared session record,
slice E); Codex editing; Claude as task reviewer.

### Owner rulings for this task (do not reopen)

1. **The legacy schedule.** Until slice 2 every session's policy is the
   legacy plain map: first, between and gate `codex`, scope whole. One
   Domain constant, `legacyPolicy`, holds it; slice 2 replaces its uses
   with the recorded policy.
2. **Passes and stands** (design, "The policy"). A review passes when
   `awaitsClose`'s predicate holds for it: usable, and `Success`, or
   `ChangesRequested` with at least one recorded finding, every one
   overruled. Extract that predicate as `reviewPasses(session, attempt)`
   in `session-phases.ts` and make `awaitsClose` use it. A review is a
   gate review when its client is the policy's gate client and its
   scope is whole (a review with no `ReviewScoped` is whole). A gate
   review stands when it passes and no usable correction follows it on
   the current line; logged changes, overrules and later reviews do not
   unseat it. `OpenSession` gains `standingGate: Option<OpId>`, derived
   from the current line in `session-state-of.ts` beside
   `reviewedTree`; `SessionAttempt` gains `scope:
   Option<ReviewScoped>`.
3. **Events** (format 5, `src/domain/client-events.ts`, coordinator's
   call). `ReviewScope = { Whole: "whole", SinceLast: "since-last" }`;
   `ClientChosen { sessionId, opId, scheduled: { client, scope }, chosen:
   { client, scope }, reason }` (scope present for a review, absent for
   other roles); `ReviewScoped { sessionId, opId, scope, sinceTree }`
   (`sinceTree` present exactly when the scope is since-last);
   `GateWaived { sessionId, note }`. `reason` and `note` are
   `ChangeNote`s (the note rules of `tl change`). All three join
   `formatFiveEvents`.
4. **`review`'s flags.** `--client claude|codex`, `--scope
   whole|since-last`, `--reason <text>`, each optional. The scheduled
   client and scope come from `legacyPolicy` and the session (rule 5 of
   the design's rules reduces, under it, to Codex whole). A flag that
   differs from the schedule is a departure: with no `--reason`, refused
   with `DepartureNeedsReason { scheduled }`; a `--reason` with no
   departure is refused with `NoDeparture`. `--scope since-last` when no
   usable review is on the current line is refused with
   `NoReviewedTree`. Each is a rule, judged before anything is staged.
5. **Batch I.** A departure's batch I holds `ClientChosen`, placed as
   ruling 17 says; every review's holds `ReviewScoped` right after
   `Intended`. `Intended.client` is the chosen client.
6. **When `review` runs** (design, "When `review` may run"). `reviewable`
   also holds when the session awaits close and `standingGate` is none
   (`gateOwed`). In that state the snapshot rule is `snapshotPasses` and
   `onCurrentTree`, not `onReviewedTree`, even when `awaitsReReview`
   also holds, and batch I has no `ReviewChecked`; its
   `HandoffApproved` approves the passing review. `review` when the
   session awaits close and a gate stands is refused with
   `NoReviewOwed`, unless `awaitsReReview` holds (the owner's optional
   re-review after an overrule, which keeps today's `onReviewedTree`).
7. **The gate at close.** `SessionClose` gains `withoutGate: boolean`.
   `close --finished` adds a log-only rule: no standing gate refuses
   with `GateReviewOwed { gate }`. With `--without-gate`, `--note` is
   required and must be a non-empty `ChangeNote` (exit 2 otherwise);
   that rule is skipped, `NoGateOwed` refuses when a gate stands, and
   the close batch holds `GateWaived` before `SessionClosed`, whose note
   is the same text. `--without-gate` with any other close kind is a
   usage error.
8. **The Claude reviewer** (design, "The Claude reviewer"; slice 0's
   record). `claudeReviewArgv({ brief, settingsFile })` in
   `src/domain/profiles.ts`: the editing argv with `--model` and
   `claudeReviewModel = "claude-opus-5-5"` after `--verbose`.
   `claudeReviewSettings(identity)` in `src/format/claude-settings.ts`
   (or a sibling if the file passes 250 lines): Read of the worktree;
   Bash, bare and with arguments, for `git diff`, `git log`, `git show`,
   `git diff-tree`, `git status`, `ls`, `cat`, `rg`, `wc` and `head`;
   denied `Edit`, `Write`, `NotebookEdit`, `WebFetch`, `WebSearch`, the
   editing profile's denied commands, and `outwardTools` (ruling 9); the
   sandbox of the editing profile, with the worktree itself also denied
   writes. No Grep or Glob rule. Published at
   `<stateDir>/claude-review-settings.json` in the review's prepare
   step, as `claude-profile.ts` publishes the editing one. The
   environment is `clientEnvironment`'s. The version check is
   `PinMismatch` on the configured Claude pin; no verified-version
   refusal. The brief tells the reviewer to search with `rg`.
9. **Outward tools** (owner, 2026-12-06). `outwardTools`, one list in
   `src/format/claude-settings.ts`: `Task`, `CronCreate`, `CronDelete`,
   `CronList`, `DesignSync`, `EnterWorktree`, `ExitWorktree`,
   `ListAgents`, `McpTaskCheck`, `Monitor`, `PushNotification`,
   `RemoteTrigger`, `ReportFindings`, `ScheduleWakeup`, `SendMessage`,
   `Skill`, `TaskStop`, `Workflow`, each denied by bare name in both
   profiles (and the test profile that extends the editing one).
10. **The review per client.** `reviewPlan` takes the chosen client.
    Codex keeps today's pieces. Claude uses `claudeReviewArgv`, the
    settings publication, `clientEnvironment`, `claudeDecoded`, the
    handoff from `claudeHandoff`, `findingsOfMessage`,
    `FindingsRecorded`, the published draft, its step cost from the
    stream, and no rollout events. The plan's `provider` is the chosen
    client, so holds, grants and waivers use it. A Claude review's
    outcome is classified as Claude's implement is, then by the findings
    block as Codex's review is.
11. **The scoped brief** (design, "The scoped brief"). For scope
    since-last, `reviewBrief` gains the section "Since the last review"
    after the changed paths: the last reviewed tree (`sinceTree`) and
    the current tree; the paths from `git diff-tree -r --name-status`
    between them, through the pinned runner; the findings the last
    correction was given, read from `findingsCopyPath` with the hash its
    `HandoffApproved` recorded (when a usable correction follows the
    last review on the line), else the last review's recorded findings;
    the owner's rulings on them; and the instruction (check each finding
    is fixed or ruled on; review the changed paths and what they touch;
    read other files only to follow a change; report new findings in
    the same block). An empty diff says "No path changed since the last
    review." The whole-tree changed paths stay.
12. **`next` per client.** `providerOf` takes a `Review`'s chosen client
    (scheduled when no flag is given); `next` lists `review` when the
    gate is owed, naming it the gate review.
13. **Carried from dogfood-22** (the roadmap's four): the coverage flags
    in `test/features/session-model-tree-launch.ts` and
    `session-model-tree-restore.ts` require two known, different
    revisions and a usable review; `src/program/handoff.ts`'s opening
    comment states `close --finished`'s check order as the code runs it;
    `src/program/README.md` and `docs/how-it-works.md` state that
    `SnapshotRefused` and `TreeChanged` expire an armed waiver and
    `Drift` keeps it; `session-current-tree.ts` shares the line's
    accepted-attempt lookup with `session-line.ts`.
14. **Test-first, within the sandbox** (F1, coordinator's call, as in
    dogfood-19 to -22). The editing profile runs `bun run docs` and `bun
    run check` only; the suite does not run in the sandbox (`spawn
    EPERM`, assisted-cycle plan, 2026-11-24). Write each fact's test
    before its code; you cannot run it. The coordinator runs the whole
    suite outside the sandbox after implement and after each correction
    (the owner's check) and gives failures back as rulings. In the
    handoff, list each new test and whether you expect it to fail
    without its code (new behavior) or to pass already (a regression
    guard over existing behavior).
15. **Prose** (F2, coordinator's call). The humanizer skill `AGENTS.md`
    names is not vendored and is not an input of this session. Write
    README and doc prose to `AGENTS.md`'s writing rules and pass `bun
    run prose`; the coordinator reviews the prose after the session.
16. **A Claude review's outcome** (F3). As the shared classifier
    (`src/features/step-outcome.ts:191-240`) already decides for Codex:
    a valid empty findings list is `Success`; a valid non-empty list is
    `ChangesRequested`; an absent block, a malformed block, and an
    exit-0 stream with no result are `Unclassified`, with no
    `FindingsRecorded`.
17. **Batch I's order and the fold** (F4, coordinator's call; replaces
    ruling 5's placement). `ClientChosen` is the first event of batch I,
    before `SnapshotTaken`, so nothing comes between `HandoffApproved`
    and `Intended` (the line fold takes the pending review tree from the
    handoff and clears it on any other event,
    `src/features/session-line.ts:72-112`). `ReviewScoped` follows
    `Intended`. Replay both batch shapes (with and without
    `ClientChosen`) through the fold and assert the review's handed tree
    survives; the standing-gate close test runs through that real batch.
18. **The findings a scoped brief reads** (F6). The correction is the
    usable correction after the last review on the current line; its
    `HandoffApproved` is the one in that correction's own batch I
    (immediately before its `Intended`). Read the copy at
    `findingsCopyPath` with that approval's `findingsSha256` through the
    recorded-file reader (`src/program/recorded-files.ts:52`), which
    refuses a missing, changed or non-UTF-8 copy; such a failure stops
    the review before staging, as a changed recorded file does.
19. **Status shows departures** (F7). `SessionAttempt` gains `chosen:
    Option<ClientChosen>`; `status` prints it on the attempt, with the
    reason.
20. **Where the gate refusal runs** (F8). `GateReviewOwed` and
    `NoGateOwed` are judged in the close's log-only preflight
    (`logRefusals`, `src/features/command-rules-restore.ts:37-63`, as
    `closeFinished` calls it, `src/program/handoff.ts:138-168`), before
    the settle step, the HEAD read and the snapshot. With the gate owed
    and the current tree unknown, both reasons are listed, in the
    preflight's existing order (coordinator's call).
21. **Departure refusals and waivers** (F8, coordinator's call).
    `DepartureNeedsReason`, `NoDeparture` and `NoReviewedTree` are
    judged from the log and the flags before anything is staged, take
    no grant, append nothing and keep an armed waiver, as `Drift` does
    (`src/program/waiver-expiry.ts:96`): the owner's command line was
    wrong, the launch never started.
22. **The standing gate's id** (coordinator's call). When several gate
    reviews stand, `standingGate` is the latest on the current line.
23. **Vocabulary registration** (F10). `ReviewScope` is a closed
    vocabulary: register its names and module in
    `eslint.rules.vocabularies.js` and add one must-fail fixture line
    per name, as `AGENTS.md` requires; that additive change is the only
    lint-configuration edit allowed.
24. **`next`** (F5). Quota holds stay provider-specific and render as
    allowed with `--waive`, as today (`src/features/next.ts:114`,
    `src/features/holds.ts:63`); other holds block every provider.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Format: each new event round-trips, `formatNeeded` gives 5, and an append of each raises a log at 4 to 5 in its own transaction. A review fold with no `ReviewScoped` reads as whole. | A new event at format 4. |
| Passes (F4): a review that asked for changes with no findings block, and one with findings none overruled, never pass; one with every finding overruled passes; `awaitsClose` and `reviewPasses` agree on every generated review state. | A vacuous "every finding overruled". |
| Stands, generated: over generated current lines (reviews by both clients and scopes, all outcomes, overrules, corrections, changes, back-ups, retries), `standingGate` equals a reference written in the test from ruling 2, at every prefix. Coverage requires: a gate followed by a passing Claude review; a gate followed by a correction; a back-up past a gate; a crashed review after a gate. | Reading `last` only; counting a withdrawn attempt; a logged change unseating the gate. |
| The gate stands, not last: Codex whole asks changes, every finding overruled, a Claude departure re-review passes; `close --finished` succeeds. | "Last review is a gate". |
| F1: Codex whole asks changes, `correct`, Claude since-last (departure) passes, a logged `tl change`, then `review` (Codex, whole, no flags) runs, its batch I has no `ReviewChecked`, and after it passes `close --finished` succeeds. Before the change, the same review also runs. | `onReviewedTree` on the gate-owed review. |
| `NoReviewOwed`: after a passing Codex whole review, `review` is refused; after one whose findings are all overruled, `review` runs as today's re-review with `ReviewChecked`. | A review allowed with nothing owed. |
| C6 and C7: a gate review that crashed, then `back-up` to the passing review before it, leaves the gate owed (`next` names it); a back-up past a passing gate unseats it. | A withdrawn gate counted. |
| Departures: `--client claude` without `--reason` refuses `DepartureNeedsReason` naming Codex whole; `--client codex --reason x` refuses `NoDeparture`; `--scope since-last` before any usable review refuses `NoReviewedTree`; each stages nothing and takes no grant. With a reason, batch I is [..., `ClientChosen`, `Intended(client: claude)`, `ReviewScoped(since-last, sinceTree)`, ...]. | A departure recorded without a reason. |
| The close (F8, ruling 20): after a passing non-gate review, no standing gate refuses `GateReviewOwed { gate: codex }` from the preflight, the fake settle step, HEAD read and snapshot each failing the test if called; `--without-gate` with no `--note`, an empty or a whitespace note exits 2 with stdout empty; `--without-gate --note x` with a standing gate refuses `NoGateOwed`; with no gate it closes, the batch holding `GateWaived(x)` before `SessionClosed(note: x)`; `--abandoned --without-gate` exits 2. | A waiver that waived nothing; an empty note. |
| The Claude argv and settings: `claudeReviewArgv`'s exact elements; `claudeReviewSettings`' JSON for a fixture identity against a literal (every outward tool denied, Edit and Write denied, the worktree denied writes, no check command, no Grep or Glob rule); the editing and test profiles' JSON each hold every outward tool's denial. | A profile allowing Edit. |
| A Claude review through Program, with the fake client the implement tests use (ruling 16): a valid non-empty block gives `ChangesRequested`, `FindingsRecorded` and a draft; a valid empty list gives `Success`; an absent block, a malformed one and an exit-0 stream with no result give `Unclassified` and no `FindingsRecorded`; the cost is recorded from the stream; no rollout event; the launch uses `<stateDir>/claude-review-settings.json` (the argv names it and it holds the review settings) and Claude's environment, and the Codex home is never prepared; the grant, the hold and any waiver are Claude's; a Claude pin mismatch refuses `PinMismatch`. | Codex pieces on a Claude launch; a missing verdict read as a pass. |
| The scoped brief: for a fixture, the section's exact text; the findings come from the correction's published copy (a finding the owner deleted is absent) and, with no correction between, from the recorded findings; the empty diff's sentence; the brief hash recorded covers the section. | The reviewer's own findings sent after a correction. |
| `next` (F5, ruling 24): `checksFor` with an explicit `--client claude` review judges Claude's pin and Claude's quota hold (Codex pinned wrong and held: allowed; Claude pinned wrong: refused; Claude's quota held: allowed with `--waive`); separately, the flagless gate review is named the gate review and judged on Codex's pin and hold. | `defaultRoleClients` in `next`. |
| Batch I and the fold (F4, ruling 17): a departure review's batch replayed through the fold keeps its handed tree as the reviewed tree; the legacy shape too; the close after a standing gate runs through the real departure batch. | `ClientChosen` between `HandoffApproved` and `Intended`. |
| The findings copy (F6, ruling 18): a withdrawn correction with other findings, then an accepted one; the brief holds the accepted one's; a copy replaced at the hash-named path stops the review before staging. | The first `HandoffApproved` for the review; an unverified read. |
| Status (F7, ruling 19): a departure's attempt prints `chosen` with its reason; a flagless review prints none. | A reason recorded but not shown. |
| Coverage additions (F11): a passing since-last Codex review and a passing whole Claude review are not gates; a gate-owed review when `awaitsReReview` also holds takes the current-tree rule, and an unlogged edit then refuses it with `Drift`; its `HandoffApproved` names the passing review and the current tree; the gate at each prefix of a crash-then-back-up and of a usage-limit stop; back-up and retry of an owner-ended attempt distinguished; a scope-only departure with a base; `NoReviewedTree` with a valid reason; a flagless review records `ReviewScoped(whole)` and no `ClientChosen`; under `--without-gate` a missing `--attest` and a mismatched tree still refuse; a since-last event without `sinceTree` and a whole one with it fail to decode; a failed append commits neither row nor version; two findings with one overruled, and the same id overruled on another review, do not pass; `--client` followed by `--attest` exits 2; a reason at the `ChangeNote` length bound passes. | Each named shape. |
| The carried findings (ruling 13): the coverage flags fail on a model run whose review is unusable or whose revisions are unknown or equal. | Coverage counted on unusable reviews. |
| CLI: `review --client claude --scope since-last --reason x` parses; `--client gpt`, `--scope partial`, a repeated flag, an empty reason, a reason with a line break exit 2, stdout empty. `close --finished --attest --without-gate --note x` parses. | Accepting an unknown client. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above and their tests, `src/program/attempt.ts`,
   `src/program/implement.ts`, `src/program/review-findings.ts`, and
   `test/program/review-*.test.ts`, `test/program/handoff-*.test.ts`,
   `test/features/command-rules*.test.ts`, `test/features/session-model-*.ts`.
3. Test-first (ruling 14). Run `bun run docs` and `bun run check`. Put
   new cases in focused test files; the 250-line limit applies to tests
   too. `review.ts` is 199 lines and `handoff.ts` 230: plan the Claude
   reviewer's pieces in their own module.
4. Documentation: the Domain README (the events, `legacyPolicy`, the
   review command's fields), the Features README (passes, the standing
   gate, `gateOwed`, the rules), the Format README (the review settings,
   the outward tools, the scoped section), the Program README (the
   review per client, the close's gate), `src/facade/README.md` (the
   flags, the refusals and exit codes), `docs/how-it-works.md` (the
   Claude reviewer, scopes, departures and the gate, and ruling 13's
   waiver wording), and the CHANGELOG under "Unreleased". The
   coordinator runs `bun run comments` after the session.

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected (F9, F10): the
  encoded-event golden fixture and the format classification test gain
  the three events; the hold inventory lists them as hold-neutral; the
  editing and test profiles' settings literals gain the outward tools;
  `test/program/rulings-review-again.test.ts:61`'s expected batch gains
  `ReviewScoped` after `Intended`, the rest of its order kept;
  `test/program/handoff-refusals-state.test.ts:55` expects
  `NoReviewOwed` after a clean review where it expected `WrongState`;
  the CLI tests comparing `RunReview` values and usage text
  (`test/facade/cli.test.ts:114`, `test/facade/cli-follow.test.ts:182`)
  gain the new fields, the legacy invocations kept; the command matrix
  gains the gate-owed state; hand-built `OpenSession` and
  `SessionAttempt` fixtures (`test/features/rulings.test.ts:42`,
  `test/features/session-model-state.ts:70`, the status literals) gain
  `standingGate`, `scope` and `chosen`; close tests ending on a passing
  Codex whole review keep passing (it is a gate).
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration other than ruling 23's registration, check scripts, `package.json`, `bun.lock` or CI. No
  process-gate entry is needed: the Claude reviewer launches through
  the same launcher as `implement`.
- Do not commit. Run no `git` yourself other than `git status` and
  `git diff`, except inside a test's own temporary repository; the git
  that the configured check commands run is theirs and allowed. Do not
  start `claude` or `codex`; never read or print a credential.
- Bash runs only the configured commands. Read and edit files in the
  worktree with Read, Edit and Write; a Bash refusal of such an action
  means use those tools. A refusal of the effect itself (a path outside
  the worktree, a protected path, a denied command's purpose) is a
  stop: quote it and stop. Do not delete files; list any file to delete
  in the handoff.

### Done when

- Every fact in the table has its test, written before its code, and
  the handoff marks each as new behavior or regression guard (ruling
  14).
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.
