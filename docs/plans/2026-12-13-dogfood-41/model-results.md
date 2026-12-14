# Dogfood-41 executable model

A Python model of one tarlatan session (today's command rules), the 41a
finding ledger (owner ruling, 2026-12-13), and candidate 41b close and
budget rules. The candidates are checked by exhaustive bounded search over
command sequences. Standard library only; run with `python3 -I`.

| File | What it is |
|---|---|
| `model.py` | state, today's admission rules (cited to `../inventory-schedule.md` lines as "inv N"), the ledger, the budget, the close paths, `successors` |
| `rulesets.py` | the rule sets: R0, Rrev1, R1-pre, R1-pre-b, R1, R1b, R2, and repairs R3 to R8 |
| `search.py` | breadth-first search with state hashing; properties P1 to P7; shortest counterexamples |
| `scenarios.py` | the hand-found counterexamples (B1, B3 to B5, N1 to N5, N8 to N10, N13) and P6, as scripts |
| `run_all.sh` | the batch that wrote `out/` |
| `out/` | raw results: `core8-*.txt`, `full7-*.txt`, `scenarios.txt` |

Run: `python3 -I search.py --profile core --depth 8 --live 6 R8` or
`python3 -I scenarios.py R0 R1 R8`.

## Properties

- **P1** every finding has exactly one disposition. The precedence makes
  it a total function. The search also lists every overlap of the raw
  predicates and fails on "answered and superseded" (design-review-2
  says that never happens).
- **P2** no `close --finished` (normal path, exit or `--without-gate`)
  while a finding blocks, by the ruling's definition: severity not
  `minor`, and open, answered-unreviewed or superseded.
- **P3** no finding lost at a close: each is disposed of (overruled,
  settled in force, answered-reviewed) or carried. Reported separately
  for finished closes and for unconverged, abandoned and interrupted
  closes.
- **P4** from every reached state, some sequence of at most 6 commands
  (core) or 5 (full) reaches an admitted finished close. Outcomes are
  favorable; overrule, grants and back-up are allowed; settle-by-change
  is not. A miss is rechecked with 4 more steps before it is reported.
- **P5** gates charged never exceed budget plus grants.
- **P6** the back-up trap (G1 minor, C, B, G2 major, back-up G1,
  overrule G1's minor, close) is refused.
- **P7** (added, N4/N5) no blocking finding is disposed of at a finished
  close only by a settlement whose cause no usable review on the line has
  seen.

## Rule sets

| Name | What |
|---|---|
| R0 | today: no ledger commands, no budget, today's close |
| Rrev1 | R0 plus revision 1's exit (latest gate-slotted review minor-only) |
| R1-pre | revision 2 before the ruling: overrule only the awaited review, superseded does not block, settlement by change never lapses, exit, budget 2, carried only on the exit |
| R1-pre-b | R1-pre, and every `--finished` reads the set (N1 reading b) |
| R1 | revision 2 on the 41a ledger: overrule any finding, superseded blocks, settlements lapse with their cause; exit; budget 2; normal path unchanged (N1 reading a); carried only on the exit |
| R1b | R1 with budget 3 |
| R2 | R1 plus the dogfood-27 guard |
| R3-R7 | the repairs added one at a time (see `rulesets.py`) |
| **R8** | the repaired rule set (below); R8b budget 3, R8g with the guard |
| R8-awaited | R8 with today's overrule; a control that shows P4 can fail |

## Results

Core alphabet to depth 8 (0.4 to 1.6 million states each), full
alphabet to depth 7 (1.4 to 4.1 million). Numbers in brackets are the
counterexample length, `implement` included. Raw output is in `out/`.

| Rule set | P1 | P2 | P3 | P4 | P5 | P6 | P7 |
|---|---|---|---|---|---|---|---|
| R0 | holds | **fails** [5] | **fails** [3] | holds | n/a | closes (today, as expected) | n/a |
| R1-pre, R1-pre-b | holds | **fails** [5] | **fails** [3] | holds* | **fails** [6] | **fails** | **fails** [6] |
| R1, R1b, R2 | holds | **fails** [5] | **fails** [3] | holds | **fails** [6] (R1b [8]) | **fails** | **fails** [6] |
| R8, R8b, R8g | holds | holds | holds | holds | holds | holds | holds |
| R8, plain policy | holds | holds | holds | holds | holds | n/a | holds |
| R8-awaited | holds | holds | holds | **fails** [3] | holds | holds | holds |

\* R1-pre-b keeps P4 only through laundering: from N2's stuck state the
close is reached by `back-up 0; review` (P), which turns B1:F1 into
"superseded, does not block" (N3 used as an escape).

P1 never failed. "Answered and superseded" never co-occurs. The raw
overlaps that do occur are all resolved toward disposed: overruled with
settled, answered or superseded; settled with answered or superseded.

### Shortest counterexamples (R1; R2 and R1b are the same unless noted)

- **P2, normal path** [5]: `review M; back-up 0; review P; close`. The
  first review's major is superseded, and the rerun first review stands
  and closes. This is today's path, kept by N1 reading (a).
- **P2, `--without-gate`** [5, full]: `review Mm; correct answering the
  minor only; review P; close --without-gate`. The waiver closes over the
  major dropped from the findings file (I10). R0 has the same
  counterexample.
- **P3, exit** [5]: `review m; back-up 0; review m; close` (exit). The
  first minor is superseded, and revision 2 carries only "open" findings.
- **P3, other closes** [3]: `review m; close --abandoned`. Nothing is
  carried. The same holds for unconverged [7] and interrupted [4, full].
- **P5** [6]: `review S; correct; review S; correct; review S`: three
  stopped first reviews, each charged by revision 2's rule (not the first
  *usable* review), none refused at launch, because no usable review
  existed (N9 bullet 3). R1b [8] adds a back-up to the implement step.
- **P6**: closes through the unchanged normal path (N1).
- **P7** [6]: `review M; back-up 0; review P; change --settles F:M;
  close`. A change no review saw disposes of the major (N4).
- **R8-awaited P4** [3]: `review M; back-up -1`. The superseded major
  blocks and nothing can dispose of it (N2). The ruling's widened overrule
  is what keeps P4.

`out/core8-R7*.txt` and `out/full7-R7.txt` were written before the
4-step recheck. Their P4 "dead ends" are horizon artifacts: four
superseded majors need four overrules, a gates grant, `implement`, a
review and the close. The same states under R8 close within 7 steps,
and R8 reruns with the recheck report 0.

R7 differs from R8 only in exit condition 1. R7 measures "after the last
usable correction" over the session, R8 on the current line. R7 holds
P1-P7 as well, but it charges a new gate when a back-up removes a bad
correction (scenario "R7/R8").

## The repairs (R1 to R8): the smallest set found

Each change was added alone and the search rerun. Each removes the
violation named.

1. **Every `--finished` reads the set** (normal path, exit and
   `--without-gate`): refused while a finding blocks. This fixes P2 and P6
   (N1 reading b). Needed: R1 fails P2 on the normal path at length 5.
2. **Carry every undisposed finding at every close**: `FindingsCarried`
   lists each finding that is not overruled, settled in force or
   answered-reviewed, with its disposition (superseded included), at
   finished, waiver, unconverged, abandoned and interrupted closes. This
   fixes P3 (N3, N11).
3. **Charge at launch, by the same predicate the launch is refused
   by**: a review by the gate client on the whole tree is charged when a
   usable review already exists in the session (any line), whatever its
   outcome, unless it crashed. A stopped first review is not charged.
   This fixes P5 (N9).
4. **A settlement disposes of a finding only once a usable review on the
   current line ran on a tree holding its cause**, and lapses when its
   cause leaves the line or the current tree. This fixes P7 (N4). It makes
   settle `--by-correction` equivalent to answered-reviewed, so it never
   decides a close: drop it or keep it as a record (N5).
5. **Exit condition 1 without the restore clause, with "after the last
   usable correction" taken on the current line** (R8). This is safe
   because superseded findings block until disposed of. It removes N10's
   charge for a rate-limited or backed-out correction.
6. Kept from the ruling: **overrule may name any finding of the set**.
   Without it, P4 fails at length 3 (R8-awaited).

Budget 2 versus 3 and the guard: R8b and R8g hold every property too.
The model does not choose between them; that is owner decisions 2 and 3.

## Hand-found counterexamples (`out/scenarios.txt`)

| Case | Reproduced | Under R8 |
|---|---|---|
| B1.1 to B1.4 (revision 1's exit closes over a re-review major, a re-review after full overrule, a B major after C, a backed-up G1 with majors) | yes, all four, under Rrev1 | refused |
| B3 = N1 = P6 trap | yes: R0, R1-pre, R1, R2 close | refused |
| B4.1 departure evades the budget | revision 1's slot count: out of model; revision 2's D1 refuses it (`GateBudgetSpent`) | refused |
| B4.4 recurring first after back-up to the open | yes: it closes over two superseded majors under R0, R1 and R2 | refused (charged, blocks) |
| B5.1 settle by a correction that did not answer F | the model binds settlement to the answered set (refused) | refused |
| B5.2 settled correction backed over | lapses (finding back to open) | lapses |
| B5.3 change settles, then back-up before the change | yes under R1-pre (never lapses, closes) and R1 (closes over the superseded major) | refused |
| B5.4, B6, B7, B8 (evidence text, assessment fields, one blocking predicate, `assess`) | out of model (no assessment; one blocking predicate by construction) | n/a |
| B2 (`awaitsClose` versus exit) | the exit is modelled as its own close path, so the question does not arise | n/a |
| N2 stuck finding (dropped from the findings file; stopped review) | yes: overrule refused under R0 and R1-pre; R1-pre-b refuses the close and escapes only by back-up laundering | overrule admitted, then closes |
| N3.1 to N3.3 superseded findings lost | yes under R1-pre (all three close, the major lost); N3.2 and N3.3 under R0 and R1 too | refused |
| N4 change `--settles` a stuck major, then close | yes under R1-pre, R1 and R2 | refused (P7) |
| N5 settle `--by-correction` never opens a close | yes: refused under every rule set | refused; inert (repair 4) |
| N6 `assess --unproven` | out of model | n/a |
| N7 state files | out of model | n/a |
| N8 plain policy: budget refuses the review owed after C3 | yes: refused at a corrector; only grant or abandon | same (an owner grant is the way out; P4 holds because grants count) |
| N9 stopped first reviews charged | yes: 3 charged at budget 2 | 0 charged |
| N10 crashed correction makes the gate predate the restore | yes: R1 and R2 refuse the exit | exit admitted |
| N13 answered-reviewed through a superseded review | yes under revision 2's literal reading (the model's ledger uses the N13 fix: on the current line) | answered-unreviewed |
| N11 carriage only on the exit | yes (the P3 counterexamples) | carried at every close |
| N12, N14 to N18 | definitional, or out of model (briefs, prompts, legacy sessions) | n/a |

## The loop still has one unbounded cycle

`C; review M; back-up C; review M; back-up C; ...` (scenario LOOP) runs
under every rule set: between reviews are never charged, and back-ups
are free. Under R8 it cannot buy a close, because each superseded major
blocks until overruled, so it is not a safety hole. But nothing stops it
without the owner. Termination of every infinite run is not a bounded
property, so the search does not check it. If the owner wants the loop
to stop mechanically, the candidates are counting back-ups, or charging
every review launched after a back-up.

## What the model leaves out (it cannot show these)

- **Ground truth.** The model knows findings, not defects. It cannot
  judge whether a change or a correction fixes a finding, whether a
  finding is real, or whether a later review "found it again". So N4's
  core (a whitespace change "settles" a major) shows up only as P7, a
  settlement no review has seen. Evidence text, `--evidence`, and path
  checks (N4 fix, N5's `test/`/`docs/` diff) are not modelled.
- **Assessment (41b's `assess`, scope/proof/urgency; B6-B8, N6, N16).**
  Severity is two-valued: `M` (any label but `minor`, blocking) or `m`.
  `assess --unproven` would be one more dismissal; the model has only
  overrule.
- **Actors.** No owner/coordinator distinction is enforced (N17).
  Overrule, grants and back-up are counted as the owner's decisions in P4.
- **State files (N7).** The ledger reads the stopped review's handoff
  findings and each correction's answered set directly. A missing or
  edited file cannot occur.
- **Not modelled:** `HandoffRejected`/`Rejected`, `--keep-count` (a
  back-up always refunds rounds), the check gate, `--attest`, HEAD on base,
  drift, the accepted-set test (`onAcceptedTree` is taken as always met),
  task review, `PolicyRecorded` (fixed per run: default or plain),
  hand logs, rate-limit and max-turns as outcomes apart from crash, a
  stopped review whose marker sits on a max-turns outcome (N9 bullet 1),
  `Unclassified` without the marker (counted as a crash, never charged:
  N9 bullet 2 is the endless malformed-block loop, outside P5).
- **Implement** is always usable and runs once per open.
- **Owner-ended steps** are a flag on the state before the launch; retry
  clears it, so a retried launch is the same state as no launch (inv 69).
  This is exact for every predicate in the model: the withdrawn attempt is
  on no line and has no outcome, so it is never charged and holds no
  finding.
- **Back-up to the current position** is not offered. The tree restored by
  a back-up is the start tree of the superseded child of the target
  (inv 231-233).
- **Finding sets per review** are at most two (`M`, `m`, `M`+`m`); a
  correction answers a non-empty subset of the corrected review's
  non-overruled findings (all of them in the core alphabet).
- **Grants** are offered only where they change an admission (rounds at
  the limit, budget spent). A grant made earlier is equivalent, since only
  the limit is read.
- **Bounds.** "Holds" means up to the depth searched: core alphabet to
  8 commands after `implement`, full alphabet to 7, liveness looks 6 (core)
  or 5 (full) commands ahead with favorable outcomes. Termination (every
  infinite run passes an owner decision) is not a bounded property; see
  "The loop still has one unbounded cycle" below.

### Alphabets

- **core**: review outcomes pass, CR minor, CR major, stopped with a
  major; corrections usable and answering every open finding of the
  corrected review; overrule, back-up, change, change `--settles`, settle
  `--by-correction`, grants, every close.
- **full**: adds CR major+minor, crashed reviews and corrections,
  owner-ended steps and retry, departures (`--client codex --scope whole`,
  `--client claude --scope since-last`), and every answer subset.

