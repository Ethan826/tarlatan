# Dogfood-24: the recorded client policy and the default schedule

## Task

Slice 2 of [the client selection plan](2026-12-06-client-selection-plan.md),
which implements the rest of [the design](2026-12-06-client-selection-design.md)
(approved by the owner on 2026-12-06): "The policy" with its
configuration and session forms, "The next-review rule", `--client` on
`implement` and `correct`, "Status and next" and "The coordinator's
choice"; and the three findings of dogfood-23 the owner carried here
([the roadmap](2026-11-24-robustness-roadmap.md), "Carried from
dogfood-23"). Read the design (above all "The policy", "The next-review
rule", "When `review` may run", "The gate at close" and its "Adversarial
review"), the plan's "Global constraints", "Review Focus" and "Slice
2", and dogfood-23's task
([2026-12-06-dogfood-23-task.md](2026-12-06-dogfood-23-task.md)) for
the slice this one builds on; they are inside this worktree.

Today every session follows `legacyPolicy` (Codex reviews every round,
whole tree), and a Claude review needs `--client claude --scope
since-last --reason`. After this task `session open` records the
session's policy (`PolicyRecorded`), resolved from the configuration's
new `clients` key and `session open`'s flags over the default schedule,
which is: Codex first, on the whole tree; after a correction, Claude on
the changes since the last review; after a passing review that is not a
gate review, Codex on the whole tree as the gate. `review` with no flags
follows that schedule; the gate, the departure rules, `next` and
`status` read the recorded policy; a session with no `PolicyRecorded`
keeps `legacyPolicy`. `implement` and `correct` take `--client`, whose
only client today is Claude.

The code slice 1 left for this one: `ReviewSchedule` and `legacyPolicy`
(`src/domain/client-policy.ts`); `scheduledReview`, `reviewChoiceOf`,
`chosenReview`, `departs`, `departureRefusals` and the gate rules
(`src/features/command-rules-gate.ts`), whose `scheduledReview` ignores
the session's state because under the legacy map every rule names Codex
whole; `standingGateOf` (`src/features/standing-gate.ts`), fed
`legacyPolicy` in `src/features/session-state-of.ts:76`; `next`'s gate
line (`src/features/next.ts:159`); `reviewPasses`, `gateOwed`,
`awaitsReReview` (`src/features/session-phases.ts`); `lastReviewOf`
(`src/features/session-line-reviewed.ts`). The commands are
`SessionOpen`, `Implement` and `Correct` (`src/domain/session.ts`),
parsed by `openOf` (`src/facade/cli-step-arguments.ts:135-143`, a file
of 249 lines) and `src/facade/cli-launch-arguments.ts`. `session open`
is `src/program/session-open.ts` (its batch, `:73`); the configuration
is `src/format/tarlatan-config.ts` (224 lines; `taskReview` is the
precedent for an optional key with a default). `implement` and
`correct` take their client from `defaultRoleClients`
(`src/program/implement.ts`, `src/program/correct.ts`); `next` from
`providerOf` (`src/program/next-checks.ts`). Formats are
`src/domain/log-format.ts` and `src/domain/project-event.ts`.

This task was reviewed with `tl task review` (run
`task-review.mxd8k6sh-1ksn2o` on adc8a68, eleven findings: seven major,
four minor). The owner ruled F4 and F11 (rulings 16 and 17); rulings 12
to 15, 18 and 19 and the added test rows answer the rest, the
coordinator's calls marked.

### Input domain

Configurations with no `clients` key, the plain form, the review form
with every subset of its keys, both forms together, unknown keys, and
`codex` in an editing role. `session open` with every combination of its
new flags, over each configuration. Sessions opened before this release
(no `PolicyRecorded`), including dogfood-23's, whose reviews have
`ReviewScoped` and `ClientChosen`. Open sessions in every state, with
reviews by both clients and scopes and every outcome; overrules of some
and of all findings; corrections, `tl change`s, back-ups and retries.
Policies over {codex, claude}^3 x {whole, since-last}. A log at 1 to 5.

Out of scope (do not build): a Codex editing profile; Claude as task
reviewer (`taskReview.client` stays Codex); reasoning effort per role;
Codex window pacing; the accepted set (shared session record, slice E).

### Owner rulings for this task (do not reopen)

1. **The policy** (design, "The policy"; `src/domain/client-policy.ts`).
   `ClientPolicy { implementer, corrector, review: ReviewSchedule }`,
   `implementer` and `corrector` the literal `claude` (Codex has no
   editing profile). `defaultPolicy`: implementer and corrector Claude;
   first Codex, between Claude, gate Codex, between scope since-last.
   `plainMap(client)`: first, between and gate that client, scope whole.
   `legacyPolicy` stays, as the review schedule of a session with no
   `PolicyRecorded`.
2. **`PolicyRecorded { sessionId, policy, sources }`**, format 5, in
   `session open`'s batch right after `SessionOpened`. `sources` holds,
   for each of `implementer`, `corrector`, `first`, `between`, `gate`
   and `betweenScope`, one of `PolicySources = { Default: "default",
   Configuration: "configuration", Flag: "flag" }`. `PolicySources` is a
   closed vocabulary: register it as dogfood-23 ruling 23 registered
   `ReviewScopes`; that additive registration is the only lint change
   allowed.
3. **Configuration** (`clients`, optional). The plain form `{
   implementer?, corrector?, reviewer? }` and the review form `{
   implementer?, corrector?, review?: { first?, between?, gate?,
   betweenScope? } }`. `reviewer` and `review` together are refused, an
   unknown key is refused (the file is strict), and `codex` in
   `implementer` or `corrector` is refused with the reason "Codex has no
   editing profile yet; only claude can implement or correct". In the
   plain form `reviewer: X` sets first, between and gate to X and the
   scope to whole, each from the configuration. A key left out keeps
   the default.
4. **`session open`'s flags.** `--implementer`, `--corrector`,
   `--reviewer`, `--first-reviewer`, `--between-reviewer`,
   `--gate-reviewer`, `--between-scope`, each optional, each a client or
   a scope. Each overrides the configuration's field for this session
   and is recorded as `flag`. `--reviewer X` sets first, between and gate
   to X and the scope to whole, unless `--between-scope` is also given;
   `--reviewer` with `--first-reviewer`, `--between-reviewer` or
   `--gate-reviewer` is a usage error (exit 2, stdout empty), as is
   `codex` for an editing role, with ruling 3's reason. Resolution
   precedence, per field: flag, then configuration, then default.
5. **`nextReview(policy, session, line)`** in Features, pure and total:
   `ReviewDue { client, scope, gateOwed }` or `NoReviewOwed`, by the
   design's five rules. Let *last* be the last usable review on the
   current line. (1) No usable review: `first`, whole. (2) A usable
   correction follows *last*: `between`, `betweenScope`. (3) *last*
   passes and a gate review stands: `NoReviewOwed`. (4) *last* passes
   and none stands: `gate`, whole, `gateOwed`. (5) *last* does not
   pass, no correction after it: `between`, `betweenScope`. "Passes" is
   `reviewPasses`; "stands" is `standingGateOf` with the session's
   policy. A session's policy is its `PolicyRecorded`'s, else
   `legacyPolicy` with Claude editing roles.
6. **The schedule replaces `scheduledReview`.** The review the schedule
   names, for the departure rules, `ClientChosen.scheduled`, the
   standing gate, the close's `GateReviewOwed { gate }`, `next` and the
   launch, is `nextReview`'s; when it is `NoReviewOwed` and the review
   runs as the re-review after an overrule (`awaitsReReview`), the
   schedule names the gate client on the whole tree (design, "When
   `review` may run"). `OpenSession` gains `policy: ClientPolicy` and
   `policySources: Option<PolicySourceMap>`, and `standingGate` is
   computed with that policy.
7. **`--client` on `implement` and `correct`.** The scheduled client is
   the policy's `implementer` or `corrector`. `--client codex` is
   refused with `NoEditingProfile { client }` before anything is staged,
   appending nothing and keeping an armed waiver (as dogfood-23 ruling
   21's departure refusals); `--client claude` is no departure, so a
   `--reason` with it is `NoDeparture`. Both commands keep taking their
   client from the policy, not `defaultRoleClients`.
8. **Status and next.** `status` prints `report.state.session.policy`
   with `policySources`, and `report.state.session.nextReview` (the
   `ReviewDue` or `NoReviewOwed`). `next` names the scheduled review's
   client and scope on its review line (for example `review (claude,
   since-last)`), keeps the gate line, and judges the review by the
   scheduled client's pin and hold.
9. **The guidance** (design, "The coordinator's choice"). A section
   "Choosing a client" in `docs/how-it-works.md`: the five levels; the
   default schedule; the reasons that count for a departure (the
   scheduled client is out of quota or near a window's end; findings of
   a kind the other client has found and this one missed, such as
   concurrency, performance or proofs; a correction that only touched
   docs; the owner asked) and what does not (saving the scarce client on
   a first review or a gate). `CHANGELOG.md`: with no `clients` key a
   target's reviews change on upgrade (Claude reviews the rounds
   between), and `"clients": { "reviewer": "codex" }` restores Codex for
   every round.
10. **Carried from dogfood-23** (the roadmap's three): restore coverage
    in `test/features/session-model-tree-restore.ts:83` uses the model's
    current-line membership, with a counterexample of a usable review a
    back-up superseded and two known, different trees;
    `src/facade/README.md:95` says a session review raises a log below
    5 straight to 5 (`ReviewScoped`); `README.md`'s opening and
    `docs/how-it-works.md` describe the configuration this slice adds.
11. **Test-first, within the sandbox; prose** (as dogfood-23 rulings 14
    and 15). Write each fact's test before its code; you cannot run the
    suite, which the coordinator runs outside the sandbox after each
    step and returns as rulings. In the handoff, mark each new test as
    new behavior or regression guard. Write prose to `AGENTS.md`'s
    writing rules and pass `bun run prose`.
12. **Verification** (F1, coordinator's call). After implement the
    coordinator runs the full suite outside the sandbox, and also runs
    the new-behavior tests against the base revision (adc8a68's
    source with the new test files) to confirm each fails there,
    reporting both as rulings; guards may pass on the base. The C8
    fixture is a log written in the test from slice 1's encoded event
    shapes (`test/fixtures/events/encoded-events.json` holds them),
    not a file from outside the worktree. The coordinator reviews the
    prose after the session (F2): the humanizer skill is not vendored.
13. **Order of the pieces** (F3). The standing gate comes first: from the
    recorded policy's `review.gate`, each attempt's recorded client
    (`Intended.client`) and scope (`ReviewScoped`), and the current
    line, as `standingGateOf` does today. `nextReview` uses it; close's
    gate reads the same `standingGate`. The launch's scheduled and
    chosen client are resolved from the fold `runAttempt` takes under
    the project lock (`src/program/attempt.ts:118`), the same fold
    admission uses: `reviewPlan` (`src/program/review.ts:110`) no longer
    fixes its provider before the lock, and nothing reads the policy
    from a second, unlocked fold.
14. **Status and next** (F5; replaces ruling 8's display; the owner
    approved the output on 2026-12-07). The schedule and the verdict
    stay separate. `status`: `report.state.session.policy`,
    `policySources` (absent for a session with no `PolicyRecorded`,
    whose `policy` is `legacyPolicy` with Claude editing roles), and
    `nextReview` (the `ReviewDue` or `NoReviewOwed` of ruling 5, whatever
    the state: before implement it names the first review). `next`: a
    `review` line, in text `review (<client>, <scope>): <verdict>` and
    in JSON the existing `command` and `verdict` plus `scheduled: {
    client, scope }`, additive; with `NoReviewOwed` the line is the
    optional re-review's, scheduled as the gate client on the whole tree,
    when `awaitsReReview` holds, and is otherwise judged as today. The
    "gate owed" line shows whenever `nextReview` owes the gate, including
    while the review line's verdict is refused (an unusable gate attempt
    awaiting `back-up`), and the verdict says why.
15. **The format at open** (F6). A `session open` now raises a log below
    5 to 5 in its open batch (`PolicyRecorded`); a review in a session
    opened before this release still raises one to 5 through
    `ReviewScoped` (the carried sentence). The CHANGELOG's upgrade note
    says the default applies to sessions opened after the upgrade. Step
    4 also covers the plan's roadmap line, which the coordinator adds
    (the roadmap is outside this task's files).
16. **The re-review after a partial overrule** (F4; owner, 2026-12-07).
    It keeps today's rule in this slice: its snapshot must equal the
    reviewed tree, so a logged `tl change` after the review refuses it
    with `TreeChanged`, as before. Slice E's accepted set changes it.
    Design rule 5's "since-last diff holds only logged changes" applies
    from slice E; in this slice that diff is empty. `next` judges the
    re-review by that rule.
17. **Legacy provenance and the JSON** (F11; owner, 2026-12-07): ruling
    14's display is the owner's choice: `policySources` absent for a
    legacy session; `next --json` gains `scheduled` and loses nothing.
18. **Configuration errors** (F8). `ConfigUndecodable`'s reason names
    the conflict or the path: "clients: reviewer and review are
    exclusive", "clients.review: unknown key <k>", "clients: unknown key
    <k>", and ruling 3's sentence for `clients.implementer` or
    `clients.corrector`. A required `clients` field of the decoded
    configuration is the resolved policy with its sources; the full
    configuration equality test and the harness settings
    (`test/program/session-harness-git.ts:88`) gain it.
19. **Flags as values** (F8). A flag of `session open`, `implement` or
    `correct` whose value is missing or is another flag (`--reviewer
    --task x`) is a usage error naming the flag that lacks its value,
    with the other required flags given.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| `nextReview`, generated: over generated policies, including ones whose `between` and `gate` differ, and current lines (reviews by both clients and scopes, all outcomes including asked-for-changes with no findings, overrules, corrections, logged changes, back-ups, retries), it equals a reference written in the test from ruling 5's rules over the model's own ancestry and outcomes (not production's gate or last-review helpers) at every event prefix. Coverage requires each rule, witnessed by a prefix where the answer depends on it: rule 2 after a review that passed with every finding overruled (design F3); rule 3 with the standing gate earlier than *last*; rule 4 after a since-last review by the gate client; a partial overrule; a review with no findings block; an unusable gate before and after its back-up; a backed-up passing gate. | Reading *last* only; rule 2 folded into rule 4; a fixed policy. |
| The plain map is today's: under `plainMap(codex)`, `plainMap(claude)` and `legacyPolicy`, every `ReviewDue` names that client on the whole tree, and rule 4, reached by a passing departure with no standing gate, names the same. | A plain map with a since-last scope; a Codex-only expansion. |
| A nondefault recorded policy drives every path (F7): open with `--first-reviewer codex --gate-reviewer claude`, then change the configuration to `reviewer: codex`; `status` shows the opened policy and its `flag` sources; after a passing Codex review, `next` names `review (claude, whole)`, a flagless review launches Claude whole, and `close --finished` before it refuses `GateReviewOwed { gate: claude }`. Under a policy with since-last between, the optional re-review after an all-overruled gate is scheduled as the gate client, whole. | A fixed default; the live configuration; the legacy gate. |
| The default schedule end to end through Program, flagless (no `--client`, `--scope` or `--reason`; `--waive` and `--attest` as usual): implement, review (Codex whole, asks changes), correct, review (Claude since-last: `Intended.client` Claude, `ReviewScoped.sinceTree` the first review's tree, the brief naming that tree, no `ClientChosen`; passes), review (Codex whole, the gate), close finished; the close before the gate refuses `GateReviewOwed { gate: codex }`. | A Claude since-last review counted as the gate. |
| Rule 2 (design F3), through Program: Codex asks changes, every finding overruled, correct; the next flagless launch is Claude since-last, not the gate. | Scheduling the gate on an unverified correction. |
| C8 (ruling 12's fixture): a log in slice 1's shapes (a session with `ReviewScoped`, a `ClientChosen` and no `PolicyRecorded`) folds to `legacyPolicy` with Claude editing roles and no `policySources`; its replayed `ClientChosen.scheduled` and recorded scopes are kept as written; after a correction its flagless review is Codex whole; its gate is a passing Codex whole review. | A missing policy read as the default; historical choices recomputed. |
| `PolicyRecorded`: round-trips; `formatNeeded` 5; in the open batch right after `SessionOpened`; the resolved values and `sources` per field for: no `clients` key (all `default`), the plain form, the review form with one key, a configured value equal to its default (still `configuration`), a flag over the configuration; the real SQLite header reads 5 after an open of a log at 2. | A source recorded for the form, not the field; a header left below 5. |
| Configuration (ruling 18): both forms decode; `reviewer` with `review`, an unknown key in `clients` and in `clients.review`, and `codex` in each editing role are refused with the exact reasons; an absent key keeps the default. | A silent default for a refused value. |
| `session open`'s flags (ruling 19): precedence per field; `--reviewer claude --between-scope since-last` records first, between and gate Claude and scope since-last, all `flag`; `--reviewer codex` alone over a configured since-last scope gives whole; `--reviewer` with each of the three reviewer flags exits 2; `--implementer codex` exits 2 with ruling 3's reason; `--reviewer --task x` with `--tranche` given exits 2 naming `--reviewer`; through `main`, stdout empty on each. | A flag swallowing the next flag. |
| `--client` on the editing roles, through Program, for both: `--client codex` refuses `NoEditingProfile` before settle, snapshot, grant or launch, the log and the armed waiver unchanged; `--client claude --reason x` and `--reason x` alone refuse `NoDeparture`; `--client claude` runs and writes no `ClientChosen`; `--client gpt` exits 2. | A Codex editing launch. |
| Departures inherit the schedule's other half: after a correction under the default, `review --client codex --reason x` records `chosen: codex since-last`; `review --scope whole --reason x` records `chosen: claude whole`. | A resolver resetting an omitted scope. |
| `next` and quota (ruling 14): the scheduled Claude review with Claude's quota held is allowed with `--waive`; with a non-quota hold it is refused; with Codex's quota held it is allowed; JSON for gate-due, `NoReviewOwed` and the optional re-review, each against a literal; an unusable gate attempt shows the gate line and a refused review line. | Quota checks skipped. |
| Departures against the recorded policy: under the default, after a correction, `review --client codex --scope whole --reason x` records `ClientChosen { scheduled: claude since-last, chosen: codex whole }`; `review --client codex` without a reason refuses `DepartureNeedsReason { scheduled: claude since-last }`; with the gate owed, a flagless review is Codex whole with no `ClientChosen`. | Departures judged against `legacyPolicy`. |
| Status and next: `status` prints the policy, its sources and `nextReview` against literal JSON for a default session after a correction; `next` names `review (claude, since-last)` and judges it on Claude's pin and hold (Claude pinned wrong: refused; Codex held: allowed), and after the passing Claude review names the gate review on Codex. | `next` judging the scheduled review on Codex. |
| The carried coverage fix (ruling 10): the restore flag fails on a model run whose only usable review a back-up superseded, that review still unwithdrawn and its trees known and different; the existing positive fixture gains an explicit current-line position. | Searching all attempts. |
| CLI: `session open --tranche t --task f --first-reviewer claude --between-scope whole` parses; `--between-scope partial`, `--gate-reviewer gpt`, a repeated flag, a missing value exit 2. `implement --client claude` and `correct --findings f --client claude` parse. | Accepting an unknown client. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above and their tests, and dogfood-23's
   new tests (`test/features/standing-gate*.ts`, `gate-*.ts`,
   `test/program/review-*.test.ts`, `close-gate.test.ts`,
   `next-clients.test.ts`).
3. Test-first (ruling 11). Run `bun run docs` and `bun run check`. Put
   new cases in focused test files; the 250-line limit applies to tests
   too. `cli-step-arguments.ts` is 249 lines and `tarlatan-config.ts`
   224: put `session open`'s new parsing and the `clients` decoding in
   their own modules.
4. Documentation: the Domain README (the policy, `PolicyRecorded`,
   `PolicySources`), the Features README (`nextReview`, the schedule's
   uses), the Format README (the `clients` key), the Program README
   (`session open`'s resolution, the launches' clients), the Facade
   README (the flags, refusals and exit codes, `status`'s fields, `next`'s
   review line, ruling 10's format sentence), `README.md` and
   `docs/how-it-works.md` (ruling 9's section, ruling 10's opening), and
   the CHANGELOG under "Unreleased" (ruling 15). The coordinator runs
   `bun run comments`, a doc sweep and the prose review after the
   session, and adds the roadmap's plugin line.

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: the encoded-event
  golden fixture and the format classification test gain
  `PolicyRecorded`; the hold inventory lists it as hold-neutral;
  `session open`'s batch assertions gain it; hand-built `OpenSession`
  fixtures and `status` literals gain `policy`, `policySources` and
  `nextReview`; dogfood-23's tests that build sessions with no
  `PolicyRecorded` keep their legacy expectations; tests that now open
  sessions under the default and expect a Codex flagless review after a
  correction change to Claude since-last or open with `--reviewer
  codex`, each listed. Also (F9, F10):
  `test/program/session-open-task-batches.test.ts:20` keeps its log-at-2
  case with a legacy seed and asserts a new open raises the log to 5;
  `test/program/production-status-versions.test.ts:120` expects 5 after
  an open; `test/program/next.test.ts:58`'s golden files
  (`test/fixtures/next/*.txt`, such as `after-implement.txt`'s review
  line) take ruling 14's review line; the usage assertions in
  `test/facade/cli-follow.test.ts:179` gain the new options and keep the
  `--follow` checks; `test/lint/fixture-expectations.ts:34`'s
  independent list gains `PolicySources`' three names and
  `test/lint/fixtures.test.ts:119`'s count goes from 50 to 53;
  `test/format/tarlatan-config.test.ts:31` and
  `test/program/session-harness-git.ts:88` gain the decoded `clients`.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration other than ruling 2's registration, check scripts,
  `package.json`, `bun.lock` or CI.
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
  the handoff marks each as new behavior or regression guard.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.
