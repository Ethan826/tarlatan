# Dogfood-41a: the finding ledger (design draft, 0.4.0)

Draft, 2026-12-13; settlement made consistent with rule set R8,
2026-12-14 (`2026-12-13-dogfood-41-design.md`, revision 3, rule 4). Per
the owner's ruling at the top of
`2026-12-13-dogfood-41-design.md`: 41a is the finding ledger alone; it
changes neither the close rules nor the schedule; 41b (the exit and the
budget) is designed against an executable model, built in parallel in
`~/Desktop/tarlatan-runs/dogfood-41/model/`. Inputs: the three research
reports and the two adversarial reviews in
`~/Desktop/tarlatan-runs/dogfood-41/`.

## What it is for

Every finding a session ever raised, with exactly one recorded answer to
"what happened to it", printed by `status`, `next` and `tl account`. The
owner can then say, of any finding: fixed by which correction and seen by
which review, settled with what evidence and by whom, overruled by which
ruling, or still open. Nothing is lost on a back-up, and a fix is never
recorded as an overrule (Pinnule, 2026-12-12; dogfood-39 and 40a).

## The set

Every finding of every usable review of the session, on any line, and
every finding a stopped review reported in its handoff at the recorded
digest; each known by its qualified id. A stopped review whose handoff
is missing or changed contributes a row "findings unreadable: <op>",
which counts as open and blocking-unknown, never as nothing (review 2,
N7). A correction's findings copy is read by digest, by dogfood-40a's
contract; a copy written before 0.3.11 that does not satisfy it is
"free-form", and the corrections it answers are shown as "answered
(free-form copy)", unattributed to individual findings.

## Dispositions

Exactly one per finding, by this precedence (first that applies):

1. **overruled**: an overrule names it (any finding of the set: ruling
   below), with its ruling;
2. **settled**: a settlement names it and is in force (below): its
   cause stands and a usable review on the current line ran on a tree
   holding it;
3. **answered, reviewed**: a usable correction on the current line
   answered it (its copy holds the finding's section) and a usable
   review on the current line, of a tree after that correction, ran;
4. **answered, unreviewed**: answered as in 3, no such review yet;
5. **superseded**: its review is on a superseded line; shown so, and it
   still counts as open for every rule that asks (owner ruling: blocks
   until disposed);
6. **open**.

`carried` is not a 41a disposition: it is recorded at every close
(41b, R8 rule 2).
Whether a finding *blocks* is 41b's; 41a shows severity and the
disposition, and computes nothing that changes admission.

## Overrule, of any finding

`tl overrule <op>:<F> --note <reason>` accepts any finding of the set:
the awaited review's (as today) or any other, a superseded or a stopped
review's included (owner ruling; review 2, N2). It stays the owner's act.
An overrule of the awaited review's finding is recorded as today
(`FindingOverruled`), so the schedule's re-review after an overrule is
unchanged. An overrule of any other finding is a new event,
`FindingOverruledElsewhere` (format 6, name open), because a 0.3.x
reader folding a `FindingOverruled` for an earlier review could count
that review as passing and seat a gate; with a new event, 0.3.x refuses
the log instead of misreading it. It changes no admission rule in 41a.

## Settlement

`FindingSettled` (format 6) records a logged change as the fix of a
finding, with the finding's qualified id, the change's op id, the
evidence text and the actor (the configured owner, or the coordinator by
the owner's delegation, as `tl change --by` records):

`tl change --by <who> --note <reason> --settles <op>:<F> --evidence
<text>`, refused unless the change's patch touches the path the finding
names (its recorded `file`, `:<digits>` removed), so a whitespace change
elsewhere cannot settle it.

A settlement is **in force**, and the finding settled, only when a
usable review on the current line ran on a tree holding the change (R8
rule 4; model property P7: no review, no disposal). Until then the
finding keeps the disposition the rest of the log gives it, and `status`
shows the settlement beside it as "settled by <change>, awaiting a
review". It lapses when the change leaves the line or the current tree
(a back-up over it): the finding again takes the disposition the rest of
the log gives it. A settlement never stands in for a review.

No settlement by correction: under that rule a correction's settlement
would be in force exactly when the finding is already answered-reviewed,
so it could never change a disposition (model case N5). Evidence for a
correction goes in a ruling (`tl ruling add`) or, for a finding the owner
dismisses without a review, in the overrule's note. Revision 3's owner
decision 4 can restore it as a record the account prints.

## What is shown

`status` and `next`: per finding of the set, its qualified id, severity,
disposition with its evidence (correction and review ops, settlement
cause, evidence and actor, ruling), and, for an open or superseded one,
the commands that would dispose of it. `tl account` (dogfood-40b) shows
each correction's answered findings with their dispositions. JSON and
text from one structure.

## Format 6 and compatibility

New events only: `FindingSettled`, `FindingOverruledElsewhere`. Each
classified in `formatNeeded` (`src/domain/log-format.ts:59`); the first
41a event a session appends raises its log to 6, after which 0.3.x
refuses the log (it never misreads it). No key is added to an existing
event. The ledger is a fold over the log and the state directory's
copies and handoffs; nothing else is recorded. A session opened by
0.3.x may use the new commands once the binary is 0.4.0; its log is then
raised. Development builds run only against scratch state directories
until 0.4.0 is released.

## Open for the owner

1. Dropping `settle --by-correction` (revision 3, owner decision 4).
2. The settlement by change requiring the change to touch the finding's
   file (a finding with no `file` cannot be settled by a change; it can
   be answered by a correction or overruled).
3. Whether the coordinator may settle (by delegation) or only the owner.
4. The event name for an overrule of a non-awaited finding.

## Not in 41a

Blocking, the exit, the budget, carried findings, assessment
(scope, proof, urgency) and any change to admission: 41b, after the
model.
