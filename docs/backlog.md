# Backlog

This file is the plan of record (owner, 2026-12-25). It supersedes
[the roadmap](plans/2026-11-24-robustness-roadmap.md), which is archived.

Releases run as trains. A train is one release and the steps around it
([Releasing](releasing.md)). It has no fixed day of the week.
Trains are numbered, and T1 was release 0.3.17.

The current train is T3, and T2 closed on 2026-12-28. The coordinator
updates this line in the train's closing commit
([Releasing](releasing.md#the-release-train), step 6), which also appends
to the just-released train's `CHANGELOG.md` entry.

T1 itself shipped only the two landed slices, dogfood-52 and dogfood-53,
and the documents of the owner's reform of 2026-12-25, this file among
them.

Sessions since the last sweep slice: 2 (dogfood-58 and dogfood-59; the sweep
slice was dogfood-57). The coordinator updates this line when a session opens
on this repository.

The spine is the decided work, Q1 to Q4; it does not expire and counts
toward the cap of 20 items. It ships as 0.4.0, except for the ledger
shown by `status` and `next` (dogfood-54), which changes no format and
shipped in 0.3.18.

The owner set the order of the next sessions on 2026-12-29: the sweep slice,
then Q19, Q20, Q16, Q9, Q2, and Q3, and then release 0.4.0 (Q4). Q19 was
small then, before the owner added its third part on 2026-12-31. Q20 and Q9
come before Q2 because the projects that use tarlatan have those two problems
now. An agent stops without usable work, or tarlatan refuses to go on from the
work it left (Q20), and a coordinator must start and record each GitHub check
by hand (Q9). Q16 comes before Q2 because,
until Q16 ships, a reader can take an incomplete review for a complete one.
Q19, Q20, Q16, and Q9 then ship in 0.4.0 too, with Q1 to Q3.

On 2027-01-01 the owner put Q17 before Q20, as the coordinator recommended.
Q17 includes the known faults of `evidence.py`, the script with which the
coordinator normally starts the gate reviews and the close in sessions on
tarlatan itself. One of these faults is major and can affect normal use: when
`--tl` is given a bare name such as `tl`, the script runs the wrapper of that
name on `PATH`, which may not be the one intended. Q17 therefore ships in
0.4.0 too, unless a release comes before it.

In the Queue's table, "Entered" is the day the item joined the Queue, and
"Expires" is the day four weeks later.

- Anyone may propose an item. The owner admits it, and the coordinator
  records it.
- The Queue holds at most 20 items. The coordinator refuses a new item
  past 20. To admit another, the owner may kill an item (its row is
  deleted) or displace it to Someday. The train's entry lists the killed
  and the displaced items.
- An item expires four weeks after it entered. The coordinator proposed
  this rule, and the owner agreed on 2026-12-28. Items used to expire
  after two trains, which came too soon once releases were frequent.
- When an item is part of a session's task, the coordinator renews it and
  sets the item's "Expires" to four weeks after the day
  the session opens.
- The coordinator deletes expired items without asking the owner. At each
  train's close the coordinator advances the current-train line, deletes
  every row whose "Expires" is that day or earlier, and lists the deleted
  items by name in the just-released train's `CHANGELOG.md` entry. Anyone
  may propose a deleted item again, as a new item, with evidence of a new
  instance of the problem, and the owner decides whether to admit it.
- When a train ships an item's work, the coordinator deletes the item's
  row at that train's close and lists the item as shipped in the train's
  `CHANGELOG.md` entry. A spine item, which never expires, leaves the
  Queue only this way.
- A sweep slice is a session whose task holds only Queue items outside
  the spine. Every fourth session on the tarlatan repository itself is a
  sweep slice. The coordinator keeps the count, and the first session
  after this reform lands is number one. The coordinator proposes the
  slice's items, and the owner approves the task as he does any other.
- Someday items are exempt from the cap and from expiry.

## Decision docket

The coordinator collects the decisions the owner must make and puts them
to him at each train. The first docket is
[the triage docket of 2026-12-25](plans/2026-12-25-triage-docket.md).

## Queue

| Id | Item | Class | Origin | Entered | Expires |
|---|---|---|---|---|---|
| Q1 | 41a, the rest | feature | 41 decisions | 2026-12-25 | spine |
| Q2 | 41b: close rules and gate budget | feature | 41 decisions | 2026-12-25 | spine |
| Q3 | Assisted-mode admission | removal | D4-B | 2026-12-25 | spine |
| Q4 | Release 0.4.0 | release | 41 decisions | 2026-12-25 | spine |
| Q5 | A gate test for this file | gate | reform | 2026-12-25 | 2027-01-26 |
| Q6 | A test that the two check workflows agree | gate | roadmap | 2026-12-25 | 2027-01-22 |
| Q7 | Split five modules near the line limit | refactor | reform | 2026-12-25 | 2027-01-22 |
| Q9 | `tl check` on GitHub runners | feature | roadmap | 2026-12-25 | 2027-01-22 |
| Q10 | Deny agents reads of the owner's credential files | feature | docket N1 | 2026-12-26 | 2027-01-23 |
| Q11 | Record the holder's exit; check the Node version | feature | docket N2 | 2026-12-26 | 2027-01-23 |
| Q12 | Refuse a launch under a replaced Codex profile | feature | docket N3 | 2026-12-26 | 2027-01-23 |
| Q13 | Correct the misleading brief and notice wording | feature | docket N4 | 2026-12-26 | 2027-01-23 |
| Q14 | Ask reviewers to open every changed file | feature | Hodos trial | 2026-12-27 | 2027-01-24 |
| Q15 | Report the changed files a reviewer never read | feature | Hodos trial | 2026-12-27 | 2027-01-24 |
| Q16 | Let a Claude task reviewer read `--include` files | feature | Hodos report | 2026-12-27 | 2027-01-24 |
| Q17 | Open findings from dogfood-57 and dogfood-58 | fix | dogfood-57 | 2026-12-29 | 2027-01-29 |
| Q18 | Put the mutant script in the repository | gate | dogfood-56 | 2026-12-29 | 2027-01-26 |
| Q19 | Upgrade Effect; use TypeScript 7; refuse old evidence | fix | durable-effect | 2026-12-29 | 2027-01-28 |
| Q20 | Stop losing work to "Work incomplete" | feature | interviews | 2026-12-29 | 2027-01-26 |
| Q21 | Set up a new project with one command | feature | Snoot | 2026-12-29 | 2027-01-26 |

In the notes below, "41 decisions" is
[the decisions note](plans/2026-12-25-dogfood-41-decisions.md), "reform"
is the owner's reform of 2026-12-25, "D4-B" is the owner's decision
of the same day to park pacing and unattended operation, and "docket"
is [the triage docket](plans/2026-12-25-triage-docket.md), whose items
N1 to N4 the owner admitted on 2026-12-26. "Hodos trial" and "Hodos
report" are two messages the Hodos project's coordinator sent on
2026-12-27; the owner admitted the three items from them that day.
"Interviews" are the answers that the coordinators of all eight projects
that use tarlatan gave on 2026-12-29. Condensed copies are in
`~/Desktop/tarlatan-runs/interviews-2026-12-29`, outside the repository.

### Q1. 41a, the rest

41a is the finding ledger: every finding of a session gets exactly one
disposition. All four of its slices have landed. Q1 stays in the Queue
until 0.4.0 ships the last two (see `CHANGELOG.md`). `tl account` has
shown the ledger since dogfood-53 (release 0.3.17), and `status` and
`next` have shown it since dogfood-54 (release 0.3.18). The last two
slices are unreleased: `tl overrule` accepts any finding of the session
(dogfood-55), and `tl change --settles` records a hand edit as a
finding's fix (dogfood-56). Each adds an event that needs log format 6.

The behavior is in `docs/plans/2026-12-13-dogfood-41a-design.md:57-117`.
The owner's answers A1 to A3 are in
`docs/plans/2026-12-25-dogfood-41-decisions.md:46-55`.

### Q2. 41b: close rules and gate budget

Build the close rules, the gate budget, and a record at every close of
the findings still undisposed (the `FindingsCarried` event). Generate test
histories from the command layer, so that they have the shape tarlatan's
own commands write.

The owner's answers B1 to B5 are in
`docs/plans/2026-12-25-dogfood-41-decisions.md:57-74`, and the order of
work is at lines 76-82. The need for production-shaped histories comes
from two findings of dogfood-53's second gate
(`docs/plans/2026-12-25-dogfood-53-task.md:237-243`), described in
the roadmap at `docs/plans/2026-11-24-robustness-roadmap.md:166-176`.

The task for this work also settles one open question, which the owner
agreed on 2026-12-28 to add here: what a hand edit after the last review
does to a finding that the ledger lists as "answered, reviewed". Today
`close --finished` accepts a tree that logged changes reached from the
reviewed tree (`src/features/accepted-set.ts:28`). Such an edit can
therefore undo the fix, and the session can still close with the finding
listed that way. T101, under Someday, asks for a review after such an edit.
Answer the two together.

The owner moved two more questions here on 2026-12-29:

- From Q17: tarlatan shows a finding as "answered, reviewed" even when the
  tree changed during the review that followed the correction. It shows a
  finding as "settled" only if the tree at the end of that review is the
  tree the review was given.
- From the interviews: the gate review, which reads the whole tree, can come
  after the last correction is used. In each of Cringle's two sessions, a
  gate review after the last correction raised a major finding
  (`my6vegw2-hp9nbp`, `my7g1kte-2z9sb8`). Cringle's coordinator asked for a
  gate review while a correction remains, or for a correction kept in
  reserve.

On 2026-12-30 the owner added a recheck of [the accepted-set
dossier](plans/2026-12-11-accepted-set-dossier.md) to this item, because
`close --finished` depends on the accepted set. Skills v8.0.0 changed what
each label of a claim requires. Give every claim its label under the new
rules. Start with A7 and A8, which are unresolved: that tarlatan refuses
exactly the trees outside the set, and that it counts the right changes
since the reviewed point. If tarlatan relies on a claim without the proof
that the new rules require, the owner must accept that claim by name.

### Q3. Assisted-mode admission

Remove the quota hold and the `--waive` step from launches the owner
supervises. `tl check waive` is a separate command and stays. Delete the
TODOs at `src/domain/window.ts:7` and `src/domain/policy.ts:96`. This
ships in 0.4.0 (owner decision D4-B, 2026-12-25).

Until this item ships, every `implement`, `review`, and `correct` launch
still takes `--waive`, on either client. Nothing supplies the monotonic clock
(`src/program/production-capabilities.ts:104`), so pacing always answers
Unknown, and the default policy lists no windows for Codex
(`src/domain/policy.ts:96-101`). The launch commands declare the
`--waive` flag in `src/facade/cli-launch-arguments.ts:29` and `:45`.

### Q4. Release 0.4.0

Bundle Q1 to Q3 in one release, so that the log format changes once.

On 2026-12-25 the owner accepted the decisions note's recommendations,
which include one release with both 41a and 41b
(`docs/plans/2026-12-25-dogfood-41-decisions.md:82`).

From the landing of Q1's event slice until 0.4.0, the coordinator runs
tarlatan's own sessions from the newest release worktree, so that a new
event cannot raise the live log to format 6. The decisions note (lines
38-44) named v0.3.16, the newest release when the note was written.

### Q5. A gate test for this file

Dogfood-57 did this work, and the row stays until train 3 closes. Q17 has
one finding about it.

Add `test/docs/backlog.test.ts`. It parses this file and fails on a Queue
over the cap, a row without an expiry, or a row whose expiry is on or
before the day the last train closed. It reads that day from the
preamble, never the clock, and accepts "spine" as an expiry.

The same test reads `CHANGELOG.md`. From train 2 on, it fails when a
train's closing list has no line that starts with "Decision docket:".
The coordinator closed train 2 without presenting the docket, and
no check caught it.

The pattern to follow is `test/docs/check-workflow.test.ts`, which parses
its file, decodes it with Schema, and names its counterexamples (lines
1-11).

### Q6. A test that the two check workflows agree

Require `.github/workflows/check.yml` and
`.github/workflows/check-parallel.yml` to run the same commands, with
every shard from 1 to n exactly once and no `if` or `continue-on-error`.

The roadmap's entry of 2026-12-25 asks for it
(`docs/plans/2026-11-24-robustness-roadmap.md:178-184`). The parallel
workflow repeats the commands by hand, in five test shards
(`.github/workflows/check-parallel.yml:24-31`).

Since dogfood-57, `test/docs/check-parallel-workflow.test.ts` requires the
five shards, once each, and forbids an `if` or a `continue-on-error` in that
job and in the step that runs each command. No test compares the other
commands of the two workflows yet.

The comparison with the `hosted-ci` skill (Skills v6.1.0) on 2026-12-27
found three gaps to settle in the same task:

- A push to a `ci/` branch starts `check.yml` too, so seven jobs can run
  at once until `ci-check.sh` cancels it. The skill's cap is six for each
  push. Excluding `ci/**` from `check.yml` would fix it, but
  `ci-check.sh` falls back to `check.yml` for a tree that lacks the
  parallel workflow, and that fallback would have to go.
- No job proves that the five test parts together ran every test file.
  `ci-check.sh` does require every part to succeed.
- GitHub sets `CI=true`, and the hosted suite never runs with `CI` unset.
  Only a run on the Mac covers that.

### Q7. Split five modules near the line limit

Decompose five modules that are at or near the limit of 250 lines a
module (`AGENTS.md`, "Lint"). Each has had 14 to 19 commits since
2026-12-01 (`git log --oneline --since=2026-12-01`). Line counts are from
`wc -l` on 2026-12-25:

- `src/program/attempt.ts`, 249 lines;
- `src/program/correct.ts`, 232 lines;
- `src/format/brief.ts`, 246 lines;
- `src/facade/cli-arguments.ts`, 229 lines;
- `src/facade/cli-commands.ts`, 250 lines.

### Q9. `tl check` on GitHub runners

Let `tl check` run its commands on GitHub's runners itself, so that the
log records a check where today it records a waiver.

Today the coordinator does this by hand with
[`ci-check.sh`](../tools/coordinator/ci-check.sh). The roadmap's
candidate of 2026-12-25
(`docs/plans/2026-11-24-robustness-roadmap.md:158-164`) describes that
script as it was before this repository versioned it. CI runs only Linux,
and the open question for this item's task is whether CI adds a macOS
job.

In the interviews, the coordinators of Heald, Hodos, and Waxwing put one
request first: `tl check` should accept a GitHub run on the exact tree.
Hodos's log says "waived" for trees that passed eight jobs. Pinnule's
coordinator asked for a way to record evidence about a named tree, apart
from the rulings, and to show it in briefs. Whoever drafts the task
proposes to the owner whether one event can record both the GitHub run and
that evidence.

Until this ships, the coordinator records each GitHub check for tarlatan's
sessions with [`evidence.py`](../tools/coordinator/README.md#evidencepy),
from dogfood-58 (Q19).

### Q10. Deny agents reads of the owner's credential files

Docket N1, from its table's T9. Neither client's agents are denied
reads of the owner's credential files; `src/` has no `denyRead`. The
gap was raised three times (2026-11-24, 12-07, 12-11). The command-set
design around it was killed (docket decision 2); this item ships
`denyRead` alone, one small slice, and a probe already passed six of
the paths.

### Q11. Record the holder's exit; check the Node version

Docket N2, from its table's T100. Record the holder's exit or signal,
and check the Node version before `tl check` starts. Three holder
deaths under Node 26 disabled a gate without a reason (GitHub #5). The
holder-death diagnosis itself stays dormant (docket decision 6). The
new log field ships in 0.4.0, so that logs change format once.

### Q12. Refuse a launch under a replaced Codex profile

Docket N3, from its table's T95. Refuse a Codex launch whose permission
profile or approval policy the machine's managed requirements replace.
An editor once ran under an unverified profile and `Success` was
recorded (GitHub #2, 2026-12-08; again 12-14).

### Q13. Correct the misleading brief and notice wording

Docket N4, from its decision 1 and its table's T117. Reword the
held-change remarks in `src/format/brief-changes-words.ts:44-73` as
decision 1 says: the held remark states that the change is on a logged
path to this tree and that the corrector must look at the tree before
keeping or redoing it; the introductions drop "do not undo them"; the
other remarks say "not held" without the claim about chains. No proof,
and no content comparison. Also correct the "no usable review" line
that `session open` prints as if it were a warning, and the untrue
refund sentence `src/format/incomplete-notice.ts:51` prints after a
back-up. One small patch: strings, their tests, and the brief goldens.

### Q14. Ask reviewers to open every changed file

Tell the reviewer, in the review brief, to open every changed file and
to list each one it did not read. The owner decides, when he approves
the task, whether an unread file makes the review incomplete, as a
`Review incomplete:` line does now.

The brief lists the changed paths (`src/format/brief.ts:167`) and says
"Review the changes against the task"
(`src/format/brief-instructions.ts:143`). It never asks the reviewer to
open each file. The Hodos project's coordinator planted 12 defects in a
change of 118 files and ran one Claude review of it. The reviewer found
5 of them. The other 7 were in files it had not opened, and its reply
did not say so.

### Q15. Report the changed files a reviewer never read

Work out from a review's raw log which changed files the reviewer never
read, and show them in the handoff, in `tl status`, and before a close.
Q14 depends on the reviewer to report its own gaps.

In review `my6mjs2a-ft5lqp` of dogfood-55, the Claude reviewer saw about
8 percent of the new lines of
`test/features/overrule-elsewhere-checks.ts` and did not say so.
Tarlatan's coordinator found that by comparing the raw log with the
diff. The coordinator has tried this on Claude's logs only. Whoever
drafts the task must first check what Codex's log records, since Codex
runs the gate review by default.

### Q16. Let a Claude task reviewer read `--include` files

Allow a Claude task reviewer to read the copies that
`tl task review --include` makes, and no other file outside the
worktree.

`tl` puts the copies in the state directory, and the brief lists their
paths. Claude's review settings allow the Read tool in the worktree only
(`src/format/claude-review-settings.ts:73`), so each read is denied. In
the Hodos task review `my6ju5w5-4h7xe0` the reviewer quoted the denial
and stopped. Until this ships, commit the files, move the worktree to
that commit, and leave `--include` out. Nobody has checked whether a
Codex task reviewer can read the copies.

Snoot had the same problem on 2026-12-29, on 0.3.18, in review
`my9hls1v-87lw36`. Claude's permissions did not allow it to read the
included instructions, and it judged the document without them. `tl` still
exited 0. The report's suggestions are:

- put the contents of the included files in the brief, with a limit on their
  size, or let the reviewer read only the copies made for its own review;
- report the review as incomplete when an included file cannot be read.

Until this ships, you can also put the instructions in the task file, name
the document in the worktree that the reviewer must read, and leave
`--include` out. That worked in review `my9hr74o-gvlk67`.

### Q17. Open findings from dogfood-57 and dogfood-58

On 2027-01-01 the owner agreed to do Q17 in two sessions. Dogfood-59 has the
repairs ([its task](plans/2027-01-01-dogfood-59-task.md)). The session after it
writes the two scripts that are described last in this item: one lists the
sentences that changed since a comparison, and the other calculates the cost of
a review.

Q17 used to list other work, which dogfood-57 finished: the four findings of
dogfood-56's last gate review, and the reason that `next`, `status`, and `tl
account` give when a review did not count for a settlement. When train 3
closes, the coordinator lists that work as shipped.

Before anything else in this item, list every operation of `evidence.py` on
its boundaries: each file it opens, each process it starts, and each text it
parses. Try odd inputs on each operation. All three gate reviews of dogfood-58
found a major fault there, and nobody has made that list yet. Before the first
gate review, the coordinator records in a ruling which faults to plant in the
code to test the tests. Also add a command to `evidence.py` that checks the
evidence without recording it and without starting a review or a close.

The last gate review of dogfood-57 (`my9ny3cd-xbcu6y`) raised four findings,
one major and three minor. None is a fault in how `tl` behaves. The
coordinator overruled them under the stopping rule that the owner had agreed
to, and left them to a later session:

- F1 (major): the test of this file accepts a cell of the Queue that has no
  space on either side, such as `|spine|`. The strict form requires one
  space on each side. The test still reads the right value from such a cell.
  In `test/docs/backlog-rules.ts`, check the spaces before decoding, and add
  a counterexample in which a cell has neither space.
- F2: `README.md` says that tarlatan can omit the reason why a review did
  not count for a settlement, and refers to `docs/coordinating.md` for the
  cases in which tarlatan omits the reason. State these three cases in the
  README: no usable review on the current line ran after the change, the log
  does not have the tree that the review was given, or none of the four
  reasons listed in `docs/coordinating.md` is true.
- F3: `CHANGELOG.md` says that `status`, `next`, and `tl account` each print
  `notCounted` in two places of their JSON. `next --json` prints it only in
  the finding ledger. `status` also prints it in the session's settlement
  states, and `tl account` in the finding's justification.
- F4: no test of `runner.py` has the word `AssertionError` inside a longer
  message. Add one that expects `KILLED`, since the runner must keep
  counting such a message as a failed assertion.

The second reader of the landing found one more task on 2026-12-31. The
coordinator reworded the documents of dogfood-57 after an agent had compared
them with the code, and nobody repeated the comparison. In dogfood-57's
landed text, compare the sentences that the change `my9m4nr8-690qd2` and
the later steps reworded with the code and with the session's rulings.

In dogfood-58 the coordinator found a fault in `ci_mutants.py`. The script
copies every text that starts with `MUTANT ` from the run's log, also from the
middle of a line. In run 53072850638 it copied a part of a failing test's
message. `evidence.py` compares whole lines, so the fault did not change that
session's result. Make the script copy only the lines that `runner.py` prints,
and add a test in which a failing test's message has the word `MUTANT`.

The last gate review of dogfood-58 (`mycgpz70-o42s16`) raised three findings,
one major and two minor. The coordinator overruled them with the owner's OK:

- F1 (major): `evidence.py --tl tl` starts the wrapper named `tl` that it
  finds on `PATH`, even when the current folder has another wrapper of that
  name. Resolve the wrapper's path once, before the first call, and test the
  script with both wrappers present.
- F2: when a saved output is a named pipe that nothing writes to, the script
  waits forever. Refuse every output that is not a regular file.
- F3: one docstring line in `evidence_tl.py` has 82 columns.

The owner agreed on 2026-12-31 to two more checks, which the coordinator
proposed after dogfood-58:

- Add a test that limits the Python files in `tools/` to 250 lines and 80
  columns. Three older files have longer lines: `ci_mutants.py`, `runner.py`,
  and the vendored `tell_lint.py`, which also has 289 lines. Whoever drafts
  the task proposes to the owner what to do about them.
- Write a script that saves the version of the documents that an agent
  compared with the code, and lists every sentence changed since then. The
  coordinator runs the script before each gate review and before it asks to
  close. In dogfood-57 and dogfood-58 it changed sentences after a comparison
  and did not have them compared again.

On 2027-01-01 the owner agreed to one more script, which the coordinator
proposed. The script calculates the cost of a review by agents from the tokens
that earlier reviews used, and the coordinator quotes that figure when it asks
for approval. The coordinator's own quotes have been too low several times. On
2027-01-01 it quoted at most 90,000 tokens for a prose auditor that used
98,743, and at most 150,000 for a comparison that used 178,883.

### Q18. Put the mutant script in the repository

Dogfood-57 did this work, and the row stays until train 3 closes. Q17 has
one finding about it.

`ci_mutants.py` plants faults in a tree, one at a time, and runs the named
tests on GitHub. It passes only if the tests pass with no fault and an
assertion fails under every fault. When this item entered, the script and its
two companion files, `runner.py` and `mutants.yml`, had no tests of their own.
The coordinator put the three files in `tools/coordinator` on 2026-12-29.
Describe them in the README there, and add tests for a fault that survives, a
test file that does not load, and a fault that does not apply. The coordinator
tried the first two cases once by hand on 2026-12-29, and the script failed
the run for both, as it should (run 52593860498).

### Q19. Upgrade Effect; use TypeScript 7; refuse old evidence

This work was done in dogfood-58 (`docs/plans/2026-12-31-dogfood-58-task.md`),
and the row stays until train 3 closes.

In Effect 4.2.1 a concurrent `Effect.forEach` can run one item twice when its
concurrency limit is lower than the number of items. The durable-effect
project reported the fault on 2026-12-29, and tarlatan's coordinator
reproduced it on 4.2.1, and not on 4.2.2 or 4.2.3. No code in `src/` sets such
a limit. Tarlatan now pins 4.2.3; [the dependency
intake](dependency-intake.md) has the review of the upgrade.

The owner added the second part on 2026-12-29: run `tsc` from TypeScript 7
in `bun run check`, and keep TypeScript 6 installed for the tools that load
the compiler as a library. The coordinator tried this in a scratch copy that
day, with 7.1.2 installed as `@typescript/native` beside 6.0.3 and with
typescript-eslint 8.79.0. The type check, ESLint on two folders, TypeDoc,
and two test files that load the compiler all passed. With both installed,
`node_modules/.bin/tsc` was version 7. The type check took about 1 second
with version 7 and 9 seconds with version 6, in one run each.

ESLint and TypeDoc crash at once when TypeScript 7 replaces version 6. For a
move to 7 alone, wait for typescript-eslint ([issue
13496](https://github.com/typescript-eslint/typescript-eslint/issues/13496)),
TypeDoc ([issue 3098](https://github.com/TypeStrong/typedoc/issues/3098)),
and the lint rules that tarlatan copies from the Skills repository.

Snoot already has TypeScript 7.1.2 as `typescript`, and installs ESLint in
`tools/lint`, which has a separate `package.json`. That arrangement does not
fit tarlatan, because seven test files, TypeDoc, and the vendored lint rules
import `typescript` from the root (ruling 3 of the task).

The owner added the third part on 2026-12-31: write a script,
`tools/coordinator/evidence.py`, that records a GitHub check, and that
refuses to start a gate review that is owed, or a close, when the evidence is
not about the session's current tree. In dogfood-57 the coordinator recorded a
failed check as passed, and closed the session on mutant runs from before the
last correction.

### Q20. Stop losing work to "Work incomplete"

When an implementer or corrector writes `Work incomplete: <reason>`,
tarlatan records the attempt as `Unclassified` and refuses `review` and
`correct`. Coordinators of five projects reported this in the interviews.
The item has two parts, which may be two sessions:

- Warn before the launch when the task or a ruling tells the agent to run a
  command that it cannot run, or to read a path that it cannot read. In
  de-21, a session of durable-effect, the coordinator's ruling was to read
  `~/.claude/skills`; the implementer could not, and stopped at once. The
  session then needed a back-up and a second launch. In `my1ugsdi-yr71dd`, a
  launch of Skills, the implementer could not run a command from the task,
  because the configuration does not allow it. The configuration also
  blocked durable-effect's launch `my9igvia-s7wa4o` on 2026-12-29: the task
  told the implementer to run an existing script with arguments and a new
  check script, and the configuration allowed neither command. To decide
  whether to warn, tarlatan must compare a command's arguments with the
  configuration too. Two Codex task reviews had not mentioned the problem.
  When the implementer has to create the script that a command runs, a note
  is enough. The "Paths to check" of the task-review brief (0.3.15) may
  already warn about some of these cases. Whoever drafts the task must first
  find out which cases that section covers.
- Let the coordinator accept the tree of such an attempt and go on to a
  review or a correction. Pinnule's correction `my9ckoyn-1e6dzm` left a
  tree that later passed every test. To keep it, the coordinator had to back
  up, restore the tree with git, log it with `tl change`, and grant a round.

### Q21. Set up a new project with one command

The owner asked for this on 2026-12-29, while the coordinator set up Snoot
by hand: tarlatan should prepare a repository for its first session,
without a login. One command writes the configuration, creates the state
directory and the worktree, and creates the three directories of the Codex
home, each mode 0700. It then prints the Codex login command and lists
what is still missing, such as the checks. It refuses to overwrite
anything.

Today the coordinator writes the configuration and a wrapper by hand, then
runs `worktree create`. The README says that a first Codex launch makes
the Codex home. `task review` does not: on 0.3.18 it refuses with
`CodexLoginMissing` and leaves no directory, while `status` refuses the
home because it is missing. The coordinator made the three directories by
hand, and `status` then accepted them.

The owner dropped `tl init` on 2026-12-25 (T37 in the docket's table),
because new projects were rare. Cringle and Snoot have joined since.

## Someday

These entries are not commitments. Each entry says what the capability
was, why it is parked, and what would revive it.

### Pacing and unattended operation

What it was: admission that reads usage against the subscription windows,
and the unattended loop. In the implementation plan these are parts B12
to B18 (`docs/plans/2026-11-15-implementation-plan.md:1770-1869`) and
live test L4 (line 2033).

Why parked: the owner parked it on 2026-12-25 (decision D4-B). Six weeks
of practice showed supervision to be interactive: the owner was present
for every tranche, and each `implement`, `review`, and `correct` launch
needed `--waive` because admission does not read usage. The owner also
decided to remove the launches' `--waive` flag; until Q3 ships, those
launches still take it. The capability waits here.

What would revive it: the owner deciding he wants overnight or unattended
tranches.

Where to start reading:

- the approved design,
  `docs/plans/2026-11-14-agent-supervisor-design.md`, "Pacing" (line 444)
  and "Admission rule" (line 965);
- the owner's ruling on what admission may claim,
  `docs/plans/2026-11-15-admission-contract.md`;
- the live readings of both clients' windows,
  `research/live/results-2026-11-16.md`. An idle Codex window's reset
  time appears to roll forward, and the owner has not decided how to
  treat that (lines 116-124);
- the TODOs at `src/domain/window.ts:7` and `src/domain/policy.ts:96`,
  until Q3 deletes them; after that, git history has them.

### Parallel tranches on one target

What it was: several open sessions on one target, each in its own
worktree with a declared file scope
(`docs/plans/2026-11-24-robustness-roadmap.md:1931-1947`, 2026-12-14).

Why parked: the owner parked it with the reform of 2026-12-25. Sessions
wait on his rulings, so several sessions at once would not finish the
work sooner: the first docket
([2026-12-25](plans/2026-12-25-triage-docket.md)) lists decisions that
had waited two weeks and more.

What would revive it: the Queue is empty for two trains in a row while
the owner still has work he wants done.

### Smaller items from the first docket

The owner moved 27 items to Someday on 2026-12-26, when he adopted
[the triage docket](plans/2026-12-25-triage-docket.md). T4, T5, T14 and
T16 belong to "Pacing and unattended operation" above, and T150 to
"Parallel tranches on one target". The other 22 are below. T is the row
in the docket's table, which cites the roadmap for each item. Where the
docket gave no condition for bringing an item back, the last column says
so, and the owner decides.

| T | Item | Why parked | What would revive it |
|---|---|---|---|
| T35 | Claude editors can delete files in the worktree | the owner ruled on 2026-12-03 that agents do not delete; `tl change` covers it | none given |
| T40 | Approve a loop once, with the acting party logged | standing authorizations work | unattended runs, where it matters most |
| T43 | Findings record their scope and proof, and how urgent they are | postponed by decision B5 of 2026-12-25 | its own slice, once modeled (B5) |
| T60 | Choose a model for each role, smaller ones included | waited for the study's report | the report exists since 2026-12-26 and does not favor either client; the owner decides |
| T63 | Agent launches on Linux with tests in a sandbox | no target needs it | a target that needs it |
| T64 | Typed tools for coordinators (MCP) and a plugin | no coordinator has asked for it | a coordinator who asks |
| T66 | Network access for agent-run tests | the sandbox cannot shut off the keychain | a sandbox that can |
| T68 | Eleven architecture drift checks and their moves | the owner placed it after 1.0 | 1.0, with Q7 and the `account/` subdirectory done |
| T73 | Reports on cost and rounds by model over time | waited for the study's report | the report exists since 2026-12-26; the owner decides |
| T76 | `next` suggests when to start a fresh coordinator | only a convenience | none given |
| T87 | Lint against conditionals that build Effect types | 246 sites to change, and no defect behind it | none given |
| T89 | A re-gate scoped to the changes since the gate | Q2's budget is to be measured first | results from Q2 |
| T90 | Severity exit and round budget for task review | depends on Q2 | Q2's rules working for sessions |
| T93 | One phase order for `next` and the commands | Q1 and Q2 change the same rules (docket decision 3) | a target reports a wrong answer from `next`; start with the parity test |
| T99 | Find the cause of the `tl check` holder deaths | dormant (docket decision 6); Q11 records the next death | data from a new death |
| T101 | Review again after an owner's change to a passing tree | one report, and close lists such changes | none given |
| T106 | `tl codex probe` | never started; accepted pins work | none given |
| T112 | `next` before a session: no open line, wrong client | goes with T93 | T93, or a second report |
| T114 | Ship `tl watch` | `--follow` covers most of it | none given |
| T125 | `WrongState` names what blocks, briefly | `next` already names it; one report | none given |
| T158 | Try the next task's first step before opening | found four defects, once | a second case |
| T159 | The coordinator enters its own findings | after a clean review, tarlatan refuses `correct`; Fourth Out needed a back-up, and Pinnule another review | the owner decides; he kept it here on 2026-12-29 |

### An `account/` subdirectory

Move the 40 flat `account-*.ts` modules into an `account/` subdirectory
of each layer: 5 in `src/domain`, 19 in `src/features`, 9 in
`src/format`, and 7 in `src/program`.

One of them is listed by path in `canonicalModules`
(`eslint.rules.vocabularies.js:134`,
`src/domain/account-vocabularies.ts`). Check that the vocabulary rule
still covers it after the move.

This was Q8. The owner moved it here on 2026-12-29 to make room for Q21,
and gave no condition for bringing it back.

### A review mode for design documents

`tl task review` tells the reviewer to judge a task for an implementer. When
Snoot had a design document reviewed on 2026-12-29, some findings were about
the assignment and not the design. Until this ships, write the questions for
the reviewer in the task file and name the document there. The Snoot
project's coordinator asked for four things:

- a brief that lists the claims to attack and asks for a counterexample with
  each finding;
- two more outcomes for a finding: the owner must decide, or an experiment
  must settle it;
- a rule for when to stop: no blocking finding is open, and every open
  question has an owner or an experiment;
- a way to pass the settled decisions to the first implementation task,
  since a task ruling belongs to one file.

The owner put this here on 2026-12-29 and gave no condition for bringing it
back.

### A command that moves the worktree

Before a session, one command would move tarlatan's worktree to a named
commit and refresh the dependencies installed there. The command would
refuse if anything would be lost. The coordinators of Cringle, Hodos, and
durable-effect move the worktree by hand or with a script. The
owner put it here on 2026-12-29 and gave no condition for bringing it
back.

### A command that summarizes a session

A read-only command would print a session's launches, reviews, checks
and costs. The Skills project's coordinator asked for it, then wrote a
script of its own and is not waiting. The owner put it here on
2026-12-28. A second coordinator who asks would revive it.

### A clearer name for the `assisted` branch

The branch is named after the assisted cycle, the first version of
tarlatan it was made to build
(`docs/plans/2026-11-19-assisted-cycle-plan.md`). It is now the branch
where finished work is checked before it lands on `main`, and its name
does not say so. A rename changes `.github/workflows/land.yml`, a comment
in `check-parallel.yml`, `test/docs/check-workflow.test.ts`, and
`docs/releasing.md`. GitHub runs `land.yml` from `main`, so the change
to it must land under the old name first.

Why parked: the name bothers the owner, who gave it a low priority on
2026-12-27.

What would revive it: a slice that already changes `land.yml`, or the
owner's word.
