# Review convergence in tarlatan's own records, dogfood-23 to -32

Written 2026-12-09 from the project log and the run directories. Every
number here can be regenerated with the three scripts in this directory
(`extract.py`, `classify.py`, `analyze.py`). The cause and churn labels in
`classify.py` are my judgment, one label per finding, and can be edited
and rerun.

## Sources and what is missing

- **Review rounds and findings** come from tarlatan's project log
  (`tarlatan-state/log.sqlite`, read from a copy): `Intended` (role,
  round, client), `ReviewScoped` (whole or since-last), `FindingsRecorded`
  (id, severity, file, summary), `FindingOverruled`, `RoundsGranted`,
  `BackedUp`, `ChangeRecorded`, `StepCostRecorded` and `Finished`. The log
  holds every review the run directories mention, so I used it in place of
  the `review*.out` and `gate*.out` files. The `findings-*.md` files in
  the run directories are what the coordinator sent to the corrector, not
  what the reviewer wrote.
- **What each correction changed** comes from the snapshot trees in the
  log (`SnapshotKept` start trees), diffed with `git -C <repo> diff -U0`
  between consecutive reviewed trees. This is exact and includes the
  coordinator's logged changes. The handoffs were not needed for it.
- **Sessions:** dogfood-23 to -31 are closed `finished`. Dogfood-32 was
  still open when I read the log (review 1, correction 1 and a clean
  Claude review 2), so it contributes round-1 data only.
- **Dogfood-23 predates the review schedule.** All six of its reviews
  were Codex whole-tree reviews, so it has no Claude since-last reviews
  and no gates. I report it but leave it out of the per-gate numbers.
- **Excluded:** two withdrawn reviews (dogfood-23's review stopped by the
  Codex usage limit; dogfood-25's Claude review that stopped on a routing
  denial and recorded an empty block). Task reviews are counted separately
  and not in the churn analysis.
- **Not counted as findings:** the coordinator's own catches (check
  failures, doc sweeps, base and mutation runs, the ruling-11 finding in
  dogfood-31). They show up only where a reviewer restated them (cause
  CARRY).
- **Codex cost** is recorded as tokens, not dollars (the owner's Codex
  plan is a subscription). Claude cost is the API-equivalent dollars from
  `StepCostRecorded`.
- **Durations** are launch to finish as logged (`leaderStartedAt` to
  `endedAt`). The "first green check" times are the mtimes of the
  coordinator's `check*.out` files whose Vitest summary shows no failure.
  Time to close includes the owner's idle time, so I give time to the last
  review instead.

## Definitions

- **Review:** any review step in a session. **Gate:** a Codex whole-tree
  review after the first review (dogfood-24 on). "Gate k" is the k-th
  such review. Between gates the default schedule runs a Claude
  since-last review.
- **Cause classes** (one per finding):
  CARRY restates a known-open item (a failing check, an owed test, a
  ruling the previous step did not meet);
  BUG is wrong behavior in the slice's code, including races and edge
  cases;
  ROBUST covers resource and transport limits (argument size, blocking
  FIFO reads, quadratic work, memory);
  FIXBUG is a defect or a wrong test in code a correction wrote;
  TEST is a test-strength gap (a mutant or regression would pass);
  DOC is stale or inaccurate docs, comments or changelog;
  STYLE is a layering or house-style rule;
  SPEC is a gap in the task or design;
  TASK is a departure from a task requirement that is not about behavior;
  PROC is a process record (handoff inventory, base-run recipe, record
  location).
- **Churn codes** (findings after round 1):
  C means the finding sits in, and was caused by, what the preceding
  correction changed. For a gate, "preceding" covers everything since the
  previous Codex review. For a Claude since-last review it covers the
  correction just before it.
  E means it was caused by an earlier correction in the same session.
  P means it is a sibling of the preceding fix: the same defect in a place
  the correction did not carry the fix to.
  L means it sits in a file the correction changed, but the defect
  predates the correction.
  K means a known-open item that predates the correction.
  N means unrelated to the preceding correction.
  **Fix churn** below means C, E or P. "Located" adds L.

## Per-session tables

Columns: `#` is the review's ordinal in the session; `kind` is review or
gate k; `after` is what followed (owner grant, standing grant, overrule,
close); `churn` is the number of findings coded C/E/P out of the
review's findings. A Claude row with no findings is a pass.

### dogfood-23 (mxc0adk1-twcx0j)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 5 | 5 | 0 | correct | - | CARRY 3, BUG 3, TEST 3, DOC 1 |
| 2 | codex | review | 2 | 4 | 0 | correct | 2/6 | FIXBUG 2, TEST 2, CARRY 1, BUG 1 |
| 3 | codex | review | 1 | 4 | 0 | owner grant; correct | 0/5 | BUG 2, TEST 2, DOC 1 |
| 4 | codex | review | 0 | 5 | 0 | standing grant; correct | 1/5 | TEST 2, FIXBUG 1, TASK 1, DOC 1 |
| 5 | codex | review | 1 | 1 | 1 | owner grant; correct | 2/2 | FIXBUG 1, TEST 1 |
| 6 | codex | review | 1 | 2 | 3 | all overruled; close | 0/3 | DOC 2, BUG 1 |

### dogfood-24 (mxd9ajtq-iwzfao)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 7 | 2 | 0 | correct | - | CARRY 4, BUG 3, TEST 2 |
| 2 | claude | review | 0 | 1 | 0 | correct | 1/1 | TEST 1 |
| 3 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 4 | codex | gate 1 | 1 | 3 | 4 | all overruled; close | 2/4 | SPEC 1, TEST 1, CARRY 1, DOC 1 |

### dogfood-25 (mxddt3jd-8m53gc)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 4 | 6 | 1 | 1 overruled; correct | - | TEST 5, CARRY 2, PROC 1, ROBUST 1, DOC 1 |
| 2 | claude | review | 0 | 2 | 0 | correct | 1/2 | CARRY 1, TEST 1 |
| 3 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 4 | codex | gate 1 | 3 | 2 | 0 | owner grant; correct | 1/5 | ROBUST 2, BUG 1, TEST 1, DOC 1 |
| 5 | claude | review | 0 | 2 | 0 | standing grant; correct | 2/2 | FIXBUG 2 |
| 6 | claude | review | 0 | 2 | 2 | all overruled | 2/2 | DOC 2 |
| 7 | codex | gate 2 | 2 | 1 | 0 | owner grant; correct | 3/3 | FIXBUG 2, DOC 1 |
| 8 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 9 | codex | gate 3 | 2 | 1 | 3 | all overruled; close | 2/3 | ROBUST 2, DOC 1 |

### dogfood-26 (mxdow5ms-p8fmn9)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 13 | 1 | 0 | correct | - | BUG 8, CARRY 4, TEST 1, ROBUST 1 |
| 2 | claude | review | 2 | 1 | 0 | correct | 3/3 | FIXBUG 3 |
| 3 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 4 | codex | gate 1 | 2 | 2 | 0 | owner grant; correct | 2/4 | BUG 4 |
| 5 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 6 | codex | gate 2 | 3 | 0 | 1 | owner grant; correct | 2/3 | BUG 2, ROBUST 1 |
| 7 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 8 | codex | gate 3 | 0 | 4 | 4 | all overruled; close | 1/4 | TEST 2, BUG 1, ROBUST 1 |

### dogfood-27 (mxesfkao-xtl13r)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 7 | 3 | 0 | correct | - | CARRY 5, BUG 2, ROBUST 2, TEST 1 |
| 2 | claude | review | 0 | 1 | 0 | correct | 1/1 | TEST 1 |
| 3 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 4 | codex | gate 1 | 1 | 3 | 0 | owner grant; correct | 0/4 | TEST 2, ROBUST 1, DOC 1 |
| 5 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 6 | codex | gate 2 | 0 | 5 | 2 | owner grant; correct | 1/5 | TEST 2, BUG 1, ROBUST 1, DOC 1 |
| 7 | claude | review | 1 | 0 | 0 | owner grant; correct | 1/1 | CARRY 1 |
| 8 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 9 | codex | gate 3 | 2 | 0 | 0 | owner grant; correct | 1/2 | BUG 2 |
| 10 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 11 | codex | gate 4 | 2 | 0 | 2 | all overruled; close | 2/2 | BUG 2 |

### dogfood-28 (mxf1zdkd-hhml5q)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 0 | 3 | 0 | correct | - | DOC 2, TEST 1 |
| 2 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 3 | codex | gate 1 | 0 | 2 | 0 | correct | 1/2 | DOC 1, TEST 1 |
| 4 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 5 | codex | gate 2 | 0 | 3 | 1 | owner grant; correct | 1/3 | BUG 1, TEST 1, DOC 1 |
| 6 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 7 | codex | gate 3 | 0 | 1 | 0 | owner grant; correct | 1/1 | FIXBUG 1 |
| 8 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 9 | codex | gate 4 | 0 | 2 | 2 | all overruled; close | 0/2 | DOC 2 |

### dogfood-29 (mxf794zx-i3a2nc)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 2 | 4 | 0 | correct | - | DOC 3, CARRY 1, PROC 1, TEST 1 |
| 2 | claude | review | 0 | 1 | 0 | correct | 0/1 | DOC 1 |
| 3 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 4 | codex | gate 1 | 1 | 2 | 0 | owner grant; correct | 0/3 | BUG 1, STYLE 1, DOC 1 |
| 5 | claude | review | 0 | 1 | 0 | standing grant; correct | 1/1 | DOC 1 |
| 6 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 7 | codex | gate 2 | 0 | 3 | 1 | standing grant; correct | 1/3 | DOC 2, TASK 1 |
| 8 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 9 | codex | gate 3 | 1 | 1 | 2 | all overruled; close | 0/2 | DOC 2 |

### dogfood-30 (mxfbazne-35x7vr)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 1 | 3 | 0 | correct | - | TEST 2, STYLE 1, DOC 1 |
| 2 | claude | review | 0 | 1 | 1 | all overruled | 0/1 | PROC 1 |
| 3 | codex | gate 1 | 0 | 2 | 1 | 1 overruled; correct | 0/2 | DOC 1, PROC 1 |
| 4 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 5 | codex | gate 2 | 0 | 2 | 0 | standing grant; correct | 0/2 | DOC 1, STYLE 1 |
| 6 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 7 | codex | gate 3 | 0 | 2 | 0 | standing grant; correct | 0/2 | DOC 1, BUG 1 |
| 8 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 9 | codex | gate 4 | 0 | 2 | 2 | all overruled; close | 2/2 | DOC 2 |

### dogfood-31 (mxffh10h-igst73)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 2 | 3 | 0 | correct | - | TEST 2, BUG 1, DOC 1, PROC 1 |
| 2 | claude | review | 1 | 0 | 0 | correct | 1/1 | FIXBUG 1 |
| 3 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 4 | codex | gate 1 | 1 | 2 | 0 | owner grant; correct | 2/3 | TEST 2, FIXBUG 1 |
| 5 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 6 | codex | gate 2 | 0 | 2 | 0 | standing grant; correct | 2/2 | FIXBUG 1, STYLE 1 |
| 7 | claude | review | 0 | 1 | 0 | standing grant; correct | 1/1 | FIXBUG 1 |
| 8 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 9 | codex | gate 3 | 0 | 2 | 0 | owner grant; correct | 2/2 | FIXBUG 1, DOC 1 |
| 10 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |
| 11 | codex | gate 4 | 0 | 0 | 0 | pass | 0/0 |  |

### dogfood-32 (mxg4eyp7-gqsh5a)

| # | client | kind | maj | min | overruled | after | churn C/E/P | causes |
|---|---|---|---|---|---|---|---|---|
| 1 | codex | review | 2 | 3 | 0 | correct | - | BUG 3, TEST 1, STYLE 1 |
| 2 | claude | review | 0 | 0 | 0 | pass | 0/0 |  |

"correct" with no grant means the round fit the session's default round
budget. The grant column is matched by log position (a grant recorded
after this review and before the next one), so it is approximate where
the coordinator recorded a grant late.

## Session summary

Codex runs counts session reviews only. Each session also had one task
review (dogfood-29 had two), all Codex. The 11 task reviews found 102
findings, 79 of them major and one blocking. "Reviews after first green" counts reviews
that finished after the coordinator's first fully green check. Dogfood-23's
8h58 includes a wait on Codex's usage limit, and dogfood-26's 10h46
spans a night.

| session | reviews | Codex runs | gates | findings per gate | majors per gate | corrections | reviews after first green | first green to last review | implement $ | corrections $ | Claude reviews $ |
|---|---|---|---|---|---|---|---|---|---|---|---|
| dogfood-23 | 6 | 6 | 0 | [] | [] | 5 | 4 | 8h58 | 53.38 | 18.93 | 0.00 |
| dogfood-24 | 4 | 2 | 1 | [4] | [1] | 2 | 1 | 0h10 | 34.28 | 8.28 | 1.16 |
| dogfood-25 | 9 | 4 | 3 | [5, 3, 3] | [3, 2, 2] | 5 | 8 | 1h54 | 43.82 | 25.88 | 3.05 |
| dogfood-26 | 8 | 4 | 3 | [4, 3, 4] | [2, 3, 0] | 4 | 6 | 10h46 | 69.85 | 20.93 | 2.10 |
| dogfood-27 | 11 | 5 | 4 | [4, 5, 2, 2] | [1, 0, 2, 2] | 6 | 11 | 2h29 | 42.31 | 22.48 | 3.30 |
| dogfood-28 | 9 | 5 | 4 | [2, 3, 1, 2] | [0, 0, 0, 0] | 4 | 9 | 1h10 | 17.52 | 3.26 | 1.06 |
| dogfood-29 | 9 | 4 | 3 | [3, 3, 2] | [1, 0, 1] | 5 | 8 | 0h37 | 10.98 | 2.43 | 1.37 |
| dogfood-30 | 9 | 5 | 4 | [2, 2, 2, 2] | [0, 0, 0, 0] | 4 | 8 | 0h20 | 5.46 | 1.71 | 0.80 |
| dogfood-31 | 11 | 5 | 4 | [3, 2, 2, 0] | [1, 0, 0, 0] | 6 | 11 | 2h08 | 18.26 | 6.56 | 1.70 |
| dogfood-32 | 2 | 1 | 0 | [] | [] | 1 | 2 | 0h24 | 19.71 | 3.29 | 0.38 |

## Causes

Later means after round 1.

| cause | round 1 | later | later major | later overruled |
|---|---|---|---|---|
| TEST | 19 | 22 | 1 | 7 |
| BUG | 20 | 20 | 12 | 5 |
| DOC | 9 | 29 | 1 | 12 |
| CARRY | 19 | 4 | 2 | 1 |
| FIXBUG | 0 | 17 | 7 | 0 |
| ROBUST | 4 | 8 | 6 | 3 |
| PROC | 3 | 2 | 0 | 2 |
| STYLE | 2 | 3 | 0 | 0 |
| TASK | 0 | 2 | 0 | 1 |
| SPEC | 0 | 1 | 1 | 1 |

## Aggregates

**Totals.** 184 findings in 78 reviews across ten sessions: 76 in first
reviews and 108 in later rounds. The 37 Claude since-last reviews found
17 (4 major), and 25 of those reviews passed clean. The 26 Codex gates
found 70.

**By gate index (dogfood-24 to -32).** Findings fall steadily from the
first review to the fourth gate. Overrules rise, mostly because the owner
closed sessions by overruling the last gate's findings.

| Codex review | runs | findings | per run | majors | overruled | churn C/E/P | clean | all overruled | mean input tokens (M) |
|---|---|---|---|---|---|---|---|---|---|
| first review | 9 | 66 | 7.3 | 38 | 1 | 0 | 0 | 0 | 2.10 |
| gate 1 | 8 | 27 | 3.4 | 9 | 5 | 8 | 0 | 1 | 2.12 |
| gate 2 | 7 | 21 | 3.0 | 5 | 5 | 10 | 0 | 0 | 1.79 |
| gate 3 | 7 | 16 | 2.3 | 5 | 9 | 7 | 0 | 3 | 1.47 |
| gate 4 | 4 | 6 | 1.5 | 2 | 6 | 4 | 1 | 3 | 1.13 |

"Clean" means the gate returned no findings. That happened once, at
dogfood-31's gate 4. Every other session closed by overruling (or carrying)
everything its last gate found.

Findings accepted (not overruled) per gate fell from 2.75 at gate 1 to 2.3
at gate 2, 1.0 at gate 3 and 0 at gate 4. Accepted majors fell from 8 to
4, 2 and 0.

**Overrules.** 33 of 184 findings were overruled. Every finding of every
session's last review (22 of 22) was overruled, against 11 of 162 earlier.
In other words, the owner's overrule is how sessions end. By cause, the
overruled findings were 12 DOC, 7 TEST (the standing rule on test-strength
minors from the fifth review on), 5 BUG, 3 ROBUST, 3 PROC, 1 each SPEC,
CARRY and TASK. Of the 22 last-gate findings, the owner carried most to a
later slice or the release commit. It judged one a reviewer error
(dogfood-29's "untrue" 0.174.0 example, which was true) and one out of
scope (dogfood-23's legacy-layout compatibility).

**Cost of a gate.** A Codex gate ran about 2 minutes (median 2.2, max 4.0)
and read a median of 1.76M input tokens, 92% of them cached, writing about
4.9k output tokens. Mean input per run fell from 2.1M at the first review
to 1.1M at gate 4. The correction that followed a gate cost a median of $1.02
of Claude (18 corrections, $35 in all, max $7.06 in dogfood-25). The
Claude since-last review between gates cost $0.14 to $1.10. A full extra
gate cycle (gate, correction, Claude review, check) took 5 to 16
minutes of wall time in dogfood-29. The scarce resource is the Codex run,
not dollars: each session spent 3 to 6 Codex runs, task reviews included.

**From first green check to the last review.** Sessions ran 1 to 11
reviews after the coordinator's first fully green check (median 8). From
dogfood-27 on, the first green check came before or right after review 1,
so nearly the whole loop ran on a green tree. Ignoring the two runs with
long waits, the time from first green check to last review was 10
minutes to 2.5 hours.

## Fix churn

**Question.** What share of round-N findings sit in, or were caused by,
what the correction before round N changed?

**Method.** For each review after the first I took the reviewed tree
from the log and diffed it against the previously reviewed tree: the
previous Codex review's tree for a gate, the previous review's tree for a
Claude since-last review. That gives exact files and hunks. Each finding
names a file, and often lines. A script checks for file overlap and, where
the finding cites lines, hunk overlap within 3 lines. I then read every
finding against that diff and labeled it C, E, P, L, K or N (definitions
above). Overlap alone cannot tell "sits in a changed file" from "caused by
the change": a correction that touches `README.md` overlaps every later
README finding. So the hand label is the measure, and the script is a
check on it.

Script output (hand labels):

- all later: n=108; caused C=37 (34%); C+E+P=48 (44%); located C+E+P+L=59 (55%)
- excl. dogfood-23: n=87; caused C=32 (37%); C+E+P=43 (49%); located C+E+P+L=51 (59%)
- gates: n=70; caused C=20 (29%); C+E+P=29 (41%); located C+E+P+L=37 (53%)
- Claude since-last: n=17; caused C=12 (71%); C+E+P=14 (82%); located C+E+P+L=14 (82%)
- dogfood-23 Codex rounds: n=21; caused C=5 (24%); C+E+P=5 (24%); located C+E+P+L=8 (38%)
- majors: n=30; caused C=14 (47%); C+E+P=18 (60%); located C+E+P+L=20 (67%)
- minors: n=78; caused C=23 (29%); C+E+P=30 (38%); located C+E+P+L=39 (50%)
- automatic file-overlap vs hand label (fileHit, hand located): {(True, False): 4, (True, True): 52, (False, False): 45, (False, True): 7}

**Results, read plainly.**

- About 44% of all findings after round 1 (48 of 108) were fix churn
  (C/E/P). 34% (37) were strictly caused by the preceding correction (C),
  and 55% (59) sit in code or docs that correction changed (adding L).
- For gates alone the figures are 41% fix churn, 29% strictly C, 53%
  located.
- Claude since-last reviews are 82% churn. That is expected: they only
  look at the correction's diff, so they cannot find anything else.
- **Majors are more often churn than minors**: 60% of later majors against
  38% of later minors. Of the 12 majors found at gate 2 or later, 9 were
  churn (C or P). Only two were unrelated to a recent correction:
  dogfood-27 gate 3's cached production log reader, which was real and
  fixed, and dogfood-26 gate 2's follower running without `--follow`.
  The third non-churn row, dogfood-29 gate 3's major, was a reviewer
  error.
- By gate index the C/E/P share was 30% at gate 1, 48% at gate 2, 44% at
  gate 3 and 67% at gate 4 (4 of 6).

**Uncertainty.** The hand label and the file-overlap check agree on 97 of
108 findings. In 4, the file overlapped but the defect predated the
correction. In 7, the finding was a P-type sibling in a file the
correction did not touch, or cited no file the script could match. The
judgment calls are C against L: did the correction's edit cause the
defect, or only touch the file around an older one? I listed the
borderline cases: 6 labeled C that could be L and 11 labeled L that
could be C (both lists are in `classify.py`). Moving all of them one way or the other puts the
strict C share between 29% and 44% and the C/E/P share between 39% and
55% (gates alone: 33% to 53%). Small numbers dominate the per-gate shares: gate 4 has 6 findings.
P (non-propagation) is the softest code. It records that the reviewer
found the same defect elsewhere, and so overlaps with "the original slice
had the defect in several places".

## Notable patterns

1. **Round 1 spends a quarter of its findings on known items.** 19 of 76
   round-1 findings (25%) restate the coordinator's check failures or
   owed tests (CARRY). After round 1, CARRY nearly disappears (4 of 108).
2. **Late rounds shift to docs.** DOC is 12% of round-1 findings (9) and
   27% of later ones (29). It is the largest later class and the most
   often overruled (12). Of the 13 gates in dogfood-28 to -31 that found
   no accepted major, 14 of 25 findings were DOC.
3. **Corrections create their own findings.** FIXBUG (17 later findings,
   7 major, none overruled) and later TEST findings about the correction's
   new tests (8 of 22 later TEST findings are C) are the main ways the
   loop feeds itself. Typical shapes: a fix applied in one of two places
   (dogfood-25's correction brief and review brief; dogfood-27's
   log-phase precedence in `next`, which took three gates; dogfood-26's
   await and status rereads); a fix that breaks an existing test or
   overwrites a test file (dogfood-25 correction 3); a fix that adds a new
   edge (dogfood-31's failure precedence: message-free `turn.failed`,
   lifecycle events, then a blank message, at three successive rounds).
4. **Deep layers in one subsystem.** Some subsystems drew a new major at
   every gate: dogfood-25's brief-size machinery (argv limit, then total
   size, then NUL bytes and a quadratic fitter), dogfood-26's hand-written
   fence scanner (three rounds), and dogfood-27's phase order in `next`
   (three rounds). The owner stopped each one by overruling and moving
   the structural fix (a published parser, a shared phase table) to its
   own slice. Of the 12 majors at gate 2 or later, 7 come from these
   three chains and an eighth from dogfood-26's liveness reread.
5. **Late majors concentrate in large slices.** All six accepted majors
   at gate 2 or later are in dogfood-25 to -27, whose implement steps
   cost $42 to $70. Dogfood-28 to -31 (implement $5 to $18) had no
   accepted major after gate 1. Their remaining gates found minors
   (and dogfood-29 gate 3's mistaken major): mostly docs, plus three
   real edge cases in correction-written code (dogfood-28 gate 3's
   regression, dogfood-31 gates 2 and 3).
6. **Claude since-last reviews are cheap and catch correction breakage
   early.** 37 runs, a median under half a minute and under $0.50 each,
   found 4 majors. All four were the corrector's own failing or wrong
   tests (dogfood-26, dogfood-31) or an unmet ruling (dogfood-27). They
   missed a failing test once (dogfood-24 review 3).
7. **Task reviews find the most per run.** 102 findings (79 major) in 11
   Codex runs, against 66 in the 9 first session reviews from dogfood-24
   on. This analysis does not measure how many later session findings a
   tighter task would have prevented. The one SPEC finding in session
   reviews (dogfood-24 gate 1) suggests the task reviews absorb most spec
   gaps.

## Observations for a stopping rule

1. **"Gate came back empty" almost never happens.** It happened once in
   the eight closed sessions on the schedule. Findings per gate decay
   (3.4, 3.0, 2.3, 1.5), but not to zero within four gates. In practice the loop has always
   ended by an owner decision on the last gate's findings. A rule that
   requires an empty gate would have run every session longer, so the
   rule should name the condition under which remaining findings may be
   overruled.
2. **Judge a late finding by its cause, not its count.** After gate 1,
   about half the findings are fix churn and most of the rest are docs.
   The findings the owner overruled at the last gate were of two kinds:
   (a) DOC or TEST with no behavior at stake, and (b) the third or later
   instance of a chain in one subsystem. Earlier in a session the same
   kinds were usually corrected, so the deciding factor was the gate's
   position, not the finding. A rule can make that explicit by class. I
   found no record of harm from these overrules in the plan record, but
   the carried items did become later slices' work. This matches the
   owner's dogfood-27 ruling: "every finding understood and classified
   by cause".
3. **Treat a recurring subsystem as a signal to stop and restructure.**
   When consecutive gates find majors in the same module or rule
   (brief size, fence scanning, phase order), the next gate found
   another in all three chains. A rule could cap such a chain at two rounds and send it
   to a structural slice, rather than spending a third and fourth Codex
   run on the same layer.
4. **Weight the remaining risk by correction size and newness.** Late
   majors and late FIXBUGs come from what the last correction wrote,
   especially new branches in error-precedence or parsing code. Gates
   after corrections that changed only docs and tests found docs, tests
   and two pre-existing minor edges (dogfood-28 gate 2, dogfood-30
   gate 3). The real late edges (dogfood-28 gate 3, dogfood-31 gates 2
   and 3) all sat in logic a correction in the same session had added.
   The rule could require a further gate only when the last correction
   changed behavior, and accept a Claude since-last review otherwise.
5. **Keep the cheap checks between gates.** The coordinator's check and
   the Claude since-last review catch the corrector's broken tests before
   a Codex run is spent on them. CARRY-type findings at a gate (a Codex
   run restating a known failure) almost vanished after the schedule
   started. Any stopping rule should keep those steps in front of each
   gate.

## Files

- `extract.py` reads a copy of the log and writes `data.json` (rounds,
  findings, trees, costs, churn overlap).
- `classify.py` holds the hand labels and writes `rows.json` and
  `data-kinds.json`.
- `analyze.py` prints `tables.md`, the source of every table above.
