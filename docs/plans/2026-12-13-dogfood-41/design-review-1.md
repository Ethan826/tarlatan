# Dogfood-41 design: adversarial review

Reviewed: `docs/plans/2026-12-13-dogfood-41-design.md` (draft, uncommitted),
against the code at `9c32155` and the three research reports beside this
file. Read-only; no tl, claude or codex run. Findings first, most severe
first.

## Findings

### B1. The minor exit judges the latest gate alone, so it closes over later reviews and over a backed-up tree. BLOCKING

**Rule attacked.** Section 5: "a gate whose open findings are all minor
lets `close --finished` through ... the exit judges the latest gate on any
line."

**Counterexamples** (default policy; G = review slotted `gate`):

1. *Re-review after an overrule.* G2 asks for changes with F1 major and
   F2 minor. The owner overrules F1, so the re-review is allowed
   (`awaitsReReview`, `session-phases.ts:164-168`). It is scheduled as a
   between review (Claude, since-last; inventory 3.4 #19), slotted
   "re-review", so it is not a gate. It finds a new major N1. Today
   `close --finished` is refused, because `awaitsClose` judges the
   re-review. Under the exit, the latest gate is still G2, its only open
   finding is minor, and the close goes through over N1.
2. *Full overrule of a standing gate, then a re-review.* G2's findings are
   all overruled, so G2 stands. The optional re-review is scheduled as
   Codex whole (`review-schedule.ts:61-64`) but slotted "re-review". It
   returns majors. G2 has no open finding, so it is vacuously "all
   minor", and the exit closes over the re-review's majors.
3. *Correction, then a between review.* G2 is minor-only, then correct,
   then B finds a major. The latest gate is still G2 and still minor-only.
   Whether the exit applies here is not stated (see B2). If it does, the
   close skips B's major.
4. *Back-up below the exit gate.* G1 has majors. Then C, B, and G2, which
   is minor-only. Then `back-up G1`, which puts the tree back to G1's,
   with G1's majors open and awaited again. "Latest gate on any line" is
   the superseded G2, which is minor-only, so the exit admits a close on
   G1's tree with G1's majors open. This is the reverse of the B8 trap
   the sentence was meant to stop.

**Why it matters.** Each of these closes with a major on record and never
disposed of. The owner rules that missing evidence must never loosen the
loop.

**Smallest fix.** Admit the exit only if all of the following hold:

- (a) the latest usable counted gate on any line is on the current line;
- (b) no usable review after it on the current line has a blocking
  finding still open;
- (c) any usable correction after it on the current line meets the
  rule B2 sets.

Otherwise the exit is refused with its own refusal, which names the
review that holds the open finding.

### B2. "awaitsClose unchanged" contradicts the close rules, and "settlement answers dogfood-39" needs a close over an unreviewed tree. BLOCKING

**Claims attacked.**

- Section 5: `awaitsClose` is unchanged and the exit is close-only.
- Section 6: settlement "answers dogfood-39 and 40a, where a fix settled
  by evidence still needed a review before close."

**Facts.** `closeRules` for `Finished` opens with `stateIs(awaitsClose)`,
then `onAcceptedTree` (`command-rules-review.ts:119-131`).

- `awaitsClose` needs the attempt at the position to be a review that
  passes (`session-phases.ts:131-134`).
- The accepted set is the reviewed tree plus the changes reached from it
  (`accepted-set.ts:27-35`). The reviewed point is the last review at or
  before the position (`session-line-reviewed.ts:33-44`).

**Counterexamples.**

1. G2 asks for changes, every finding minor and none overruled. At G2's
   own position, `awaitsClose` is false (a CR review that does not pass),
   so the close is refused by its first rule. The exit cannot work unless
   that rule changes. The design never says how.
2. dogfood-39's case: G1 has two minors, one overruled and one corrected
   by C. Then `tl settle G1:F1 --by-correction C --evidence ...`. The
   position is C, a corrector, so `awaitsClose` is false. C's tree is not
   in the accepted set, because no review has seen it. Two readings are
   possible:
   - Settlement changes nothing, and a review is still needed. Then the
     section 6 claim is false.
   - The exit drops both `awaitsClose` and the accepted-set rule. Then
     the session closes over a correction no one reviewed, and that
     correction may have changed any file. This undoes dogfood-25 ruling 1
     and the "every changed file explainable" goal, and the design does
     not say so.

**Smallest fix.** Write the close rule out in full:
`Finished = (awaitsClose ∧ gate rule) ∨ exit`. Then state:

- the exit's admissible positions (the gate itself, or a passing review
  after it);
- whether a usable correction after the exit gate can be closed over.

The fail-safe answer: only when a since-last review of that correction
passes. That is owner decision 3's guard, made mandatory whenever a
correction follows the gate. Then restate what settlement buys: it
removes the need for a further gate, not for any review.

### B3. The B8 back-up trap survives through the standing gate, which the design leaves unchanged. BLOCKING

**Rule attacked.** Section 5: "A back-up to an older gate does not revive
it as an exit (fact 3)."

**Counterexample.** Every command below is accepted today, and the design
changes none of them. Its fact 3 states this very sequence.

1. G1 asks for changes, minors only.
2. C, then B passes, then G2 asks for changes with majors.
3. `back-up G1`. G1 is awaited again.
4. The minors of G1 are overruled, so G1 passes.
5. `standingGateOf` seats G1 (`standing-gate.ts:48-60`).
6. `close --finished` is admitted through the normal path, not the exit.

G2's majors are off the line. They cannot be overruled
(`ReviewNotAwaited`), settled (see B5), or carried. They may describe
code G1's tree already had.

**Smallest fix.** `close --finished`, by any route, is refused while a
usable counted gate later than the standing one, on any line, has a
blocking finding that is neither overruled nor settled. Allow `overrule`
and `settle` to name the findings of a superseded review, recorded as
what they are. Alternatively, list them as "never disposed" at close and
in the account (design-review-1 B8 fix).

### B4. Two definitions of "gate" again: the budget can be evaded, and it does nothing under a plain policy. BLOCKING

**Rule attacked.** Section 1 defines "gate" as a review slotted `gate`
that finished usable. Standing gate, `gateOwed` and close still use
`isGateReview`: the gate client on the whole tree
(`standing-gate.ts:32-38`).

**Counterexamples.**

1. *Departure evasion.* The budget is spent and C has just run, so a
   between review is owed. `tl review --client codex --scope whole
   --reason "..."` is a departure, slotted `departure`. It is not refused
   with `GateBudgetSpent` and not charged. Yet it is a gate by
   `isGateReview`, so if it passes it stands and the session closes. A
   coordinator's `--reason` buys what section 4 reserves for an owner
   grant.
2. *Re-review after a full overrule.* This is Codex whole on the same
   tree, slotted "re-review". It is uncharged and can stand.
3. *Plain or legacy policy* (`reviewer: codex`, `plainMap`,
   `client-policy.ts:73-100`). Every review is `isGateReview`. A passing
   between review stands at once, so `nextReview` rule 4 (`gateOwed`)
   never fires (`next-review.ts:71-74`). No review is ever slotted
   `gate`. The budget is never charged, and the exit is never available.
   The loop under a supported policy has no stop. The 75 all-Codex
   sessions in the evidence ran this schedule.
4. *A recurring "first".* After `back-up` to the open, or after a stopped
   first review is corrected, `nextReview` gives `first` again (facts 2
   and 3.7 #34). This is a Codex whole review, uncharged. If it passes,
   it stands and closes the session.
5. *The evidence measured something else.* Its D1 is "a usable Codex
   whole review that is not the session's first usable review"
   (findings-evidence.md, Definitions). That is not the slot count. D1
   includes re-reviews, departures to Codex whole, and every all-Codex
   between review. The budget-2/budget-3 numbers in owner decision 2 are
   for D1, not for the rule the design writes.

**Smallest fix.** Count D1: a usable review that is `isGateReview` under
the session's policy and is not the session's first usable review. Count
it over all lines, withdrawn attempts excluded. Record `ReviewSlotted`
for display and audit only. Refuse any launch that would be counted
while the budget is spent, departures included, unless a grant covers
it. One definition then serves the budget, the exit and the evidence.

### B5. A settlement is not bound to what it claims, and it outlives a back-up. BLOCKING

**Rule attacked.** Section 6: `tl settle <op>:<F> --by-correction <opId>
--evidence <text>` and `tl change --settles <op>:<F>`.

**Counterexamples.**

1. *A correction that never touched F.* G2 has F1 major and F2 minor. The
   findings file for C holds only F2's section, because the owner deleted
   F1 (dogfood-40a contract). Then `tl settle G2:F1 --by-correction C
   --evidence "check passes"` is accepted. Nothing in the design ties F
   to C's answered set. That set exists: the findings copy at
   `HandoffApproved.findingsSha256`, whose headings are byte-exact
   (`findings.ts` `findingHeading`). F1 stops blocking the exit.
2. *A correction backed up over.* C fixes G2:F1 and is settled. C turns
   out wrong, so the owner runs `back-up G2`. C is superseded, and the
   tree is G2's again with F1 unfixed. `FindingSettled` still stands, the
   exit sees F1 as settled, and the close goes through on the unfixed
   tree.
3. *A change backed up over.* The same happens with
   `change --settles G2:F1`: after a back-up the change's `to` is no
   longer the current tree, or reachable from it, but the settlement
   stays.
4. *An unevidenced change.* `change --settles` needs no evidence, though
   `--by-correction` does. After the final gate, any major can be cleared
   by a hand-made change that no review or evidence covers. With B2's
   reading, the session then closes. That is a budget bypass: settle
   every major by change and close.
5. *Which findings can be named.* The design does not say:
   - whether `<op>:<F>` may name a stopped review's finding (not in the
     log; fact 5) or a superseded review's finding;
   - what a finding that is both overruled and settled shows;
   - who settled it.

**Why it matters.** Settlement is a disposition the account (dogfood-40b)
will show as "fixed". A settlement that is false, or stale after a
back-up, makes the explanation of a changed file false.

**Smallest fix.**

- *By correction.* Refuse unless F's heading is in C's findings copy,
  verified by its digest, and C is a usable correction after F's review
  on F's line.
- *Either kind.* The fold treats a settlement as in force only while its
  cause holds: the correction on the current line, or the change's `to`
  equal to or reachable from the current tree's accepted path. A back-up
  revokes it. Show revoked settlements as revoked, never drop them.
- *By change.* Require `--evidence`, as the correction case does.
- *Recording.* Record `by` (owner or coordinator, the `ChangeAuthor`
  vocabulary). State which review kinds may be named.

### B6. Section 7 lets an omitted field loosen the loop, and new reviewer fields can lose a paid review. BLOCKING

**Rules attacked.**

- "Only a finding that is not `minor`, `in-scope` and has proof blocks."
- "proof: ... as text, or absent."
- "A reviewer that omits the fields gives a finding that blocks as
  today."

**Contradiction.** A major with no `proof` key is "absent proof", so by
the first rule it does not block. By the last sentence it blocks. An
omitted key and a stated "absent" are the same JSON. The rule an
implementer can actually write makes omission loosen the loop. That is
the direction the owner forbids. The evidence makes this the common case:
66% of majors carry no strict proof signal (findings-evidence.md 4).

**Decode hazard.** `decodeFindingsBlock` decodes through `Findings`
(`format/findings.ts:91-92`). Each value must be a non-empty string, and
the brief says so (`brief-instructions.ts:90-105`). Two shortcuts lose
the whole review:

- adding the new keys to `Finding`;
- decoding them strictly in the same pass (`Schema.Literals` for scope or
  urgency, non-empty for proof).

Then `"scope": "partly"`, `"proof": ""` or `"urgency": "high"` becomes
`MalformedFindings`, the review becomes `Unclassified`, and its findings
are lost. The format report (D1 row, 6.2) warns about this, and the work
loss rule puts it first. The design records the fields in
`FindingsAssessed` but never says how they are read from the block.

**Smallest fix.**

- Give each field three states: omitted, malformed or out of set *blocks*
  and is flagged. Only an explicit `"proof": "none"`, or `"scope"` of
  `pre-existing` or `out-of-scope`, loosens.
- Read the three fields in a second, lenient pass that runs only after
  the existing strict `Findings` decode has succeeded. That pass never
  fails the block. It records the raw text, then the parsed value or
  "unreadable".
- State that `FindingsRecorded` and the reviewer's block schema stay
  byte-identical.

### B7. "Blocks" has no definition: sections 3, 5 and 7 give three exit predicates. BLOCKING

**Contradiction.**

- Section 3: "A finding blocks unless its severity is exactly `minor`."
- Section 5: the exit needs a gate "whose open findings are all minor".
- Section 7: a finding blocks only if it is not minor, in scope and
  proven.
- Section 6: a settled finding "no longer blocks the exit or the budget".
  A finding cannot block a count of gates.

**Counterexample.** G2 holds one `blocker` labeled `out-of-scope`, with
proof. Section 3 says it blocks. Section 5 says it is not minor, so the
exit is refused. Section 7 says it blocks nothing in the slice. Section
3's owner ruling (an out-of-set label blocks) and section 7 disagree on
this finding.

The design also does not say whether "blocking" reaches anything besides
the exit. Can a non-blocking major still keep the normal close shut
(`reviewPasses` needs every finding overruled)? Does it still trigger
`correct`? Does `--unconverged` (`awaitsUnconverged`) look at it?

**Smallest fix.** Define one predicate,
`blocks(f) = open(f) ∧ ¬minorExact(f) ∧ scope(f) ≠ out ∧ proof(f) ≠ explicit-none`,
with B6's three states, where `open` means neither overruled nor settled
(B5's in-force sense). List every rule that reads it: the exit only. Say
that the normal close and the correction rules do not read it.

### B8. `tl assess` is an overrule without a ruling. BLOCKING

**Rule attacked.** "The owner or the coordinator may correct a reviewer's
judgment with `tl assess <op>:<F> ...` ... the latest winning."

**Counterexample.** G2:F1 is a major, in scope, with proof. The
coordinator runs `tl assess G2:F1 --scope pre-existing`. F1 stops
blocking. No `RulingAdded` or `FindingOverruled` is recorded, the
ruling-count signal (section 8) does not move, and the account shows a
reviewer's finding the reviewer never judged that way. One event type
holds both the reviewer's statement and the override. "Latest wins"
erases which was which in every reader that folds.

**Smallest fix.**

- Give `FindingsAssessed` a `by` (reviewer, owner or coordinator) and a
  required note when `by` is not the reviewer.
- Any assessment that turns a blocking finding non-blocking also appends
  a `RulingAdded`, or is counted with overrules in `next` and `status`.
- Readers show both the reviewer's value and the latest override.

### I1. A stopped gate is never charged. IMPROVE

The design charges only gates that finished usable. A Codex gate that
stops itself (`Review incomplete:` with findings in its handoff) is
unusable. Its findings can still be corrected
(`command-rules-correct.ts:35-53`), and after the correction the gate is
owed again. A reviewer that stops every round therefore runs gates
forever, and the budget never fires.

**Fix.** Charge a stopped review in a counted slot, the same as a usable
one. Keep crashed and rate-limited reviews uncharged.

### I2. No default for a 0.4.0 session review with no `ReviewSlotted`. IMPROVE

A hand log, or a launch path that forgets the event, gives a usable
review with no slot. The design does not say how to treat it.

**Fix.** Default by direction:

- for the budget, count it if `isGateReview`;
- for the exit, it is never an exit gate.

Add a fold test that would fail if the default were reversed.

### I3. The path after the budget is spent is still unspecified (design-review-1 I4). IMPROVE

After `GateBudgetSpent`, a correction (rounds permitting) leads to a
passing between review, then `gateOwed`. From there the design does not
say whether `close --finished --without-gate --note` is the intended
close or an evasion of the owner grant. It also does not say what `next`
offers.

**Fix.** State the menu: grant, waive, unconverged, abandon. Say which
are owner-only by practice, and what `next` prints.

### I4. "After the session's first gate" is ambiguous. IMPROVE

The text allows two readings:

- the first gate itself can be the exit;
- the exit starts at the second gate.

The evidence modeled the second reading: every exit stop is "G2 minor
exit", even where G1 was minor-only, as in lint-lift and semver-gate.
The design also does not say whether "first gate" counts across lines,
for example after a back-up past it.

**Fix.** Write "the second counted gate of the session or later, counted
over all lines".

### I5. No actor is recorded on grants, settlements or assessments. IMPROVE

The design says "the owner grants" and "the owner or the coordinator may
correct", but `tl` cannot tell who ran a command, and `RoundsGranted`
holds no actor.

**Fix.** Give `GatesGranted`, `FindingSettled` and `FindingsAssessed` a
`by: ChangeAuthor`, stated by flag. Do not present the owner-only rules
as enforced.

### I6. "A back-up never refunds a gate" charges an owner who undoes a wrong review. IMPROVE

The design does not say how to undo a gate that was itself wrong, for
example a hallucinated finding. A back-up to its parent, then a rerun,
charges two gates for one review.

**Fix.** Say that a wrong gate is answered by overruling its findings,
not by a back-up. Say that a grant is the owner's remedy when a back-up
was the right call.

### I7. A session opened under 0.3.x, and builds between 41a and 41b. IMPROVE

*Legacy sessions.* "Keeps 0.3.x's rules" does not say whether `tl
settle`, `gates grant`, `assess` and `change --settles` are refused or
recorded without effect in such a session. Its first 0.4.0 review
launch writes `ReviewSlotted`, which raises the target's log to 6 in the
middle of the session. That is the right outcome, but the upgrade note
should say so.

*41a and 41b builds.* Owner decision 4 builds the slice in two sessions.
Suppose a 41a build writes format 6 to a live target log and 41b then
changes the shape of a 41a event. The 41a build would silently drop the
new key (format-raise.md 6.2). Dogfood-25 ruling 16's excuse does not
apply, because 0.3.x is released.

**Fix.** Freeze every format-6 event shape in 41a, or keep 41a builds off
live logs.

### I8. Task reviews share the findings format. IMPROVE

The review brief and the task-review brief both end with
`findingsBlockFormat` (`brief-instructions.ts:80-88`, dogfood-17 owner
ruling 4). Adding the fields there, or the major and minor definitions,
asks task reviewers for fields that nothing records. `FindingsAssessed`
is keyed to a session, and task review is outside this slice. Task
reviews are also where out-of-set labels are frequent (8.6%).

**Fix.** Either fork the format, which amends ruling 4, or define what a
task review records for these fields.

### I9. Carried minors and urgent out-of-scope findings disappear at the next open (design-review-1 B8, counterexample 3). IMPROVE

"Listed by `status` and `tl account` from the log": `status` stops
showing a closed session once the next one opens. Urgent findings marked
"open its own fix" have no record that the fix was opened. Both are
discarded on a delay, which the work-loss rule ranks first.

**Fix.** Add a durable carried-findings reader across closed sessions
(design-review-1's `tl carried`), and include urgent out-of-scope
findings in it.

### I10. Majors from earlier non-gate reviews are never examined by the exit (design-review-1 B8, counterexample 1). IMPROVE

A between review finds M (major). The owner deletes it from the findings
file. Later gates do not find it again, and the exit closes. M was never
overruled, settled or carried. The normal path has the same hole today,
so this is not a regression, but the exit was meant to close the hole.

**Fix.** At close, list every finding of every usable review in the
session that is not overruled, settled or carried, as "never disposed".

### I11. "The brief defines major ... and minor" is false as written. IMPROVE

Today the brief has no definitions. Its only use of a severity is the
example `"severity": "major"` (`brief-instructions.ts:100`). Write it as
a change the design makes. Because the format is shared (I8), it also
changes the task-review brief and the brief goldens.

### I12. Evidence misquoted. IMPROVE

Checked against `findings-evidence.md`'s generated tables:

| Design says | Evidence says |
|---|---|
| "`nit`, `low`, `info`, `moderate` ... (9 findings, none at a gate)" | The count of 9 is right, but `moderate:3` is in dogfood-6e at **gate 1** (labels table). It changes no stop because a major is present. |
| "two sessions held 23 and 24 copies before their first gate" | 23 and 24 are **all rulings** at the launch of gate 1 (fourth-out T01, de-20). The copies are at most 15 and 19 (`38 (15)`, `36 (19)` in the per-session table). The evidence's own prose (line ~466) has the same error. |
| fourth-out T01 "29 rulings, six grants" | 38 rulings, 23 of them session rulings, and 7 grants (`7 (7)`) |
| exact-and-total "14 rulings, seven gates with new findings" | 18 rulings, 10 of them session rulings. D1 gates: 4, D2: 5. "Seven" counts reviews with findings, not gates. |
| semver-gate "six gates" | 6 is the D2 count, which the design rejects. D1 gives 5. |
| "No other minor-only gate in the data was followed by a kept major" | False: waxwing-8 (all-Codex), with a G2 minor exit followed by `2/1/1`, one major not overruled. |
| "budget 2 would have stopped 19 of 36" | The figure is for minor exit plus budget 2 under D2, not for the budget alone. |
| "budget 3 ... loses none of the majors later corrected" | True only if dogfood-27's three are charged to the exit. They also lie past the budget-3 stop ("also past the budget-3 stop: yes"). |
| The budget figures in general | They are D1 counts, not slot counts (B4.5). |

## Claims verified true

- Fact 1: `isGateReview` is the gate client on the whole tree, with the
  outcome not judged (`standing-gate.ts:32-38`). The first review under
  the default policy is a gate review.
- Fact 2: "first" means no usable review on the current line
  (`next-review.ts:40-42`).
- Fact 4: `afterLastCorrection` drops every attempt before the last
  usable correction, whether its findings were overruled or not
  (`standing-gate.ts:77-90`).
- Fact 8: the codec decodes with no parse options
  (`project-log-codec.ts:39-43`). `formatNeeded` is an exhaustive
  `Match.valueTags` (`log-format.ts:55-67`). Configuration decoding
  refuses unknown keys (`config-fields.ts:36-47`).
- Fact 3's sequence is admissible today (inventory 3.3 #12-13). The
  design's statement of it is right; its remedy is not (B3).
- The ledger is untouched, keeps its own version, and needs no raise
  (format-raise.md 4). Targets on different releases sharing a ledger
  are therefore unaffected.
- Out-of-set labels: 9 of 523 session reviews (1.7%), 5 of 58 task
  reviews (8.6%). `blocker` and `blocking` are the most severe findings.
- Under D2 with minor exit plus budget 2: 19 of 36 sessions stop early,
  skipping 41 majors, 29 of them not overruled.
- Budget 2 stops on blocking findings in 10 of the 21 mixed sessions that
  reached G2; budget 3 in 5.
- 34% of majors match a strict proof signal. 31 of 33 late majors without
  one carry a concrete counterexample, read by hand.
- Recurrence: 2 of 40a's 3 carriage-return instances found.
- Totals: 116 sessions, 523 usable reviews, 1,510 session findings.
- dogfood-27: G2 was minor-only (`m5 o2`). It was followed by 3 majors
  that were not overruled (Claude between F1, gate 3 F1 and F2) and 2
  overruled majors at gate 4.
- `ClientChosen` is written only for a departure, and a reason with no
  departure is refused (`review-schedule.ts:104-108`; inventory 3.8). A
  grant event is the right record for the budget.
- New events, not new keys, keep 0.3.x from silently dropping data
  (format-raise.md 1.5 probes).
