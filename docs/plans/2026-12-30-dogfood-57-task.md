# dogfood-57: a sweep of three Queue items

Status: done. The owner approved the session on 2026-12-29, after two Codex
task reviews ("Task review" below). The session record is at the end.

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
   that was launched after the change was logged. Choose it by log order
   alone, also when its change list at launch lacks the change. When there is
   none, tarlatan gives no reason, and the output is as it is today.
   Otherwise the reason is the first of these that is true:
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
   facts about trees to decide the state, and it also requires the change in
   the review's list at launch. Leave its answers as they are, and build the
   reason from the same tests of trees and trust, so that the two cannot
   disagree.
3. F4: correct the comments that say or imply that tarlatan can allow
   `review` because of a settlement alone when the last review passes. They
   are in `next-review.ts` in `src/domain`, in `src/program/review.ts`, and
   in `review-schedule.ts`, `command-refusals-gate.ts`,
   `command-rules-gate.ts`, and `command-rules-review.ts` in `src/features`.
   Tarlatan allows `review` because of a settlement alone only after a
   review that asked for changes. Statements about an overrule are true and
   stay.
4. Q5 is `test/docs/backlog.test.ts`. Its rules are functions over text, so
   that each counterexample is a short text in the test. Parse Markdown
   with `markdown-it`, which is installed, and decode rows with Schema.
   Never read the clock.
5. The backlog's preamble gives the last closed train and its day. The
   closing list of the highest-numbered train in `CHANGELOG.md` must give
   the same train and the same day, and the preamble's current train must be
   the one after it. The test then fails when the coordinator updates only
   one of the two files. It can show only that a decision about the docket
   is on record, and not that the coordinator presented the docket in time.
6. Q18: do not change what the scripts do, with one exception. `runner.py`
   reads and writes the file as text, which turns CRLF line ends into LF.
   Make it plant the fault in the file's bytes and put the same bytes back. A
   mutant is killed when at least one test fails with an `AssertionError`,
   also when another test fails with a different error. That is the rule
   today, and it stays. The script looks for the word `AssertionError`
   anywhere in a failure's message, because a property test quotes the
   assertion inside a longer message. So an error whose message only mentions
   the word also counts as a kill. State that limit in the README, and keep
   the behavior.
7. The tests of Q18 are Vitest files under `test/tools/`, so that `bun run
   test` and `tl-test` both run them. They start the scripts with `python3`,
   as `test/lint/lost-comments.test.ts` does. They do not use the network or
   start a hosted run: stand-ins for `bun`, `git`, and `gh`, first on `PATH`,
   give the scripts prepared answers and record each call.
8. (Owner, 2026-12-29.) On GitHub, and only there, the default time limit of
   a test is 30 seconds: every test command in `check.yml` and
   `check-parallel.yml` passes `--testTimeout=30000`. A test with a limit
   of its own keeps it, and `bun run test` on the Mac stays as it is. The
   coordinator makes this whole change after the implementation, the two
   workflows and the test of fact 11 together, and logs it with `tl change`
   before the first review. The implementer does not edit
   `test/docs/check-workflow.test.ts`.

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
| 1 | F1: `overrule` with an explicit qualified id gets the same verdict on a log with settlements and on that log without them, each judged with its own ledger. In one case the finding's settlement is in force: the two ledgers give the finding different dispositions, and `overrule` is allowed on both logs and appends `FindingOverruledElsewhere` on each. The test shows that each verdict used its own log's ledger, for example with a second finding that only one of the two ledgers lets `overrule` accept | `overrule` left out of the comparison; one ledger used for both logs; two equal refusals |
| 2 | F2: `test/program/account-settled-handoff.test.ts` records a review that ended unusable because its reviewer stopped, and checks both outcomes of dogfood-56's fact 14. `change` is refused right after such a review, so a back-up to the implementation comes between the two. The change to the fixture is local to this test, or the other tests that use `stoppedReview` pass unchanged | a review recorded as `Success` and called stopped |
| 3 | F3: a launch refused with `BriefTooLarge` leaves no brief file, and the step that publishes a brief was never called | a brief published before the refusal, also one removed again |
| 4 | each reason of ruling 2 has its own case, in the text and in the JSON of `next`, and in both places where `tl account` prints the state. After a covering review and then a correction that ended unusable, the reason is the fourth. More cases: two usable reviews after the change, where the later one is explained; a later unusable review; a review that a back-up took off the line; a review with no recorded tree; and a review of A after the change, when the tree went from B back to A and later to B again, so that the review's list at launch lacks the change. The fourth reason is tested with a running edit, an interrupted edit, an edit that ended unusable, and a pending restore. Each case checks the review's id, or that the key is absent. The JSON of `status` is checked too, and both places in the JSON of `tl account`. For each two neighbors in the list of reasons that can both be true, a case has both, and the first is given; with no review after the change, the output equals today's | one reason for all; a reason shown for a settlement in force; "another tree" given because the current tree is unknown after an unusable correction |
| 5 | the test fails on a Queue with 21 rows, with a row that has no expiry, with an expiry on the day the last train closed or earlier, with a date that does not exist, with a row that has a cell too many or too few (the cells that remain are all valid), and when the Queue's table is missing; it passes with 20 rows, with "spine" as an expiry, and with a table that has no rows, since "Parallel tranches" in the backlog foresees an empty Queue | an unreadable row skipped; a missing table taken for an empty one; the cells that `markdown-it` drops or adds without a word |
| 6 | the test fails when the closing list of any train from train 2 on has no line that starts with "Decision docket:", also when a newer train's list has the line. Only train 1 passes without it. The test also fails when only the preamble moved to the next train, when only the changelog has a newer closing list, when both give the same train with different days, and when the preamble's current train is not the one after the closed train | the words found in another train's list; only the latest list checked; any matching list accepted; the numbers compared and not the days |
| 7 | the repository's own two files pass facts 5 and 6 | the test run on its fixtures only |
| 8 | `runner.py` exits 0 only when the control passes and each mutant is reported as `KILLED`. One failed assertion beside a different error is a kill. For each other case the test checks the reported verdict and the nonzero exit: a mutant that survives, a test file that does not load, a skipped test, failures of which none is an `AssertionError`, a missing report, and a control that fails | an error counted as a kill; the report of the run before read again |
| 9 | after each mutant, `runner.py` has put the file back byte for byte, and while the tests run the file differs from the original only by the planted fault. This holds also when the tests failed or `bun` crashed, also after the last mutant, and also in a file with CRLF line ends, where the text to find spans a line end | two faults planted at once; the last file left changed; line ends changed during the run and put back after it |
| 10 | `ci_mutants.py`, started from the command line, exits nonzero with no `git push` among the recorded calls for a mutant that applies zero times or twice, one that changes nothing, an empty list, a repeated name, the name "control", a test file that the tree lacks, a wrong key, and an empty list of tests. The stand-in for `git` answers the calls before the check, so that each case reaches it. A valid list does reach `git push` | a refusal that comes after the push; a script that refuses everything |
| 11 | (the coordinator's) the test command of `check.yml` and each of the five shards in `check-parallel.yml` pass the limit of ruling 8 | one shard or one workflow without it |

## Documents

- `tools/coordinator/README.md` describes the three files as it describes
  `ci-check.sh`: what they do, how to read the result, what must be
  installed, and the limits of the result. The tests run on Linux only, a
  killed mutant shows only that the tests catch that one fault, and the
  branch is public.
- `CHANGELOG.md`, under "Unreleased": the reason of ruling 2.
- `README.md`, `docs/how-it-works.md`, `docs/coordinating.md`, and the
  README of each layer under `src/` that changes. Update every passage in
  these documents that describes an awaiting settlement. Where one says that
  a settlement lets `review` run again, it must also say that the review
  that raised the finding asked for changes (`docs/coordinating.md`,
  "Findings", leaves that out).

## Rules for the implementer

- Do not loosen, delete, or skip an existing test. Only a test that expects
  the exact text or the exact value of an awaiting settlement, such as
  `test/features/settlement-ledger.test.ts`, may get a new expected value.
  In the handoff, list each changed value and the reason.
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
  through `tl-test`. No test is red at the handoff.
- After the implementation and after each correction, the coordinator runs
  the full suite on GitHub on the exact tree that the step left.
- Before the gate review, the coordinator runs `ci_mutants.py` from the
  final tree twice on GitHub. In the first run, with real faults, at least
  one for each of facts 1 to 6, the control must pass and each fault must be
  reported as `KILLED`. In the second, with a harmless change and a file
  that does not load, the control must pass, the harmless change must be
  reported as `SURVIVED`, and the other as `ERROR`. The coordinator reads
  each line of the report, since the exit status alone could hide a wrong
  one. The two runs also test `mutants.yml`.
- The handoff lists every file changed and why, and says which test shows
  each fact.

## Scope

Not in this slice: when tarlatan may show a finding as "answered, reviewed"
(Q2), any other change to the workflows (Q6), an upgrade of Effect (Q19),
and mutants as a step of `tl`.

One row of `2026-11-23-prior-art-lessons.md` applies to ruling 2: compare
the tree before and after a review. `covers` has done that since dogfood-56,
and ruling 2 tells the coordinator when it failed.

## Task review

Codex task review `my9h3tgy-7xjxk3` (2026-12-29), eleven findings. The
coordinator checked them against the code and accepted all but half of F1.

- F1 (major): the runner changed CRLF line ends, reproduced by the
  coordinator. Ruling 6 and fact 9. Rejected: that a mutant with one failed
  assertion and one other error is no kill. An assertion did fail, so the
  tests caught the fault. Ruling 6 now says so.
- F2 (major): an existing test compares the whole awaiting settlement. The
  rules for the implementer allow that new value.
- F3 (major): a test would have been red at the handoff. The coordinator
  now makes the whole change of ruling 8.
- F4 (major): the latest closing list counts. Ruling 5 and fact 6.
- F5 (major): the hosted runs are judged line by line. "Done when".
- F6 (minor): the history of fact 2 can now happen.
- F7 (minor): two equal refusals no longer satisfy fact 1.
- F8 (minor): more cases, and the other JSON output. Fact 4.
- F9 (minor): malformed rows and dates. The Queue may be empty, as the
  backlog already foresees. Fact 5.
- F10 (minor): where the tests of the scripts are, and how fact 10 shows
  that nothing was pushed. Ruling 7 and fact 10.
- F11 (minor): two more files with wrong comments, and the prior-art row.
  Ruling 3 and "Scope".

Codex task review `my9hh1q2-2pfaa2` (2026-12-29), nine findings. The
coordinator checked them and accepted them, F8 in part.

- F1 (major): fact 6 read as if an older train could omit its docket line.
  It cannot. Ruling 5 now says what the line can show.
- F2 (major): how the review to explain is chosen. Ruling 2 and fact 4.
- F3 (minor): `docs/coordinating.md` gives the rule for a second review
  incompletely, and the list of documents left out `README.md`.
  "Documents".
- F4 to F7 (minor): cases that a wrong implementation would have passed.
  Facts 1, 3, 4, 5, and 6, and ruling 5.
- F8 (major): the runner takes any message that mentions `AssertionError`
  for a failed assertion. The behavior stays, for the reason in ruling 6, and
  the README states the limit. Fact 8 now checks each verdict.
- F9 (minor): the file's bytes are checked while the tests run too. Fact 9.

### Session record (my9hwj3k-fttt3c, 2026-12-29 and 2026-12-30)

The session used the default schedule. Claude (`claude-opus-5-5`)
implemented and corrected. Codex (`gpt-6.2-sol`) reviewed first and at each
gate, and Claude reviewed after each correction. The session opened on
`b035b61` with task rulings T1 and T2. Claude cost $25.01 (implement $16.82;
corrections $3.05 and $3.80; reviews $0.61 and $0.74). Codex ran on the
owner's subscription, so tarlatan recorded no cost in dollars for it.

GitHub ran the full checks (Linux) on each tree named below, and the
coordinator recorded the results with `tl check waive`. One of those records
was false; see gate review 1. The full suite did not run on macOS.

- Implement (Claude, `my9hwz6x-rp0fjy`). The coordinator then set the
  30-second test limit of ruling 8 in both workflows and logged the change
  (`my9kd0lk-i6em0b`), tree `50e4c922`. The checks passed (run 52669643306).
- Review 1 (Codex, whole, `my9kjgqb-l9h6k6`): two majors, five minors. The
  majors and one minor were ways around the new test of the backlog, such as
  a Queue row after a blank line, which the test ignored. The coordinator
  recorded two rulings: the test must report any text that it does not
  recognize (R3), and the documents must say when tarlatan gives no reason
  (R4).
- Correct 1 (`my9kqymz-wdif6e`): Claude corrected all seven. Tree
  `78a98e9e`. The checks passed (run 52672677275).
- Review 2 (Claude, `my9libob-rdwdem`): no findings.
- A Claude subagent of the coordinator compared the older statements in the
  documents with the slice and found eleven that the slice had made false or
  incomplete. The coordinator corrected them, and reworded two of the
  reasons that `tl` prints. The prose review of the new text reached its
  limit of three rounds with one strong and nine weak findings. The
  coordinator fixed those ten findings, and no new auditor read the fixes.
  The change is `my9m4nr8-690qd2`, tree `b7a0fb24`.
- The coordinator ran the two mutant runs of "Done when" on that tree. In run 52676269887
  the control passed, and `runner.py` reported all ten planted faults as
  `KILLED`. In run 52676272852 it reported the harmless change as `SURVIVED`
  and the file that does not load as `ERROR`, the results that "Done when"
  asks for.
- The full checks failed on that tree (run 52676267815): three lines that
  the coordinator had edited were longer than 80 characters. The coordinator
  nevertheless recorded that all eight jobs of the run had passed (waiver
  `my9mbb72-1ssfih`). The coordinator had written one shell command that
  tested the result and then made the record, and the shell did not stop
  when the test failed. The coordinator corrected the record in ruling R5.
  The coordinator now records a hosted check only with a script that refuses
  any result but success on the exact tree.
- Gate review 1 (Codex, whole, `my9mbopf-a94yuh`) therefore ran on a tree
  with a failed check, and its brief said that the check had passed. The
  reviewer raised two majors and five minors. Five of the seven were more
  ways around the test of the backlog. The coordinator wrapped the three
  lines (`my9mpsej-cffxau`). With the owner's approval, it ruled that the
  test accepts only the exact form that `docs/backlog.md` and `CHANGELOG.md`
  have now (R6). R7 replaced R6, because R6 also forbade every line that
  starts with `<`, and `CHANGELOG.md` has five.
- Correct 2 (`my9mqwbg-fktwf7`): Claude corrected all seven. Tree
  `8038fb81`. The checks passed (run 52680714487).
- Review 3 (Claude, `my9nkxnz-4iazgw`): one minor, about a test case that
  did not contain what its comment described. The coordinator fixed it by
  hand (`my9nosbr-tnfg1o`), tree `eb9d2983`. The checks passed (run
  52681981096).
- Gate review 2 (Codex, whole, `my9ny3cd-xbcu6y`): one major, three minors,
  none a fault in how `tl` behaves. Under the stopping rule that the owner
  had agreed to for this session, the coordinator overruled them and left
  them to a later session. Q17 in `docs/backlog.md` lists them.
- The coordinator closed the session as finished, with the owner's OK, after
  two corrections.
- "Done when" asks for the mutant runs on the final tree, before the gate
  review. Correct 2 had rewritten the test of the backlog after those runs,
  and the coordinator did not repeat them then. The second reader of the
  landing found this on 2026-12-31. The coordinator repeated both runs that
  day on tree `eb9d2983`, with the same results (runs 53051617021 and
  53051616766).

The landed slice is the session's final tree. The account is
`2026-12-30-dogfood-57-account.md`. `tl account` exited 0 and reported the
account complete, with no path landed outside the session.
