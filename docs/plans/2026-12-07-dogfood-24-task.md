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
   `policySources`, and `standingGate` is computed with that policy.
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

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| `nextReview`, generated: over generated policies and current lines (reviews by both clients and scopes, all outcomes including asked-for-changes with no findings, overrules, corrections, logged changes, back-ups, retries), it equals a reference written in the test from ruling 5's rules at every event prefix. Coverage requires each rule; rule 2 after a review that passed with every finding overruled (design F3); rule 3 with the standing gate earlier than *last*; rule 4 after a since-last review by the gate client. | Reading *last* only; rule 2 folded into rule 4; a fixed policy. |
| The plain map is today's: under `plainMap(codex)` and `legacyPolicy`, every `ReviewDue` is Codex whole and rules 2, 4 and 5 agree. | A plain map with a since-last scope. |
| The default schedule end to end through Program, flagless: implement, review (Codex whole, asks changes), correct, review (Claude since-last, no `ClientChosen`, passes), review (Codex whole, the gate), close finished; the close before the gate refuses `GateReviewOwed { gate: codex }`. | A Claude since-last review counted as the gate. |
| Rule 2 (design F3): Codex asks changes, every finding overruled, correct; the next flagless review is Claude since-last, not the gate. | Scheduling the gate on an unverified correction. |
| C8: a log written by dogfood-23's build (a session with `ReviewScoped`, a `ClientChosen` and no `PolicyRecorded`) folds to `legacyPolicy` with Claude editing roles; its flagless review is Codex whole; its gate is a passing Codex whole review. | A missing policy read as the default. |
| `PolicyRecorded`: round-trips; `formatNeeded` 5; in the open batch right after `SessionOpened`; `sources` per field for: no `clients` key (all `default`), the plain form, the review form with one key, a flag over the configuration. | A source recorded for the form, not the field. |
| Configuration: both forms decode; `reviewer` with `review`, an unknown key, `"implementer": "codex"` each refused with the exact reason; an absent key keeps the default. | A silent default for a refused value. |
| `session open`'s flags: precedence per field; `--reviewer claude --between-scope since-last` records first, between and gate Claude and scope since-last, all `flag`; `--reviewer` with `--gate-reviewer` exits 2; `--implementer codex` exits 2 with ruling 3's reason; a flag value that is another flag (`--reviewer --task`) exits 2; stdout empty on each. | A flag swallowing the next flag. |
| `--client` on the editing roles: `implement --client codex` and `correct --client codex` refuse `NoEditingProfile`, append nothing, take no grant and keep an armed waiver; `--client claude --reason x` refuses `NoDeparture`; `--client claude` runs. | A Codex editing launch. |
| Departures against the recorded policy: under the default, after a correction, `review --client codex --scope whole --reason x` records `ClientChosen { scheduled: claude since-last, chosen: codex whole }`; `review --client codex` without a reason refuses `DepartureNeedsReason { scheduled: claude since-last }`; with the gate owed, a flagless review is Codex whole with no `ClientChosen`. | Departures judged against `legacyPolicy`. |
| Status and next: `status` prints the policy, its sources and `nextReview` against literal JSON for a default session after a correction; `next` names `review (claude, since-last)` and judges it on Claude's pin and hold (Claude pinned wrong: refused; Codex held: allowed), and after the passing Claude review names the gate review on Codex. | `next` judging the scheduled review on Codex. |
| The carried coverage fix (ruling 10): the restore flag fails on a model run whose only usable review a back-up superseded. | Searching all attempts. |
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
   the CHANGELOG under "Unreleased". The coordinator runs `bun run
   comments` and a doc sweep after the session.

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
  codex`, each listed.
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
