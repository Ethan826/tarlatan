# Final report: Claude Code and Codex CLI by role

Draft of 2026-12-26, written by Claude. Codex checked it against the
evidence four times, and Claude revised it after each check. Codex has
not signed it. In the fourth check Codex's main objections were that the
report claimed too much from the ten flagged briefs of deviation 5 and
from the reviews of a client's own corrections. Claude then changed both
passages, and Codex has not read those changes. Claude did not adopt two
smaller corrections, which would have called the check of the script
hashes and the absence of fallbacks unverified, because the coordinator
had checked both. The owner has not yet said that he accepts the report.

The protocol, its amendment, and the other procedure files are in
`2026-12-14-measurement/`.

## What the study found

The study did not establish a difference between the two clients in any
role.

- As reviewers of 19 frozen trees with one planted bug each, Codex found
  the bug in 16 and Claude in 11. The 95% interval for the difference
  runs from 23 points in Claude's favor to 67 in Codex's. At least one
  client found the bug in 17 trees, and in 7 of those only one did.
- When Codex implemented and Claude reviewed, the first attempt
  succeeded in 10 of 15 draws. With the roles reversed it succeeded in 6
  of 9. Both are two thirds.
- As correctors, Codex succeeded at the first attempt in 10 of 13 draws
  and Claude in 7 of 10. Codex did better in the first wave and Claude
  in the second.

The live samples are small, and the owner paused the draws once, which
can bias the averages. A real difference in either direction remains
possible.

This report does not recommend a client for production work. Under the
protocol, only paired reviews of ordinary work could support a
recommendation (Round 2, resolution A), and the owner decided on
2026-12-23 not to run them.

## What was planned and what ran

| Part | Planned | Ran |
|---|---|---|
| Historical cohort | every session that can be reconstructed | 125 sessions, 7 targets |
| Seeded panel, the primary benchmark | 20 trees, 40 reviews | 40 reviews; 19 pairs scored |
| Live draws | up to 12 for each role in each wave | two waves: 24 implementer draws, 23 corrector draws |
| Paired reviews of ordinary work | up to 32 launches | none |

The owner dropped the paired reviews because a result from 12 pairs
could hardly satisfy the decision rule. Suppose that on ordinary work,
as on the panel, only Codex found the defect in 6 of every 19 pairs and
only Claude in 1 of 19. The chance of passing the rule's interval test
alone would then be about 4%
(`2026-12-14-measurement/paired-reviews-plan.md`). Without those
launches there was also no data for the planned comparison of whole-tree
and since-last reviews.

On 2026-12-23 the owner decided to end the live draws with the second
wave, which stopped one corrector draw short of its cap. The records
give no reason for the unused draw.

Under the frozen settings for the panel reviews and the live draws,
Claude Code ran `claude-opus-5-5` at its default effort and Codex ran
`gpt-6.2-sol` at medium effort. The settings of individual launches were
not checked for this report. The cohort covers whatever model each
session ran.

## The seeded panel

Each tree had one mutant, a single changed token. A test failed on the
mutant and passed on the original, and the coordinator read every such
test before the freeze. Both clients reviewed each tree once, in a fresh
process. Two scripted judges, one per client, matched the reports to the
mutants.

| Result | Trees |
|---|---:|
| Both found it | 10 |
| Only Codex found it | 6 |
| Only Claude found it | 1 |
| Neither found it | 2 |
| Total | 19 |

| Client | Found | Share | 95% interval |
|---|---:|---:|---|
| Codex | 16 of 19 | 84% | 60% to 97% |
| Claude | 11 of 19 | 58% | 34% to 80% |

The difference is 26 points, and the exact McNemar test gives p = 0.125.
All 40 reviews were usable, and no match among the 19 pairs was
ambiguous. The bounds for ambiguous matches and the analysis of complete
pairs therefore give the same 26 points.

The analysis script dropped one pair, T14, under a rule frozen before
the launches. According to the script's audit list, Codex's transcript
for that tree named the `node_modules` folder of the target's own
repository, where a reviewer could have seen files outside the frozen
tree. That list, with every other outside path, is in the panel's output
on the owner's machine.

### By target

| Target | Trees | Codex found | Claude found |
|---|---:|---:|---:|
| Pinnule | 7 | 5 | 3 |
| tarlatan | 6 | 6 | 4 |
| durable-effect | 6 | 5 | 4 |

| Left out | Trees | Difference | 95% interval |
|---|---:|---:|---|
| Pinnule | 12 | +25 points | -32 to 71 |
| tarlatan | 13 | +23 points | -37 to 72 |
| durable-effect | 13 | +31 points | -25 to 74 |
| T03 or T11 | 18 | +28 points | -19 to 67 |

A plus sign favors Codex. The bugs in T03 and T11 are the same flag
changed in the same function, in trees from two sessions. Both clients
found both bugs, so leaving out T03 gives the same result as leaving out
T11.

### Limits

- The panel measures planted one-token bugs. Real defects are often
  omissions or wrong designs, and the panel has none of those.
- All six durable-effect trees come from one directory
  (`verification/rev6-check`).
- T12 and T20 share a file and a kind of flag.

## The live draws

From 2026-12-16 a sealed random draw decided which client implemented an
enrolled task, and the other client did all of the task's reviews. A
second draw decided which client made the first correction. An
implementation succeeded if tl kept the attempt's tree, recorded the
attempt as usable, and every acceptance and regression check passed. A
correction had to meet the same conditions, except that its acceptance
checks were tests called witnesses, fixed in advance, that had failed on
the tree before the correction.

| Role and wave | Codex | Claude | Frozen estimate |
|---|---:|---:|---:|
| Implementer, first wave | 6 of 9 | 2 of 3 | +67 points |
| Implementer, second wave | 4 of 6 | 4 of 6 | 0 |
| Corrector, first wave | 5 of 5 | 4 of 7 | +17 points |
| Corrector, second wave | 5 of 8 | 3 of 3 | +36 points |

Every draw has a settled outcome, so the worst-case bounds required by
amendment 1 are equal to the estimates.

### Reading the frozen estimate

Claude and Codex agreed on the formula in amendment 1, before the draws.
At even odds, each Codex success adds 2, each Claude success subtracts
2, each failure adds nothing, and the sum is divided by the number of
draws. The factor of 2 corrects for the odds of the draw, so if the
number of draws had been fixed in advance, the estimate would be right
on average. In any one sample, the estimate moves with the number of
times each client was drawn as well as with the results. In the first
row both clients succeeded two thirds of the time, but Codex was drawn
nine times and Claude three, so the estimate is 2 × (6 - 2) / 12, or +67
points. In the last row the estimate favors Codex even though Claude
succeeded every time and Codex did not.

The totals across waves in "What the study found" are this report's
addition to the frozen analysis.

### Draws by period

The owner paused the draws once. Every draw was at even odds.

| Role and wave | Before the pause, Codex / Claude | After it, Codex / Claude |
|---|---:|---:|
| Implementer, first wave | 1 / 0 | 8 / 3 |
| Implementer, second wave | none | 6 / 6 |
| Corrector, first wave | 0 / 1 | 5 / 6 |
| Corrector, second wave | none | 8 / 3 |

The coordinators recorded 51 screens, one for each role in a task, and
found all of them eligible: 28 for implementers, 14 in each wave, and 23
for correctors, 12 and 11. The owner took four implementer tasks out
before their draws, two in each wave, all software and tooling. The
other 47 were drawn: tarlatan 19, Fourth Out 14, Heald 8, and
durable-effect 6. The log has no entry for a wait, a cancellation, a
replacement, or a fallback.

### Results without the affected attempts

Deviations 7 and 8, described below, each affected one attempt. For
deviation 5, the tables leave out the ten attempts whose briefs were
flagged by a check of the text, also described below. Two other
attempts, Claude's corrections of Fourth Out's tasks V01 and T09f, count
as failures because of a witness. The coordinator later wrote that each
of the two witnesses was narrower than the finding it tested.

| Left out | Codex implements | Claude implements | Codex corrects | Claude corrects |
|---|---:|---:|---:|---:|
| Nothing | 10 of 15 | 6 of 9 | 10 of 13 | 7 of 10 |
| Deviation 5, ten flagged attempts | 5 of 8 | 6 of 9 | 7 of 10 | 7 of 10 |
| Deviation 7 | 10 of 15 | 6 of 8 | 10 of 13 | 7 of 10 |
| Deviation 8 | 10 of 15 | 6 of 9 | 10 of 12 | 7 of 10 |
| The two narrow witnesses | 10 of 15 | 6 of 9 | 10 of 13 | 7 of 8 |
| All of them | 5 of 8 | 6 of 8 | 7 of 9 | 7 of 8 |

| Left out | Row that changes | Frozen estimate, before and after |
|---|---|---|
| Deviation 5, ten flagged attempts | Implementer, first wave | +67 to -40 |
| Deviation 5, ten flagged attempts | Corrector, first wave | +17 to -44 |
| Deviation 5, only the two in `DEVIATIONS.md` | Implementer, first wave | +67 to +80 |
| Deviation 7 | Implementer, second wave | 0 to 0 |
| Deviation 8 | Corrector, second wave | +36 to +40 |
| The two narrow witnesses | Corrector, first wave | +17 to +20 |
| All of them | Implementer, first wave | +67 to -40 |
| All of them | Implementer, second wave | 0 to 0 |
| All of them | Corrector, first wave | +17 to -57 |
| All of them | Corrector, second wave | +36 to +40 |

Leaving out the ten flagged attempts removes only Codex draws, so it
also changes the balance between the clients. The change of sign
therefore does not show the effect of the brief, and the result depends
heavily on which attempts are left out.

### Limits

The owner's pause can bias the averages, so p-values are ruled out under
amendment 1 and the live results only describe what happened. Each
implementer result also depends on both clients, because the client that
did not implement did the reviews.

In 12 of the 23 corrections, the drawn corrector was also the session's
reviewer: Claude in 7, Codex in 5. Under the amendment, the coordinators
had to report every review in which a client judged its own correction.
They logged none. The session logs show 22 reviews by the drawn
corrector after its first correction, 11 by each client, all launched
and finished. For 20 of them, the logs show that the reviewed tree was
the one the client's own correction had produced. The other two have no
record of the reviewed tree. By scope, 20 covered the whole tree and 2
covered only the changes since the last review. The coordinator did not
work out which served as gates.

## The historical cohort

The cohort covers 125 sessions. Their 1,118 launches started between
2026-11-24 and 2026-12-15. The two clients did different work, so they
cannot be compared from these sessions:

| Job | Claude | Codex |
|---|---:|---:|
| Implement | 127 | 1 |
| Correct | 370 | 2 |
| Review the whole tree | 17 | 425 |
| Review changes since the last review | 176 | 0 |

Codex also ran 70 reviews of task files, two of which stopped at a usage
limit. `2026-12-26-measurement-report-cohort.md` has the full counts, by
position in the session, family of task, and client version, and a list
of the missing records.

| Launch | Launches with a time | Median minutes | Median cost |
|---|---:|---:|---:|
| Claude implements | 125 of 127 | 22.3 | $7.80 |
| Claude corrects | 369 of 370 | 6.5 | $1.66 |
| Claude reviews the whole tree | 17 of 17 | 1.4 | $0.75 |
| Claude reviews changes since the last review | 176 of 176 | 0.5 | $0.38 |
| Codex reviews the whole tree | 424 of 425 | 2.6 | not reported |

Claude Code reported a cost for 687 of its 690 launches, $2,908.94 in
all. Codex reported tokens for 423 of its 428, and no price. The two
whole-tree rows are not a fair comparison, because 309 of Codex's 425
were gate reviews, which a session normally needs before it can close as
finished, and only 3 of Claude's 17 were.

Of the 125 sessions, 96 closed as finished, 24 closed as abandoned, 2
closed as unconverged, 1 was interrupted, and 2 were still open when the
logs were read.

Two labelers, one Claude and one Codex, worked from task texts with the
client names removed. Claude read only parts of each text. They agreed
on the family of 121 of the 125 tasks, and 116 of those were software
and tooling. The families are too lopsided to compare. The labelers also
tagged each task by the kind of work, such as parsing or process
handling. They agreed on every tag for only 4 of the 125 tasks, so the
tags are not compared here.

## Deviations from the frozen plan

The full text of each deviation is in `DEVIATIONS.md` in the measurement
repository, which exists only on the owner's machine.

1. The scoring script read the wrong directory and found no reviews. The
   owner approved a wrapper, then a fix. Both gave identical scores.
2. The owner unmasked the panel early, before the coordinator had locked
   the evidence ledger. Knowing which client had done better on the
   panel could have influenced a coordinator who wrote later witnesses.
3. The coordinator changed the shared Bun runtime while durable-effect's
   de-21 session was running. That project's coordinator saw no effect.
4. The coordinators of two targets computed one frozen digest in
   different ways. Both forms identify the tree.
5. Tarlatan 0.3.13 told Codex editors to run tests only through
   `tl-test`, even in projects that had not set it up. `DEVIATIONS.md`
   lists two drawn implementations as affected. For this report, the
   coordinator read the logged brief of each drawn Codex attempt.
   Tarlatan describes `tl-test` in a brief only when the project has set
   it up, so the coordinator flagged each brief that required `tl-test`
   without describing it. The projects' settings at the time of each
   launch were not checked, so a flag is not proof of the fault. Ten
   briefs were flagged: seven of Codex's 15 implementations and three of
   Codex's 13 corrections, all in the first wave. All ten were launched,
   and the session logs record all ten as usable. Eight succeeded under
   the study's scoring, which also required the checks to pass. Whether
   the brief caused the two failures was not established.
6. The coordinator listed the sealed directory and printed three rows of
   settings from the live log, but no draws or outcomes.
7. Claude Code left a scratch directory that failed a check, so one of
   Claude's drawn implementations counts as a failure even though
   Claude's code was not the cause.
8. One of Codex's drawn corrections in durable-effect stopped without a
   result, for an unknown reason. It counts as a failure. The owner
   approved a retry by the same client. The session log shows that retry
   as a success, but it is not scored, because only first attempts are.

Three more departures are missing from `DEVIATIONS.md`:

- On 2026-12-16 Codex corrected the live scripts after a review by
  Claude. Until then the enrollment script wrote each draw to the local
  log before recording it on GitHub, so someone could have removed a
  draw unseen. The analysis script also read a stored success flag
  instead of working out success from the evidence. One draw and its
  outcome, Fourth Out's V01, came before the fix, and both remain in the
  log. `2026-12-14-measurement/wave-1/frozen-scripts.md` has the
  details. Before computing this report's totals, the coordinator
  confirmed that the two scripts matched the hashes recorded there.
- The coordinators logged none of the reviews in which a client judged
  its own correction.
- Under the protocol, the owner was to spot-check a tenth of the
  verdicts. The coordinator found no record of a spot check of the
  panel's verdicts.

## Who made this report

Claude wrote the report, coordinated the study, and is one of the two
clients compared. Codex, the other client, wrote much of the scoring and
analysis code and checked four drafts. The numbers for the panel and the
live draws come from the study's own scripts, and the breakdowns from
short scripts that call them. The cohort numbers come from
`cohort-labeled.json`.
