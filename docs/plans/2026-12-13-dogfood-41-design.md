# Dogfood-41: every finding disposed of, and a loop that stops (design, 0.4.0)

Revision 3, 2026-12-14: rewritten around rule set R8, the repaired rules
the executable model checked (owner, 2026-12-14). Revision 2 and the
owner's ruling that re-cut it are in git history (`c136f0e`); the ruling
stands and is summarized below. Where this note and the model disagree,
the model's code is the reference and this note is wrong.

## Owner ruling, 2026-12-13 (stands)

After the second adversarial review (7 blocking, 11 improve; paper
review was not converging):

- `overrule` may name any finding of the set (a superseded review's, a
  stopped review's, an earlier review's), and it is the only way to
  dismiss a finding; superseded findings block until disposed of.
- 41a is the finding ledger alone (`2026-12-13-dogfood-41a-design.md`):
  the set, its dispositions, overrule of any finding, settlement, shown
  by `status`, `next` and `tl account`. It leaves admission as it is.
- 41b, the close rules and the budget, is designed against an
  executable model checked exhaustively on bounded command sequences
  instead of further paper rounds.

## The model and what it found

`~/Desktop/tarlatan-runs/dogfood-41/model/` (Python, standard library;
`python3 -I search.py --profile core --depth 8 --live 6 R8`). Results,
counterexamples and limits: `2026-12-13-dogfood-41/model-results.md`.
It models one session under today's command rules, the 41a ledger and
candidate close and budget rules, and searches every command sequence to
depth 8 (core alphabet) or 7 (full alphabet, with crashes, owner-ended
steps, retries and departures), up to 4.1 million states.

The properties:

- P1: every finding has exactly one disposition;
- P2: no `close --finished` (normal, exit or `--without-gate`) while a
  finding blocks;
- P3: no finding lost at any close: each is disposed of or carried;
- P4: from every reached state, a finished close is reachable;
- P5: gates charged never exceed the budget plus grants;
- P6: the back-up trap (below) is refused;
- P7: no blocking finding is disposed of at a finished close only by
  a settlement no usable review has seen.

Today's rules (R0) fail P2 and P3. Revision 2 (R1, R1b, R2) fails P2,
P3, P5, P6 and P7. R8 holds all seven, under the default and the plain
policy, with budget 2 or 3 and with or without the dogfood-27 guard.
"Holds" means to the depth searched. The model knows findings but
never defects, and it leaves out what its limits section lists.

## The rules (R8)

Each rule names the property it secures and the shortest counterexample
it removes. Every one was added alone and the search rerun.

### 1. Every `--finished` reads the set

`close --finished` is refused while any finding of the set blocks, on
every path: today's normal path, the exit (rule 5) and `--without-gate`.
A finding blocks when its severity is not `minor` and its disposition is
open, answered-unreviewed or superseded (41a). Secures P2 and P6.

Removed: `review M; back-up 0; review P; close`, where a rerun first
review closes over the superseded major on today's normal path; and
`review Mm; correct answering the minor; review P; close
--without-gate`, where the waiver closes over a major left out of the
findings file (today's tl accepts both).

This changes the owner's waiver: `--without-gate` no longer closes over
a blocking finding. The owner disposes of it first, by overrule (rule
6), which records why.

### 2. Every close records what is undisposed

At every close (finished, without gate, unconverged, abandoned,
interrupted), `FindingsCarried` (format 6) lists each finding not
overruled, settled in force or answered-reviewed, with its disposition,
superseded findings included. `status`, the record and `tl account` list
them. Secures P3.

Removed: `review m; back-up 0; review m; close` (the first minor,
superseded, vanishes) and `review m; close --abandoned` (nothing
recorded).

### 3. A gate is charged at launch, by the test that refuses it

A review by the policy's gate client of the whole tree is charged
against the budget when it is launched while a usable review already
exists in the session, on any line, whatever its outcome except a crash.
The launch is refused `GateBudgetSpent` by the same test. A stopped
first review is not charged, nor is a retried (owner-ended) launch.
Secures P5.

Removed: three stopped first reviews in a row, each charged by
revision 2's rule and none refused at launch.

### 4. A settlement counts only once a review has seen its cause

A settlement disposes of a finding only when a usable review on the
current line ran on a tree holding its cause, and it lapses when the
cause leaves the line or the current tree. Until then the finding keeps
the disposition the rest of the log gives it. Secures P7.

Removed: `review M; back-up 0; review P; change --settles M; close`,
where a change no review saw disposes of the major.

Consequences, carried into 41a: a settlement by a correction is then
the same as answered-reviewed and never changes a disposition, so 41a
drops `tl settle --by-correction` (owner decision 4). A settlement never
stands in for a review, so revision 2's decision 4 (evidence settles a
correction confined to `test/` and `docs/`) is answered no by this rule,
and dogfood-25 ruling 1 stands. A test-only correction that answered a
major needs a review on its tree, or the owner's overrule with the
evidence as the ruling, before any close.

### 5. The exit

`close --finished` is also admitted, by a close-only path that leaves
every other command's rules unchanged, when:

1. a gate (below) stands on the current tree: its tree is the current
   tree, it finished usable, and it was launched after the last usable
   correction on the current line;
2. no finding of the set blocks (rule 1);
3. owner decision 3, the dogfood-27 guard, if adopted.

Revision 2's "after the last restore" clause is dropped: superseded
findings block until disposed of, so a gate revived by a back-up cannot
close over anything, and the clause charged a new gate when a back-up
removed a crashed or bad correction. Measuring the last correction on
the current line rather than over the session is what separates R8 from R7;
both hold P1 to P7, and R8 charges one gate fewer in that case.

**A gate**, defined once: a review by the gate client of the whole tree
that is not the session's first usable review, counted over every line,
whatever slot or departure launched it. It reads only what the log
records today.

### 6. Overrule names any finding of the set

Kept from the ruling (41a). Without it P4 fails at length 3:
`review M; back-up -1` leaves a superseded major that blocks and that
nothing can dispose of.

## The budget

`review.gateBudget` (owner decision 2: two or three), recorded per
session at open, counted by rule 3. A back-up never refunds a gate; to
discard a wrong gate's findings, overrule them. With the budget spent,
the owner grants more with `tl gates grant <n> --note <reason>`
(`GatesGranted`, format 6, with the actor), or closes another way. Under
the plain policy, where the gate client reviews everything, the review
owed after a correction can meet a spent budget; the grant is the way
out, which is why P4 counts grants as available (model case N8).

## The policy, recorded at open

`session open` records `ReviewPolicyRecorded` (format 6): the gate
budget, the low-label rule, the guard. A configuration edit never
changes a running session. A session opened by 0.3.x has no such event,
keeps 0.3.x's rules to its close, and refuses 41b's commands with
`LegacySession`. New configuration keys make the configuration
unreadable to 0.3.x (`src/format/config-fields.ts:36`); the release note
says so. No development build writes format 6 to a live log: 41a and
41b run on scratch state directories until 0.4.0 is released.

## Format 6, in all

41a: `FindingSettled`, `FindingOverruledElsewhere` (name open). 41b:
`ReviewPolicyRecorded`, `GatesGranted`, `FindingsCarried`. New events
only, each classified in `formatNeeded`; no new key on an existing
event; the ledger stays at 1.

## The loop still has one unbounded cycle

`correct; review M; back-up; review M; back-up; ...` runs under every
rule set: between reviews are not charged, and back-ups are free. Under
R8 it cannot buy a close, since each superseded major blocks until
overruled, so it is not a safety hole, but nothing stops it short of the
owner. Termination of every infinite run is not a bounded property and
the search does not check it. Owner decision 5.

## The back-up trap today

Today's tl accepts: G1 (minor only), correction, between review, G2
(majors), `back-up` to G1, overrule G1's minors, close. G1 stands again
and the session closes over G2's majors. It needs the owner's overrule,
so no agent does it alone. Rule 1 closes it (G2's majors are superseded
and block); until 0.4.0 it stays on the roadmap.

## What the model cannot settle

- Assessment (scope, proof, urgency; `FindingsAssessed`;
  `tl assess --unproven`). Revision 2's section is input; it
  adds a second way to stop a finding blocking, which rule 6 and the
  ruling reserve to overrule. Owner decision 6.
- Evidence and paths: whether a change touches the finding's file
  (41a's guard on `change --settles`), evidence text, ground truth.
- Actors: who may settle, grant or overrule is enforced outside the
  model (41a open question 2).
- State files: a missing or edited handoff or findings copy (41a
  gives each a row; the model reads them directly).
- What the coordinator sees beyond the ledger: gates used of the
  budget, rulings counted apart from task rulings with a notice above
  about ten, a recurrence prompt. Display only; no admission reads them.

## Owner decisions

1. **Low labels**: any label but `minor` blocks (the ruling's default),
   or `nit`, `low`, `info`, `moderate` count as minor. The data has 9 low
   labels in session findings, one `moderate` at a first gate.
2. **Budget**: two gates or three. Both hold P1 to P7. Budget 2 asks for
   a grant in 10 of the 21 sessions that reached a second gate, budget 3
   in 5.
3. **The dogfood-27 guard**: holds P1 to P7 with or without it.
   Dogfood-27's and waxwing-8's minor-only gates were each followed by
   majors later fixed.
4. **`settle --by-correction`**: drop it (recommended; under rule 4 it
   never changes a disposition), or keep it as a record of evidence the
   account prints.
5. **The unbounded loop**: leave it to the owner (recommended for 0.4.0),
   or stop it mechanically by counting back-ups or charging every review
   launched after one; either needs the model rerun.
6. **Assessment**: a later slice after 41b (recommended), designed and
   modeled on its own, or in 0.4.0 with `assess --unproven` as a second
   dismissal beside overrule.
7. **Build order**: 41a (the ledger) then 41b (rules 1 to 5, the budget,
   the policy), both before 0.4.0, with the model's properties turned
   into tests: each counterexample above is a test that must be refused.

## Not in this slice

The scoped re-gate; slice size at task review; exit and budget for task
review; restores and owner-ended steps in the account; cause tags
(dogfood-42); carried and urgent findings surviving into later sessions
beyond the record and the account.
