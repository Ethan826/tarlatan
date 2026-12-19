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
   Choosing a client that differs from the configured one needs no
   `--reason`; a task review has no role schedule to depart from.
2. (coordinator) A Claude task review reuses the session review's
   Claude reviewer: `claudeReviewArgv`, the read-only review settings
   published by `publishClaudeReviewProfile`, the environment and pin
   check a Claude session review gets (the configured pin only,
   `PinMismatch`; no verified-version refusal), the stream's last result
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
   the log format stays 5 and `formatNeeded` does not change. A Codex
   task review records its rollout as today.
5. (coordinator) The brief: one task-review brief for both clients,
   except the "If something is denied" section, which takes the chosen
   client's reviewer denial rule (`reviewDenials(client)` or its
   equivalent). The findings block the reviewer writes, its parser and
   the outcome classification (`classifyAttempt(Roles.Reviewer, ...)`)
   are the same for both clients.
6. (coordinator) `session open`'s check uses the latest usable task
   review at the task's digest whichever client ran it, and its stderr
   line names that review's client. `task status` shows each review's
   client. `taskReview.required` is satisfied by either client.
7. (coordinator) The Claude task reviewer uses the Claude model a
   Claude session reviewer uses; this task adds no model setting.
8. (coordinator) Admission is unchanged: whatever holds a task review
   today applies, keyed to the chosen client's provider. This task adds
   no new hold or waiver.
9. (coordinator) Documentation in the same change: README ("Running
   it", the `task review` usage line and paragraph, the `taskReview`
   key), `docs/coordinating.md` (task review section),
   `src/domain/README.md` (the `task-rulings.ts` entry and the events
   entry's rollout sentence), `src/program/README.md`, and a
   `CHANGELOG.md` "Unreleased" entry. Remove every sentence that says
   the task reviewer is only Codex. Mark the roadmap line at
   `docs/plans/2026-11-24-robustness-roadmap.md:1440` as done by
   dogfood-42.

## Tests

Each row is a fact and the counterexample that would pass the test
without the fact.

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | `task review --client claude` starts Claude with `claudeReviewArgv` and the review settings file, in the worktree | Codex started, or Claude started with the editing profile |
| 2 | `taskReview.client: "claude"` and no flag starts Claude | the configuration read but the constant reviewer used |
| 3 | `--client codex` with `taskReview.client: "claude"` starts Codex, and `--client claude` with `"codex"` starts Claude | the flag ignored in either direction |
| 4 | no flag and no `taskReview` starts Codex exactly as before | existing task review goldens changed |
| 5 | the Claude review's `TaskReviewIntended` records `client: "claude"` | the client hard-coded in the event |
| 6 | a Claude stream whose last result ends in a valid findings block records `TaskReviewRecorded` with those findings and `RolloutMissing("Claude keeps no rollout")` | findings read from an empty last-message file, or a rollout search run |
| 7 | a Claude task review with no Codex home, no Codex login and no accepted pin entry launches | refused `CodexHomeRefused`, `CodexLoginMissing` or a pin refusal |
| 8 | a Claude binary whose version is not the configured pin is refused `PinMismatch` before launch | the Claude pin unchecked |
| 9 | the Claude brief's denial section is the Claude reviewer's rule and the Codex brief's is unchanged | one rule in both briefs |
| 10 | `session open` with only a usable Claude task review at the digest finds it, satisfies `required: true`, and names `claude` on stderr | `TaskNotReviewed`, or the client omitted |
| 11 | `task status` shows each review's client | the client absent from the report |
| 12 | `--client gpt`, `--client` with no value, and `--client` twice exit 2; `taskReview.client: "gpt"` is `ConfigUndecodable` | a bad value read as the default |
| 13 | a Claude task review leaves the log at format 5 | the format raised |

## Rules

- Do not loosen, delete or skip an existing test. Tests that assert
  "Codex only" for the task reviewer change; name each in the handoff
  with why.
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
