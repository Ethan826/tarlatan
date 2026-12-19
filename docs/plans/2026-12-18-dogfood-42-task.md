# dogfood-42: choose the task reviewer's client

Owner request (2026-12-18): a task review can run on Claude as well as
Codex, chosen by a command-line switch or by the configuration before
launch. Today it cannot. The roadmap records the gap as still open
("`task review` has no `--client`, so a Codex usage limit blocks it",
`docs/plans/2026-11-24-robustness-roadmap.md:1440`), and another target's
coordinator had to ask for an external Claude review outside tl.

## The problem, as the code stands (8a3b751)

- `src/domain/task-rulings.ts:21-24`: the configuration's
  `TaskReviewSetting` is `{ client, required }` with `client` only
  `Schema.Literal(Clients.Codex)`. `defaultTaskReviewSetting`
  (`:119-124`) is Codex with no review required.
- `src/program/task-review-context.ts:74-77`: the reviewer is
  `defaultRoleClients[Roles.Reviewer]`, a constant. The configured
  `taskReview.client` is never read for the launch.
- `src/facade/cli-task-review-arguments.ts`: `task review` takes
  `<task file> [--include <file>]... [--follow]`; there is no `--client`.
- `src/program/task-review-launch.ts:139-160`: the launch always builds
  `codexReviewArgv` with the Codex home and model.
- Session reviews already run on either client:
  `src/program/review-clients.ts` defines what a review takes from its
  client (pin check, preparation, argv, environment, handoff, stream
  decoding, exit), with Claude reviewing under the read-only settings
  that `publishClaudeReviewProfile` (`src/program/claude-profile.ts`)
  writes to `<stateDir>/claude-review-settings.json`. The Claude
  reviewer's argv comes from `claudeReviewArgv`
  (`src/domain/profiles.ts:189`), its handoff is the stream's last
  result, and it keeps no rollout.
  `src/format/denials.ts:55` has `reviewDenials(client)`.
- The events are ready for it: `TaskReviewIntended` already records
  `client: Client` (`src/domain/task-review-events.ts:165`), and the
  rollout field's `RolloutMissing` takes a free-text `reason`
  (`:73-78`).

## The task

Let the coordinator choose the task reviewer's client, Claude or Codex,
by `--client` on `task review` or by `taskReview.client` in the
configuration, and run a Claude task review with the pieces session
reviews already use for a Claude reviewer.

## Input domain

- `--client` absent or given once, with the value `claude` or `codex`.
- `taskReview` absent, or present with `client` `claude` or `codex` and
  `required` true or false.
- Precedence: `--client` when given; otherwise the configured
  `taskReview.client`; otherwise Codex. A configuration written before
  this change therefore reads and behaves as before.
- Outside the domain, refuse, never guess: a `--client` with another
  value, with no value, or given twice is a usage error (exit 2); a
  configured `client` with another value refuses the configuration with
  `ConfigUndecodable`, as today.

## Rulings (settled)

1. (owner, 2026-12-18) Both a switch and a configuration default:
   `tl task review --client claude|codex <task file> ...` and
   `taskReview.client` in the configuration, with the precedence above.
   A client that differs from the configured one is chosen without
   `--reason`; a task review has no role schedule to depart from.
2. (coordinator) A Claude task review reuses the session review's
   Claude reviewer: `claudeReviewArgv`, the read-only review settings
   published by `publishClaudeReviewProfile`, the environment and pin
   check a Claude session review gets (the configured pin only,
   `PinMismatch`; no verified-version refusal; a chosen client with no
   pin at all is ruling 10's), the stream's last result
   as the final message and handoff, published at the task review's
   existing `lastMessage` and handoff paths. Do not write a second Claude
   reviewer profile. Share code with `review-clients.ts` through a
   module both use; do not copy it.
3. (coordinator) The Codex-only steps run only for a Codex task review:
   the Codex home and login checks (`CodexHomeRefused`,
   `CodexLoginMissing`), the accepted-pin and model pair check, the
   per-review temporary home of v0.3.3, and rollout capture. A Claude
   task review must not be refused by any of them.
4. (coordinator) Rollout: a Claude task review records
   `RolloutMissing` with the exact reason
   `"Claude keeps no rollout"`. No new event tag and no new field, so
   `formatNeeded` does not change and a Claude task review raises the
   log exactly as a Codex one does: a log already at format 5 stays 5,
   and a fresh log reaches format 4 through `LauncherRecorded` and
   `StepCostRecorded` (`src/domain/log-format.ts:41-49`). A Codex task
   review records its rollout as today.
5. (owner, 2026-12-18; it replaces the coordinator's first wording)
   The brief: one task-review brief for both clients, with two
   client-specific parts. (a) The Codex brief keeps its bytes exactly:
   its "If something is denied" section stays `codexReviewerDenialRule`
   (not `reviewDenials(Clients.Codex)`, which adds `codexReviewSandbox`),
   and its read-scope paragraph keeps the `$TMPDIR` sentence
   (`src/format/task-review-brief.ts:169-175`). (b) The Claude brief
   states the read-only review profile Claude actually runs under: no
   `$TMPDIR` sentence and no promise of any write, and its denial
   section is `reviewerDenialRule`. Claude's review profile is not
   widened. The findings block the reviewer writes, its parser and the
   outcome classification (`classifyAttempt(Roles.Reviewer, ...)`) are
   the same for both clients.
6. (coordinator) `session open`'s check uses the latest usable task
   review at the task's digest whichever client ran it, and its stderr
   line names that review's client. `task status` shows each review's
   client. `taskReview.required` is satisfied by either client. The
   persisted `CheckedReview` (`src/domain/task-ruling-events.ts:45-49`)
   gains no field: the renderer takes the client from the selected
   review's `TaskReviewIntended`, so every recorded `TaskReviewChecked`
   still decodes and the log format does not change.
7. (coordinator) The Claude task reviewer uses the Claude model a
   Claude session reviewer uses; this task leaves the model settings as
   they are.
8. (coordinator) Admission is unchanged for both clients: a task
   review refuses each hold that is not a quota hold, whatever its
   provider (`src/features/command-prerequisites.ts:21-26`), ignores
   every quota hold, and never reads the shared ledger
   (`src/program/task-review-checks.ts:28-36`). Nothing becomes keyed
   to the chosen client's provider. Holds and waivers stay as they are.
9. (coordinator) Documentation in the same change: README ("Running
   it", the `task review` usage line and paragraph, the `taskReview`
   key), `docs/coordinating.md` (task review section),
   `src/domain/README.md` (the `task-rulings.ts` entry, the
   `client-pins.ts` entry and the events entry's rollout sentence),
   `src/program/README.md`, `src/format/README.md` (`:152`, `:170`),
   `src/features/README.md` (`:160`), `src/facade/README.md` (`:203`,
   `:220`), the usage string at `src/facade/cli-arguments.ts:168`, and a
   `CHANGELOG.md` "Unreleased" entry. Remove every sentence that says
   the task reviewer is only Codex. Mark the roadmap line at
   `docs/plans/2026-11-24-robustness-roadmap.md:1440` as done by
   dogfood-42.
10. (owner, 2026-12-18) Pins follow the chosen client. `clientsInUse`
    (`src/domain/client-pins.ts:78-90`) lists the configured task
    reviewer (`taskReview.client`, Codex when absent) instead of the
    constant Codex, so the configuration check (`withPinsInUse`) and
    `session open`'s `pinnedPolicy` require a pin for the client the
    configuration actually uses for task review, and a configuration
    using only Claude decodes without a Codex pin. A `--client` for a client
    with no pin is refused `ClientUnpinned` with role
    `"the task reviewer"` before any intent is appended or client
    started; a pinned client whose binary differs stays `PinMismatch`.
11. (coordinator) `tl next` agrees with the command it lists. It judges
    `task review` for the configured default client (`taskReview.client`,
    else Codex): `providerOf` (`src/program/next-checks.ts:185`) returns
    that client, and `lineStepsFor`
    (`src/program/next-line-steps.ts:52`) applies the Codex steps only
    when that client is Codex.
12. (coordinator) Cost: a task review's `StepCostRecorded` records the
    client that ran it (`src/program/task-review-record.ts:109-118`); a
    Claude review's cost is decoded from its published raw output with
    the existing Claude cost reader (`src/program/step-cost.ts:62-73`),
    and the event stays in the same atomic append right after
    `TaskReviewRecorded`.
13. (coordinator) Failure paths are shared: a Claude task review's
    incomplete marker and usage-limit outcome go through the existing
    classification and recovery (`src/program/review-incomplete-notice.ts`,
    `src/domain/task-status.ts:102-119`), as a Codex one's do.

## Tests

Each row is a fact and the counterexample that would pass the test
without the fact.

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | `task review --client claude` starts Claude with exactly `claudeReviewArgv`'s arguments, the published review settings file (contents asserted), the worktree as working directory, and the Claude review environment | Codex started, or Claude started with the editing profile or another directory |
| 2 | `taskReview.client: "claude"` and no flag starts Claude, with the configuration read through the production decoder | the configuration read but the constant reviewer used |
| 3 | `--client codex` with `taskReview.client: "claude"` starts Codex, and `--client claude` with `"codex"` starts Claude | the flag ignored in either direction |
| 4 | no flag and no `taskReview` starts Codex exactly as before: the Codex brief golden (`test/format/review-tmpdir-briefs.test.ts:217-227`) and launch goldens unchanged | existing task review goldens changed |
| 5 | the Claude review's persisted `TaskReviewIntended` records `client: "claude"` | the client hard-coded in the event |
| 6 | a Claude stream with two distinct result messages, the last ending in a valid findings block, records `TaskReviewRecorded` with the last one's findings, publishes both message files with their hashes, records `RolloutMissing("Claude keeps no rollout")`, and runs no rollout search | findings read from the first result or an empty file, or a rollout search run |
| 7 | a Claude task review launches with no Codex home, no Codex login and an unverified Codex pin/model pair; Codex preparation and scratch-home creation never run | refused `CodexHomeRefused`, `CodexLoginMissing` or a pin refusal, or a Codex check run and passed |
| 8 | a Claude binary whose version is not the configured pin is refused `PinMismatch` before launch, with no intent appended and nothing started | the Claude pin unchecked |
| 9 | the complete Claude brief has no `$TMPDIR` sentence and `reviewerDenialRule` as its denial section; the complete Codex brief is byte-identical to today's | one brief for both, or the Codex brief gaining `codexReviewSandbox` |
| 10 | `session open` picks the latest usable review across clients: a usable Claude review after a Codex one, and a usable Codex review after a Claude one, each found and named on stderr; a later unusable review does not displace an earlier usable one; a lone usable Claude review satisfies `required: true` | `TaskNotReviewed`, the client omitted, or selection that works only for one-client histories |
| 11 | `task status`, structured and rendered, shows the client of completed and incomplete reviews of both clients | the client absent from the report |
| 12 | `--client gpt`, `--client` with no value or `--client` twice exits 2; `--client` is accepted in any position among the `--include`s and with `--follow`; `--include --client` keeps `--client` as an include filename; `taskReview.client: "gpt"` is `ConfigUndecodable` | a bad value read as the default, or a literal filename eaten as a flag |
| 13 | a Claude task review on a log at format 5 leaves it at 5, and on a fresh log raises it to 4, as a Codex review does | the format raised or a new requirement added |
| 14 | a configuration with `taskReview.client: "claude"` and every role on Claude decodes and opens a session with no Codex pin; `taskReview.client: "codex"` with no Codex pin is refused at decode; `--client codex` with no Codex pin is refused `ClientUnpinned` for the task reviewer, with no intent appended | the Codex pin still required, or the unpinned override reaching `PinMismatch` |
| 15 | with `taskReview.client: "claude"`, `tl next` reports `task review` allowed where the command launches, and with Codex it still applies the Codex steps; both directions checked against the command | `next` refusing a command that launches, or the reverse |
| 16 | a Claude task review's `StepCostRecorded` names Claude and the cost decoded from its raw output, in the same append as `TaskReviewRecorded` | the cost attributed to Codex |
| 17 | for a Claude task review: a quota hold for either provider and an unreadable ledger do not refuse it; a non-quota hold refuses it | admission changed to key on Claude's provider |
| 18 | a Claude task review that ends with the incomplete marker, and one lost to a usage limit, are classified and offered recovery as a Codex one is | Claude failures recorded as a plain success or crash |

## Rules

- Do not loosen, delete or skip an existing test. Tests that assert
  "Codex only" for the task reviewer change; name each in the handoff
  with why. Expected to change, and why each is touched:
  `test/format/tarlatan-config-task-review.test.ts:64` (refuses Claude;
  becomes acceptance, unknown clients still refused);
  `test/format/codex-editing-config-roles.test.ts:47-70` (extend for the
  task reviewer's pin); `test/facade/cli-task.test.ts:28,45,99` and
  `test/facade/cli-follow.test.ts:104,126,137,208` (command shape and
  usage text); `test/format/task-review-check.test.ts:53,62` and
  `test/program/production-open-check-output.test.ts:47,67,81` (stderr
  names the client); `test/program/task-status-reviews.test.ts:75-78,101-104`
  (client in status). Keep unchanged in behavior:
  `test/format/review-tmpdir-briefs.test.ts:217-227` (Codex brief),
  `test/program/step-cost-recorded.test.ts:70-75` (Codex cost and atomic
  append), `test/fixtures/events/encoded-events.json:429` (still
  decodes), `test/domain/store-version-format.test.ts:98-111`.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments, no ternaries or ifs that build an Option,
  Result or Effect.
- Do not edit `AGENTS.md`, anything under `.claude/skills/` or
  `tools/prose/`, `package.json` or `bun.lock`.

## Done when

- `bun run check` passes and the full suite passes
  (`bun --bun vitest run --maxWorkers 2`), or, where the implementer
  cannot run the suite, the handoff says so and lists the tests it wrote
  or changed.
- The handoff lists every file changed and why, which test covers each
  row above, and any ruling it could not follow.
- After the session: the owner's check, then a live Claude task review
  of this task file run by the coordinator, outside the loop, with the
  owner's OK.

## Task review

Codex task review `mxts0llt-7nue0e` (2026-12-18, at 472501c) requested
changes with nine findings; each was checked against the code.

- F1 (pins hard-code Codex as task reviewer): ruling 10 (owner chose
  `ClientUnpinned` for an unpinned `--client`); row 14.
- F2 (`next` judges Codex): ruling 11; row 15.
- F3 (`CheckedReview` has no client): ruling 6, client from the intent,
  no schema change.
- F4 (`$TMPDIR` promise; `reviewDenials(Codex)` adds the sandbox text):
  ruling 5 (owner chose the read-only Claude brief); row 9.
- F5 (cost hard-codes Codex): ruling 12; row 16.
- F6 (fresh log reaches format 4, not 5): ruling 4; row 13.
- F7 (admission semantics): ruling 8 reworded; row 17.
- F8 (mixed histories, Claude failures): ruling 13; rows 10, 11, 18.
- F9 (documentation inventory): ruling 9 extended.

Rows 1, 6, 7, 8 and 12 strengthened as the review's table asked.

### Session record (mxts826q-u0eixu, 2026-12-18)

Opened on `5ba60ce` with task rulings T1 to T9 in force, implemented
and corrected by Codex (`gpt-6.2-sol`, codex-cli 0.174.0), and reviewed
and gated by Claude (Opus 5.5): `--implementer codex --corrector codex
--reviewer claude`, owner-approved. Claude cost $3.68 (reviews $1.11,
$1.46 and $1.11); Codex used its plan. The task review before it
(Codex, `mxts0llt-7nue0e`) first launched against Homebrew's codex
0.170.0 and was refused `PinMismatch` before starting; the coordinator
now puts the pinned client directory first on `PATH`.

- Implement (Codex): `bun run check` and `bun run docs` passed in its
  sandbox; it could not run the suite (no `tl-test`). Check 1: 3 of
  7238 tests failed: two Codex-only assertions the change had to update,
  and the `session-current-tree-property` property test in unchanged
  code, which passed alone twice and in every later run (ruling).
- Review 1 (Claude): 1 major (the two stale tests), 4 minor (`if` and
  a ternary building a Result; stale doc comments; client parameters
  that defaulted to Codex; row 18's recovery untested). Correction 1
  (Codex) fixed all five; check 2 green (7239 passed). The first
  `correct` was refused `FindingsFileMalformed` because the
  coordinator's notes preceded `# Findings`; nothing launched.
- Review 2 (Claude): 2 minor (the Claude brief lacked the `rgRule`
  search section, settled by a coordinator ruling; deleted rationale
  comments). Correction 2 (Codex) fixed both; check 3 green (7240
  passed).
- Review 3 (Claude, whole): clean. Closed finished by the owner: 2
  built-in rounds, no grants, 4 session rulings.

### Live Claude task review (2026-12-18, after landing)

With the owner's OK, the coordinator ran `tl task review --client
claude` on this file at `75d8097` (op `mxtxv92p-lfq26v`) as a real-world
test. It launched Claude under the read-only review profile and
recorded `TaskReviewRecorded` (`ChangesRequested`) with
`RolloutMissing("Claude keeps no rollout")`, and its findings block
parsed. Its six findings concern the landed record rather than the
feature, and none needs a session: the "as the code stands" citations now
describe replaced code (nit); ruling 8's "nothing keyed to the chosen
client's provider" reads against rulings 2 and 10, which key the pin
check to it (minor); ruling 5(b) and row 9 omit the `rgRule` section
the review 2 ruling added (minor); `taskReview`'s "Fails with" comment
names `CodexPinUnverified` but not `ClientUnpinned` (nit); row 7's "no
Codex login" is shown in-process only (nit); and the task's list of
expected test changes misses about 15 files edited to pass the now
required client (minor). The comment fix goes on the roadmap.
