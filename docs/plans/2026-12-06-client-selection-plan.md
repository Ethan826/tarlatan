# Choosing the client for each step: implementation plan (v0.3.0)

> **For agentic workers:** each slice runs as one tarlatan dogfood cycle.
> The coordinator drafts the slice's task file from this plan, `tl task
> review` reviews it, the owner confirms its rulings, and `tl` runs
> implement, the owner's check, and review and correct. Everything a
> task cites lies inside the worktree.

**Goal:** a read-only Claude reviewer and a review scoped to the changes
since the last review, chosen per launch with a recorded reason, with
tarlatan holding a whole-tree gate review at close (slice 1); then a
client policy recorded at session open, from configuration and flags,
that schedules Codex first, Claude between and Codex at the gate by
default (slice 2).

**Architecture:** the policy (`ClientPolicy`) and its events are Domain;
`nextReview`, the gate predicate and the departure check are Features,
pure and total, read from the session's current line; the Claude review
profile sits beside `claudeEditingArgv` and its settings beside
`format/claude-settings.ts`; `review.ts`'s launch plan becomes per
client (pin check, home, environment, decoding, after-exit events);
configuration decoding extends `format/tarlatan-config.ts`.

**Spec:** [the design](2026-12-06-client-selection-design.md), approved
by the owner on 2026-12-06 (4b72bc2) with its builder check and
adversarial review folded in.

## Global constraints

- Decision-core layering, Effect v4, TSDoc on every export, no casts or
  lint-disable comments; readable-functional-code's limits (250-line
  modules, 80 columns, declaration budgets), enforced by `bun run
  check` (AGENTS.md).
- Log format: `ClientChosen`, `ReviewScoped`, `GateWaived` (slice 1) and
  `PolicyRecorded` (slice 2) need format 5 (`sessionRecordFormat`); no
  raise; no earlier event changes (design, Constraints).
- A session with no `PolicyRecorded` resolves as the legacy plain map:
  first, between and gate Codex, scope whole. A review with no
  `ReviewScoped` was whole.
- "Passes" is `awaitsClose`'s predicate, reused, never restated: usable,
  and succeeded with no findings or asked for changes with at least one
  recorded finding, every one overruled.
- A gate review stands when it is a gate review (gate client, whole),
  passes, and no correction follows it on the current line; logged
  changes do not unseat it.
- Codex as implementer or corrector is refused, in configuration and in
  flags, with a reason naming the missing editing profile.
- Printed results: on success stdout holds exactly one JSON document; on
  a failure or a usage error stdout is empty (the plumbing plan's rule).
- Every refusal is judged before anything is staged.

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Layered settings (default, configuration, session, launch) | git config levels with `-c` overriding | Faithful |
| The gate at close | GitHub branch protection's required reviewers and stale-approval dismissal | Adapted (one designated client; a correction unseats the gate, a logged change does not); approved with the design, 2026-12-06 |
| `nextReview` | Invented, tarlatan-specific | Approved with the design; evidence: the adversarial review and the tree oracle (`research/model/client-selection-tree-oracle.py`, 68,389 lines after slice E, 0 unsound, incomplete or stuck) |
| Scoped re-review | Incremental review (Gerrit's patch-set diff, GitHub's "changes since your last review") | Faithful in what the brief shows |

## Review Focus

Input classes no task's tests would otherwise reach, most likely first:

- A `tl change` after a passing review, then the gate-owed review: it
  runs on the current tree (F1). Slice 1 under the legacy map: a passing
  Claude departure, a `tl change`, then `review` (Codex, whole) runs.
- A review that crashed or hit a usage limit at the gate: after the
  required back-up the gate is still owed, and `next` says so. Slice 1.
- A Claude reviewer whose final message has no findings block, or a
  malformed one: unclassified, like Codex's, no `FindingsRecorded`.
  Slice 1.
- A configuration with `reviewer` and `review` both, or an editing role
  set to `codex`: refused at decoding with the reason. Slice 2.
- A since-last review whose diff is empty (a re-review after a partial
  overrule with no logged change): the brief says no path changed and
  still carries the findings and rulings. Slice 1.

Distinguishing examples from the adversarial review, each a test:

- Gate stands, not last: Codex whole asks changes, every finding
  overruled, then a Claude departure re-review passes; close succeeds
  with no `GateReviewOwed`. Slice 1.
- F1: Codex whole asks changes, correct, Claude since-last passes, `tl
  change`, `review --client codex` runs (no `TreeChanged`). Slice 1.
- F3 (rule 2): Codex asks changes, every finding overruled, correct;
  `nextReview` gives `between`, not the gate. Slice 2 (slice 1's legacy
  map gives Codex whole either way).
- F4: a review that asked for changes with no findings block never
  passes; `nextReview` owes no gate and close is refused as today.
  Slice 1.
- F5: `--without-gate` with no or an empty note is refused;
  `--without-gate` when a gate stands is refused (`NoGateOwed`). Slice 1.
- C6: a crashed gate review, a back-up, and the gate is still owed.
  Slice 1. C7: a back-up past a passing gate unseats it. Slice 1. C8: a
  log written by slice 1 read by slice 2 resolves the plain map.
  Slice 2.

## Before slice 1 (slice 0, coordinator, outside a session)

- **The Claude reviewer probe**, with `~/.config/tarlatan/probe.sh` on
  a scratch worktree: the argv of design "The Claude reviewer" with
  `--model claude-opus-5-5`; a settings file allowing Read, Grep, Glob
  and a read-only Bash list (`git diff`, `git log`, `git show`, `git
  diff-tree`, `ls`, `cat`, `rg`), denying Edit, Write, NotebookEdit,
  WebFetch, WebSearch, with the sandbox denying every write. Record:
  that a read-only Bash command runs, that an Edit and a Bash write are
  denied (and how the denial reads in the stream), that the model flag
  is honored (the stream's `model` field), and the result text's shape.
  Record in `research/live/claude-reviewer-probe-2026-12-06.md`. If
  read-only Bash cannot run under the sandbox, slice 1's profile has no
  Bash.
- **The evidence tally**: findings by review round, severity and kind
  (source, test, doc) over dogfood-19 to -22, from the assisted-cycle
  plan's records and the review files; in
  `research/live/review-rounds-2026-12-06.md`.
- **Practice from slice 1 on** (design, "Practice that needs no tarlatan
  change"): the Sonnet doc sweep before each review, and check triage
  as a ruling for the correction.
- Refresh the supervisor worktree's `node_modules` if `package.json` or
  `bun.lock` changed.

## Slice 1 (dogfood-23): the Claude reviewer, scoped reviews, the gate

1. **Events.** `ClientChosen { opId, scheduled: { client, scope? },
   chosen: { client, scope? }, reason }`, `ReviewScoped { opId, scope:
   "whole" | "since-last", sinceTree?: Revision }`, `GateWaived {
   sessionId, note }`, all format 5, in `src/domain/` beside the step
   and session events. Tests: each round-trips; `formatNeeded` gives 5;
   a review fold with no `ReviewScoped` reads as whole.
2. **The gate predicate** (Features). `standingGate(policy, session,
   line): Option<OpId>` and `isGateReview`, with the legacy policy
   constant (Codex, whole) until slice 2 adds the recorded one. Reuses
   `awaitsClose`'s pass predicate (extract it if it is inline). Tests:
   the distinguishing examples marked slice 1; a fast-check property
   against a reference written in the test from the design's
   definition over generated lines (reviews, overrules, corrections,
   changes, back-ups).
3. **Review command rules.** `reviewable` gains the gate-owed case:
   the session awaits close and no gate stands. That review's snapshot
   rule is a review after an edit's (`snapshotPasses` and
   `onCurrentTree`), not `onReviewedTree`; its batch I has no
   `ReviewChecked` and its `HandoffApproved` approves the passing
   review. `NoReviewOwed` refuses `review` when a gate stands and no
   re-review after an overrule applies. `--scope since-last` with no
   usable review on the line is refused (`NoReviewedTree`). Tests: F1;
   `command-rules.test.ts`'s matrix gains the new state; the re-review
   after an overrule unchanged.
4. **Departures.** `review --client <client> --scope <scope> --reason
   <text>` (`src/facade/cli-step-arguments.ts`). The scheduled client
   and scope come from the legacy policy; a difference without
   `--reason` is refused (`DepartureNeedsReason { scheduled }`), a
   `--reason` with no difference too (`NoDeparture`); an empty reason is
   a usage error. Batch I holds `ClientChosen` before `Intended` on a
   departure and `ReviewScoped` on every review. Tests: each refusal
   stages nothing; the batch order.
5. **The Claude review profile.** `claudeReviewArgv` in
   `src/domain/profiles.ts` with a `claudeReviewModel` constant;
   `claudeReviewSettings` in `src/format/` rendered for the recorded git
   identity with slice 0's allow and deny lists; published at its own
   path in the state directory like `claude-profile.ts`. Tests: the
   argv's exact elements; the settings' JSON for a fixture identity
   (every write denied; no check command allowed).
6. **The reviewer per client** (`review.ts` and its neighbours). The
   launch plan takes the chosen client: Codex keeps `pinVerified`,
   `prepareCodexHome`, `reviewerEnvironment`, `codexDecoded` and
   `rolloutEvents`; Claude gets `PinMismatch` as for `implement`, the
   settings publication, the editing environment, Claude's stream
   decoding, the result text as the handoff, `findingsOfMessage`,
   `FindingsRecorded`, the draft, and its step cost from the stream.
   Holds, grants and waivers use the chosen provider. Tests: a fake
   Claude reviewer (the fixtures `implement` uses) giving a findings
   block, none, and a malformed one; the hold taken against Claude.
7. **The scoped brief** (`src/format/brief.ts`). The section "Since the
   last review" (design, "The scoped brief"): both trees, the paths
   from `git diff-tree` between them through the pinned runner, the
   findings file `correct` received (by `HandoffApproved`'s hash) or,
   with no correction between, the last review's recorded findings,
   with the rulings, and the instruction. Tests: the section's text for
   a fixture; the empty-diff case; a finding the owner deleted from the
   file is absent.
8. **The gate at close.** `close --finished` refuses with
   `GateReviewOwed { gate }` when no gate stands, among the log-only
   refusals. `--without-gate` (`src/facade/cli-step-arguments.ts`)
   needs `--note` non-empty (usage error otherwise) and is refused with
   `NoGateOwed` when a gate stands; the batch adds `GateWaived`. Tests:
   F5; a close after a passing Claude departure refused; the same with
   `--without-gate --note` closes.
9. **`next` per client** (`src/program/next-checks.ts`). A step's client
   comes from the schedule (the legacy policy here), and `next` checks
   that client's pin and hold. When the gate is owed, `next` names the
   gate review. Tests: `next` with Codex held shows the gate review
   refused for its hold; status shows the departure's reason on the
   step.
10. **Outward tools denied in the editing profile too** (owner,
    2026-12-06; roadmap "Outward tools in the editing profile"): the
    tools slice 0 found (`Task`, `CronCreate`, `CronDelete`, `CronList`,
    `DesignSync`, `EnterWorktree`, `ExitWorktree`, `ListAgents`,
    `McpTaskCheck`, `Monitor`, `PushNotification`, `RemoteTrigger`,
    `ReportFindings`, `ScheduleWakeup`, `SendMessage`, `Skill`,
    `TaskStop`, `Workflow`) denied by bare name in
    `format/claude-settings.ts`, shared with the review settings. Tests:
    the rendered settings of both profiles hold each denial.
11. **Carried from dogfood-22** (roadmap): review 5 F1 (the coverage
    flags for review and restore need two known, different revisions
    and a usable review), review 8 F1 to F3 (`handoff.ts`'s opening
    comment, the waiver expiry wording in `src/program/README.md` and
    `docs/how-it-works.md`, the shared accepted-attempt lookup between
    `session-current-tree.ts` and `session-line.ts`).
12. **Docs.** `docs/how-it-works.md` and `src/program/README.md`:
    the Claude reviewer, scopes, departures, the gate; `CHANGELOG.md`
    under v0.3.0.

After slice 1 the coordinator runs between rounds with `review --client
claude --scope since-last --reason "..."` and the gate holds.

## Slice 2 (dogfood-24): the recorded policy and the default schedule

1. **`ClientPolicy` and `PolicyRecorded`** (Domain): the design's
   shape, `implementer` and `corrector` the literal `claude`; the
   default and the plain-map expansion; `PolicyRecorded { sessionId,
   policy, sources }`, format 5, with each field's source `default`,
   `configuration` or `flag`. Tests: the expansions; round-trip.
2. **Configuration** (`src/format/tarlatan-config.ts`): the optional
   `clients` key in both forms; `reviewer` with `review` refused; an
   editing role `codex` refused with the reason; omitted keys default.
   Tests: each form; each refusal's message.
3. **`session open` flags** (`--implementer`, `--corrector`,
   `--reviewer`, `--first-reviewer`, `--between-reviewer`,
   `--gate-reviewer`, `--between-scope`), resolved over the
   configuration, recorded in the open batch. Tests: precedence; the
   sources; `--reviewer` with another reviewer flag refused.
4. **`nextReview`** (Features) with the design's five rules, the
   session's recorded policy, and the legacy policy for a session
   without one; slice 1's gate predicate and departures read the
   recorded policy. Tests: F3; C8 (a slice-1 log resolves the plain
   map); the property test against a reference written from the
   design's rules; under the plain map the schedule is always the
   client and whole.
5. **`--client` on `implement` and `correct`**, scheduled from the
   policy; departures as for review; Codex refused with the reason.
6. **Status and next**: the policy with each source, the next review's
   client and scope, "gate owed"; `next` prints the scheduled command.
7. **The guidance**: `docs/how-it-works.md`, "Choosing a client", the
   reasons that count and the ones that do not (design, "The
   coordinator's choice"); the roadmap's plugin row gains a line.
   `CHANGELOG.md`: the default changes a target's reviews on upgrade;
   `"reviewer": "codex"` restores the old behaviour.

Slice 2's own review runs on slice 1's manual schedule.

## After slice 2

The shared session record's slices E to G follow as dogfood-25 to -27,
on the default schedule. Each slice's record states its Codex runs and
its findings by round, against slice 0's tally.

## Cost

Slice 0: under $2 of Claude, no Codex. Slices 1 and 2: $40 to $70 of
Claude each (API-equivalent) and about three Codex runs each (task
review, first review, gate) plus any gate repeats; slice 1's own review
runs on the dev `tl` from `main`, which still reviews with Codex every
round, so budget five to eight Codex runs for it (dogfood-22 took nine,
before the doc sweep and check triage).
