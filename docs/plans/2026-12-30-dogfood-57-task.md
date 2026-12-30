# dogfood-57: a sweep of three Queue items

Status: draft, 2026-12-29. The task review has not run, and the owner has
not approved the session.

This is a sweep slice (`docs/backlog.md`, preamble). It contains Q5, Q18,
and Q17 without the note that moved to Q2. The owner chose the three items on
2026-12-29. They do not depend on each other.

## The problem

- Q17: The last gate review of dogfood-56 (`my9ekknj-kbdqgt`) left four
  minor findings, F1 to F4: three gaps in tests, and wrong comments. Also,
  when a review ran after a settlement but did not count for it, `next`,
  `status`, and `tl account` say that the settlement "awaits a review"
  (`src/format/account-ledger.ts:82`) and do not say why.
- Q5: No check reads the rules of `docs/backlog.md`. The coordinator
  closed train 2 without presenting the decision docket, and no check
  reported the omission.
- Q18: `ci_mutants.py`, `runner.py`, and `mutants.yml` plant faults in
  a tree and run its tests on GitHub. The project relies on the results, and
  the three files have no tests. The coordinator commits the three files to
  `tools/coordinator/` unchanged, together with this task, because the
  implementer can read only the worktree.
- Ruling 8: In run 52650959222 a GitHub runner printed nothing for
  7.7 seconds. One test failed because it ran longer than Vitest's default
  limit of 5 seconds (the last test of
  `test/program/overrule-elsewhere-refused.test.ts`). In each of the five
  runs before that one, the whole file took less than 0.3 seconds.

## Input domain

- Q17: the states of a settlement that dogfood-56 defines ("Terms" in
  `docs/plans/2026-12-28-dogfood-56-task.md`). Do not add an event
  or a state; the log stays at format 6.
- Q5: the two files in the repository, `docs/backlog.md` and
  `CHANGELOG.md`, in the form they have now. A file that does not have the
  expected form fails the test. The test never skips a row it cannot read.
- Q18: a list of mutants written by the coordinator. When the list breaks a
  rule of `checked` in `ci_mutants.py`, the script stops before it pushes.

## Rulings

The owner made ruling 8, and the coordinator made the others, on
2026-12-29. The task reviewer may question the coordinator's. The
implementer treats all of them as final.

1. Do not change a command rule. What `tl next` allows or refuses stays
   the same.
2. An awaiting settlement gains an optional reason, which tarlatan prints
   wherever it prints that state: after "awaits a review"
   (`src/format/account-ledger.ts`) and after "awaiting a review"
   (`src/format/account-settlements.ts`). The coordinator invented the
   procedure below; "Ruling 2: claims and limits" says what was checked. The
   reason concerns one review: the last usable review on the current line
   that was launched after the change was logged. When there is none, tarlatan gives no
   reason, and the output is as it is today. Otherwise the reason is the
   first of these that is true:
   - the review was given another tree than the current one, which is the
     tree that `resolvedTree` gives, also when `worktreeTrusted` is false;
   - tarlatan kept no tree at the end of the review;
   - the tree at the end of the review is not the tree the review was given;
   - `worktreeTrusted` (`src/features/settlement-states.ts`) is false: an
     implementation or correction is running, was interrupted, or ended
     unusable, or a restore is pending.

   When none of the four is true, or the log does not have the tree that the
   review was given, tarlatan gives no reason. Every reason is a tagged
   value with the review's id. It is the optional key `notCounted` of
   `SettlementAwaiting`, and `awaitingSettlement` in the ledger has the same
   key with the same value. The key is absent when there is no reason. The
   text gives the review's id for the first three reasons.

   `covers` in `src/features/settlement-states.ts` already tests the same
   facts to decide the state. Leave its answers as they are, and build the
   reason from the same tests, so that the two cannot disagree.
3. F4: correct the comments in `src/domain/next-review.ts`,
   `src/features/review-schedule.ts`,
   `src/features/command-refusals-gate.ts`, and
   `src/features/command-rules-gate.ts` that say or imply that
   tarlatan can allow `review` because of a settlement in the state
   `NoReviewOwed`. In that state the last review passes. Tarlatan allows
   `review` because of a settlement alone only after a review that asked
   for changes. Statements about an overrule are true and stay.
4. Q5 is `test/docs/backlog.test.ts`. Its rules are functions over text, so
   that each counterexample is a short text in the test. Parse Markdown
   with `markdown-it`, which is installed, and decode rows with Schema.
   Never read the clock.
5. The backlog's preamble gives the last closed train and its day. The
   test also requires that `CHANGELOG.md` has a closing list for that train
   with the same day. The test then fails when the coordinator updates only
   one of the two files.
6. Q18: do not change what the scripts do. Change them only as far as the tests
   need: `ci_mutants.py` must be importable without running, and its checks
   must take the repository as an argument. Do not add an option or an
   environment variable that selects a behavior.
7. The tests of Q18 do not use the network or start a hosted run. The tests of
   `runner.py` put a stand-in for `bun` first on `PATH`, which writes the
   JSON that Vitest would write. The coordinator shows the real behavior by
   a hosted run (see "Done when").
8. (Owner, 2026-12-29.) On GitHub, and only there, the default time limit of
   a test is 30 seconds: every test command in `check.yml` and
   `check-parallel.yml` passes `--testTimeout=30000`. A test with a limit
   of its own keeps it, and `bun run test` on the Mac stays as it is. The
   coordinator edits the two workflows after the implementation and logs
   the edit with `tl change`. The implementer changes
   `test/docs/check-workflow.test.ts` to expect the new command. The changed
   test fails until the coordinator edits the workflows.

### Ruling 2: claims and limits

On 2026-12-29 the coordinator checked ruling 2 by brute force, on every
history of up to five operations over three contents, and of up to six over
two. An independent reviewer then tried to break it, also on 11,413
generated histories with tarlatan's own code, and found no false reason.
Its five findings led to the exact wording of ruling 2 and to the first
three limits below. The models, their grammar, and their output are in
`~/Desktop/tarlatan-runs/dogfood-57/ruling-2`, outside the repository.

| Claim | Checked by |
|---|---|
| A settlement in force never has a reason | the model; fact 4 |
| When a reason is given, it is true, and because of it the review it concerns does not count for the settlement | the model; fact 4 |
| In a session opened under 0.3.0 or later, an awaiting settlement has a reason whenever a usable review on the line was launched after the change | the model; fact 4 |

| Limit | Why it is accepted |
|---|---|
| A review that a back-up took off the current line gives no reason, even when it was given the current tree. For example, a settling change makes B, a review of B is usable, and a back-up goes to the review before the change | `tl status` lists the attempts that were backed up. The next review of B settles the finding |
| Only the last usable review is explained. A later review that ended unusable, or an earlier usable one, is not | the reason names the review it is about |
| After an unusable review with no usable one, there is no reason. `next` shows the outcome of that review only while it is the last attempt | `status` keeps the outcome |
| The model has no running edit and no pending restore. It treats both as it treats an edit that ended unusable | `worktreeTrusted` combines the three in one answer |

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | F1: `overrule` with an explicit qualified id gets the same verdict on a log with settlements and on that log without them, each judged with its own ledger. One case has a finding whose settlement is in force | `overrule` left out of the comparison; one ledger used for both logs |
| 2 | F2: `test/program/account-settled-handoff.test.ts` records a review that really stopped, and checks both outcomes of dogfood-56's fact 14 | a review recorded as `Success` and called stopped |
| 3 | F3: a launch refused with `BriefTooLarge` leaves no brief file | a brief published before the refusal |
| 4 | each reason of ruling 2 has its own case, in the text and in the JSON of `next`, and in both places where `tl account` prints the state. After a covering review and then a correction that ended unusable, the reason is the fourth; when two reasons are true, the first in the list is given; with no review after the change, the output equals today's | one reason for all; a reason shown for a settlement in force; "another tree" given because the current tree is unknown after an unusable correction |
| 5 | the test fails on a Queue with 21 rows, with a row that has no expiry, with an expiry on the day the last train closed or earlier, and with no rows at all; it passes with 20 rows and with "spine" as an expiry | an unreadable row skipped; an empty table that passes |
| 6 | from train 2 on, a closing list with no line that starts with "Decision docket:" fails; the list of train 1 passes without that line; a preamble whose train or day differs from the changelog's fails | the words found in another train's list |
| 7 | the repository's own two files pass facts 5 and 6 | the test run on its fixtures only |
| 8 | `runner.py` exits 0 only when the control passes and each mutant ends with a failed assertion. It exits nonzero for a mutant that survives, a test file that does not load, a skipped test, an error other than a failed assertion, and a control that fails | an error counted as a kill |
| 9 | after each mutant, `runner.py` has put the file back byte for byte, also when the tests failed | two faults planted at once |
| 10 | `ci_mutants.py` refuses, before any push, a mutant that applies zero times or twice, one that changes nothing, an empty list, a repeated name, the name "control", and a test file that the tree lacks | a refusal that comes after the push |
| 11 | every test command of both workflows, each shard included, passes the limit of ruling 8 | one shard or one workflow without it |

## Documents

- `tools/coordinator/README.md` describes the three files as it describes
  `ci-check.sh`: what they do, how to read the result, what must be
  installed, and the limits of the result. The tests run on Linux only, a
  killed mutant shows only that the tests catch that one fault, and the
  branch is public.
- `CHANGELOG.md`, under "Unreleased": the reason of ruling 2.
- `docs/how-it-works.md`, `docs/coordinating.md`, and the README of each
  layer under `src/` that changes. Update every passage in these documents
  that describes an awaiting settlement.

## Rules for the implementer

- Do not loosen, delete, or skip an existing test. Only a test that expects
  the exact text of an awaiting settlement, or the test command of a
  workflow (ruling 8), may get a new expected value. In the handoff, list
  each changed value and the reason.
- House style (`AGENTS.md`): decision-core-architecture,
  readable-functional-code, and effect-v4, the module and declaration
  limits, 80 columns, TSDoc on exports, no lint-disable comments.
- Run every shell command from the worktree root. Run the test files you
  change through `tl-test`, and give its result lines in the handoff.
- You cannot delete files. Do not create a scratch file in the
  repository.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, `docs/backlog.md`,
  `tools/coordinator/ci-check.sh`, or anything under `.claude/`,
  `.github/`, or `tools/prose/`.
- If the sandbox refuses a check, say so in the handoff and finish the rest.
  The coordinator runs that check. Do not write `Work incomplete:` only
  because the sandbox refused a check.

## Done when

- `bun run check` and `bun run docs` pass, and the changed test files pass
  through `tl-test`.
- After the implementation and after each correction, the coordinator runs
  the full suite on GitHub on the exact tree that the step left.
- Before the gate review, the coordinator runs `ci_mutants.py` from the
  final tree twice on GitHub. A list of real faults, at least one for each
  of facts 1 to 6, must pass. A list with a harmless change and a file that
  does not load must fail.
- The handoff lists every file changed and why, and says which test shows
  each fact.

## Scope

Not in this slice: when tarlatan may show a finding as "answered, reviewed"
(Q2), any other change to the workflows (Q6), an upgrade of Effect (Q19),
and mutants as a step of `tl`.

No row of `2026-11-23-prior-art-lessons.md` applies: its one row on
findings is about which of them go to the fixer.
