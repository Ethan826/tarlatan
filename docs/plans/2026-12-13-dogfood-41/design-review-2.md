# Dogfood-41 design, revision 2: adversarial review

Reviewed: `docs/plans/2026-12-13-dogfood-41-design.md` (revision 2,
uncommitted), against the code at `9c32155`, revision 1's review
(`design-review.md`) and the research reports beside this file. Read-only;
no tl, claude or codex run.

Code facts this review leans on (each read in the source):

- `overrulable` judges an overrule only while a review that asked for
  changes awaits its handoff, and refuses any other review with
  `ReviewNotAwaited` (`features/command-rules-rulings.ts:45-73`). A stopped
  review is unusable, so `awaitsCorrection` never holds for it and its
  findings can never be overruled.
- A correction may answer only the findings of the review it corrects:
  the findings file's headings are compared byte for byte with that
  review's draft headings (`features/findings-file-judged.ts:92-101`,
  `program/findings-file.ts:118-130`).
- The log holds only the copy's digest (`HandoffApproved.findingsSha256`,
  `domain/session-events.ts:66-80`). The headings are in the state file
  `<sessionId>.<reviewOpId>.<sha256>.findings.md`. A stopped review's
  findings are only in its handoff (`features/stopped-review-fact.ts`).
- `closeRules(Finished)` is `stateIs(awaitsClose)`, `closeGate`,
  `closeChecked`, `attest`, `headOnBase`, `onAcceptedTree` and
  `inState(awaitsClose, onCurrentTree)` (`command-rules-review.ts:119-131`).
  `standingGateOf` uses `isGateReview`, which counts the first review
  (`standing-gate.ts:32-60`).
- `tl change` needs only "something changed" (`command-rules-matrix.ts:115-124`).
  Its `ChangeRecorded` has an `opId` and a `by`, but sits on no line:
  changes have no parent and are never superseded
  (`features/session-line.ts`, `accepted-set.ts`).
- Every unusable review outcome may hold the stop marker (R8,
  `review-stopped.ts:30-37`). A review the reviewer stopped is recorded
  `Unclassified`, `Crashed`, `RateLimited` or `MaxTurns`, never as
  "stopped".

## Revision 1's findings

| # | Status | Why |
|---|---|---|
| B1 latest gate judged alone | **fixed** | Condition 2 reads every review. Counterexample 4 (exit on a superseded gate) is closed by condition 1. |
| B2 `awaitsClose` vs the exit; settlement and dogfood-39 | **partly** | The exit is named as its own path, but `Finished` is still not written out in full (N1). The dogfood-39/40a claim is still false: condition 1 forbids closing over any correction (N5). |
| B3 back-up trap | **not fixed** | The trap runs through the normal close, which is unchanged, and G2's majors become "superseded, does not block" (N1, N3). |
| B4 two gate definitions; budget evasion | **partly** | The budget and the exit now use D1, and departures are charged. `standingGateOf`, `gateOwed` and `nextReview` still use `isGateReview`, the first review included (N12). Under a plain policy the budget now refuses between reviews (N8). |
| B5 settlement unbound, outlives back-up | **partly** | By-correction is bound to the copy and the current line, by-change needs evidence, and the actor is recorded. By-change is still bound to nothing. A superseded change is undefined, and which reviews' findings may be named is unstated (N4). |
| B6 omitted fields loosen; decode can lose a review | **fixed** in rule | Not stated now blocks, and nothing makes a review malformed. The lenient second pass and the handling of non-string values are still left to the implementer (N16). |
| B7 "blocks" undefined | **partly** | It is now one predicate, but the design does not say whether the normal close reads it (N1). |
| B8 `assess` without a ruling | **partly** | A ruling is now required and both values are kept. The coordinator can still use it on any finding of any review, and its event and ruling count are unspecified (N6). |
| I1 stopped gate never charged | **partly** | It is charged now, but "stopped" is not in the log and overlaps max turns and rate limit (N9). |
| I2 no slot default | **moot** | `ReviewSlotted` was dropped. |
| I3 path after the budget | **partly** | Grant and `--without-gate` are named. `next`'s menu is not, and the plain-policy dead end is new (N8). |
| I4 "first gate" ambiguous | **fixed** | "Not the first usable review, over every line." The evidence, though, modelled the exit from G2 (N15). |
| I5 actors | **partly** | Grants and settlements carry an actor. Nothing says the owner-only rules are unenforced, and assessment's actor is unspecified (N17). |
| I6 wrong gate: overrule, not back-up | **fixed** | Stated. |
| I7 legacy sessions; 41a/41b builds | **fixed** | `LegacySession`; scratch state directories until 0.4.0. |
| I8 shared findings format | **partly** | Task reviews are excluded, but that forks `findingsBlockFormat`, which amends dogfood-17 ruling 4, and the design does not say so (N16). |
| I9 carried findings lost at next open | **not fixed** (deferred) | "Not in this slice". It is still work loss on a delay. |
| I10 earlier non-gate majors | **fixed**, but… | Condition 2 now sees them, and they can no longer be disposed of (N2). |
| I11 brief defines severities | **not addressed** | The claim is gone, but no brief change is written. Reviewers are not told that only `minor` is non-blocking, or asked for the three fields (N16). |
| I12 evidence misquoted | **mostly fixed** | Residue in N15. |

## New findings, most severe first

### N1. The close rule is still not written, and both readings of it break. The back-up trap is not closed. BLOCKING

**Claims attacked.** "A new close-only admission path that leaves every
other command's rules as they are." "Everything below is a predicate over
this set." "Blocks close" (the table). "The exit above closes [the trap]."

Today's `Finished` path (`awaitsClose`, the standing gate, the accepted
set) survives unchanged. The design never says whether condition 2 (no
blocking finding in the set) also applies to it.

- **Reading (a): the normal path does not read the set.** The trap, as the
  design states it, still closes: G1 has minors only; C; B; G2 has majors;
  `back-up G1`; overrule G1's minors; G1 passes. `standingGateOf` is
  unchanged, so it seats G1, and `close --finished` goes through the
  **normal** path. The exit's "launched after the last restore" never
  runs. I10 also reopens: a between review's major left out of the
  findings file is never examined on the normal path.
- **Reading (b): condition 2 applies to every `--finished`.** Then N2:
  blocking findings that nothing can dispose of hold the session shut for
  good.

The trap section's claim is false under (a). Under (b) it is false too,
by N3: after the back-up, G1 does not stand, a new gate G3 runs on G1's
tree, and if G3 does not find G2's majors again, they are "superseded,
does not block" and the session closes over them.

**Smallest fix.** Write `Finished` out:
`(normal ∨ exit) ∧ ¬∃ blocking finding ∧ checks`. Give the normal path's
standing gate condition 1's restore rule, or drop that rule in favour of
N3's fix. Say what `--without-gate` reads.

### N2. A blocking finding of any review but the awaited one can never be disposed of, so the session never closes. BLOCKING

**Counterexample.** Default policy, reading (b) of N1:

1. B1 (between) asks for changes: F1 major, F2 major.
2. The owner's findings file for C1 holds F2 only. F1 is judged wrong,
   or forgotten.
3. C1, B2, G passes.

Now B1:F1 is **open**, because C1's copy has no section for it, and it
blocks. Each way out fails:

- **Overrule:** B1 is not awaited, so the overrule is refused
  `ReviewNotAwaited`.
- **Answer:** no later correction can answer it, because the contract
  binds each correction to its own review's headings.
- **Settle by correction:** refused, since no correction answered it.
- **`assess --unproven`:** that is 41b, so it does not exist in 41a.

The same holds for every finding of a **stopped** review. It is never
overrulable, at any time, because `awaitsCorrection` needs
`ChangesRequested`. If the owner judges a stopped review's major wrong
and leaves it out of the correction file, nothing can dispose of it.
The only remaining exits are the N4 loophole (a dummy change with
`--settles`), `--unconverged` at the limit, or abandoning the session.

**Why it matters.** The loop must stop, and it must not be made to stop
by a loophole.

**Smallest fix.** Let `overrule` name any finding of the set that is open
or answered-unreviewed, on any line and from stopped reviews too, with
its ruling, as revision 1's B3 fix proposed. Overrule stays the one
dismissal. Then N4 and N6 need no dismissal powers of their own.

### N3. "Superseded, does not block" loses findings after every back-up, and they are not carried. BLOCKING

**Counterexamples.**

1. *The trap with one more gate.* G1 has a minor; C; B; G2 has majors M1
   and M2 in code G1's tree already had; `back-up G1`. G3 runs on G1's
   tree, finds only a minor, and the exit closes. M1 and M2 are
   superseded. They do not block, and they are not carried:
   `FindingsCarried` takes only open findings. After the next open no
   status shows them.
2. *The usual recovery from a bad stop.* A stopped Codex gate reports a
   blocker in its handoff. The owner backs up to before it and reruns.
   The rerun is usable and does not repeat the blocker, which is now
   superseded and dropped.
3. *A correction that went wrong.* G1 asks for changes with F1; C1 answers
   F1; B1 reports N1, a major in code outside C1's diff; `back-up G1`. N1
   is superseded and dropped, though the code still holds it.

The back-up is the owner's tool for undoing a bad **step**. It was never
meant as a ruling that the step's findings were wrong. The design itself
says to overrule a wrong gate, not to back up over it (I6).

**Smallest fix.** A superseded finding keeps its own blocking predicate,
and is disposed of by overrule (N2's widening), by settlement, or by an
explicit "re-reported as `<op>:<F>`" link. At minimum, carry superseded
blocking findings at close as "superseded, never disposed". Then
condition 1's restore rule becomes unnecessary (see N10).

### N4. A settlement by change settles any finding: an agent-only overrule. BLOCKING

**Counterexample.**

1. G asks for changes: F1 major.
2. The coordinator logs a one-character whitespace change:
   `tl change --settles G:F1 --evidence "fixed"`.
   `somethingChanged` is satisfied. Nothing compares the change's paths or
   patch with F1's `file`, and no owner act is needed.
3. F1 is settled, at the top of the precedence below overrule.

Under N2 this is also the only way to clear a stuck finding, so it will
be used that way. A second gap: "lapses when its cause is superseded" has
no meaning for a change, because changes sit on no line and no back-up
supersedes one. After `back-up` to before the change, the restored tree
no longer holds the fix, and the settlement still stands.

A smaller point: a by-change settlement of the **awaited** review's
finding does not move the schedule. `reviewPasses`, `awaitsReReview` and
`nextReview` read overrules only. The session still owes a correction of
a finding already fixed by hand.

**Smallest fix.**

- Require the change's paths to include F's `file` when F names one.
  Otherwise, or for a file-less finding, require the owner's actor.
- Define "cause holds" for a change: its `to` is the current tree or is
  reached from the current line's reviewed tree in the accepted set. A
  settlement that lapses is shown as lapsed.
- Say whether a settlement counts as an overrule for `reviewPasses`, or
  that it does not.

### N5. Settlement by correction is unreachable, so decision 4 and the dogfood-39/40a claim are false. BLOCKING

**Facts.** Condition 1 requires the gate to be launched after the
session's last usable correction. The normal path needs a review that
passes at the position, and a standing gate with no usable correction
after it (`afterLastCorrection`). No admission path accepts a position
at a correction. The case "settled by evidence, closed without a
further review" therefore has no route to `close`.

Every finding a pre-gate correction answered is already
"answered, reviewed" by the gate. So "answered, unreviewed" never
matters to the exit, and `settle --by-correction` changes no outcome.
The sentence "nothing closes over a correction no review saw unless each
blocking finding it answered was settled" describes a path that does not
exist. Dogfood-39 and 40a, which closed with a waiver, would still need
a further gate under this design, charged to the budget.

**Unstated besides.** "Confined to `test/` and `docs/`" does not say:

- which diff it reads: the correction's start and end kept trees, or the
  reviewed tree against the current one;
- whether a rename's old path counts;
- how it applies to targets without those directories (the skills
  repository).

Meanwhile a `test/`-only correction can delete assertions, which is the
very weakening an unreviewed settlement would hide.

**Smallest fix.** Either write the third admission path in full:

- position: a usable correction C after a standing gate;
- every blocking finding C answered is settled;
- C's kept-tree diff, both sides of each rename, lies under the
  configured test and docs prefixes;
- the current tree is C's end tree.

Or drop decision 4 and say that settlement only disposes of findings
fixed before the gate.

### N6. `tl assess --unproven` is a second, coordinator-usable overrule, and the proof field is otherwise inert. BLOCKING

**Facts.** Blocking is: not `minor`, not out of scope or pre-existing,
and not ruled unproven. A stated proof appears nowhere in that
definition. Whether or not the reviewer states a proof, nothing changes
on its own. The only effect runs through `assess --unproven`, which "the
owner **or coordinator**" may run.

The text does not restrict it to findings with no proof stated, to the
awaited review, or to the current line.

**Counterexample.** G2:F1 is a major with a concrete proof. The
coordinator runs `tl assess G2:F1 --unproven --ruling "not reproduced"`.
F1 stops blocking, and the exit closes. No `FindingOverruled` is written,
and it is unclear whether the ruling counter moves. Today the trap needs
the owner's overrule "so no agent can do it alone"; this path needs no
owner.

If the command is instead restricted to findings with no proof stated,
the reviewer's choice to state a proof becomes a shield. That leaves 66%
of majors (findings-evidence.md 4) open to dismissal by the coordinator.

**Smallest fix.** Make `--unproven` an overrule: record `RulingAdded` and
`FindingOverruled`, so it is counted with overrules, and it needs the
owner's actor. Or drop it and let N2's widened overrule serve. Then say
plainly that `proof` is display-only.

### N7. Dispositions are not "derived from the log": they need state files, and a missing one has no defined direction. BLOCKING

**Facts.**

- "Answered" needs the headings of each correction's findings copy, a
  state file named by the digest in `HandoffApproved`.
- The set's stopped-review findings need each unusable review's handoff,
  read at its digest, and the marker judged there.
- The budget's "stopped by the reviewer" needs the same reads (N9).

Features folds are pure. Today Program reads one handoff, the awaited
review's, for `correct` (`stopped-review-fact.ts`). The design needs
every such file, for `next`, `status`, `close` and the budget.

**Counterexample.** A stopped gate's handoff is missing or edited (not at
its digest). Its findings are silently absent from the set, so nothing
blocks. That loses a finding, the owner's top priority. Equally, a
missing findings copy could be read either as "answered" or as "open".

**Smallest fix.** Pick one of these:

- New format-6 events written when the facts are known:
  `FindingsAnswered {correctionOpId, reviewOpId, findingIds}` at the
  correction's batch I, and `StoppedFindingsRecorded {reviewOpId,
  findings}` when the stop is first read. The fold then stays pure.
- Or state the fail-safe direction: an unreadable copy means "not
  answered", and an unreadable unusable-review handoff puts an "unknown
  findings" entry in the set, which blocks.

### N8. Under a plain policy the budget refuses the review owed after every correction. Decision 2's numbers omit those sessions. IMPROVE

**Facts.** Under `plainMap`, every review after the first is the gate
client's, whole, so every one is a gate.

**Counterexample.** Budget 2, plain policy: first review, C1, R2 (gate
1), C2, R3 (gate 2), C3. Now the review that `awaitsReview` owes is a
gate and is refused `GateBudgetSpent`. The position is a corrector, so
neither `awaitsClose` nor `awaitsUnconverged` holds, and
`--without-gate` and `--unconverged` are both unreachable. The only ways
out:

- an owner grant;
- abandoning the session;
- a departure to the non-gate client, which is uncharged, after which the
  gate is owed and refused, and then `--without-gate`.

Decision 2 quotes 10 of 21 **mixed** sessions. The same table gives 41 of
61 all-Codex sessions that reached G2 stopping on budget 2, and 18 on
budget 3. If decision 3's guard is adopted, it needs a Claude since-last
review, which no plain policy ever runs, so the exit never opens there.

**Fix.**

- Say whether the budget applies to plain policies.
- If it does, quote the all-Codex numbers in decision 2 and write the
  dead end into `next`'s menu.
- Phrase the guard in terms of the policy's between review, not
  "Claude", or exempt plain policies from it.

### N9. "Stopped by the reviewer" is not an outcome, and charging is ambiguous at three edges. IMPROVE

- **The marker crosses outcomes.** A review recorded `MaxTurns` or
  `RateLimited` whose handoff holds the marker counts as "stopped". Under
  R8 it is correctable, yet the design says max turns and rate limits
  are not charged. State the precedence.
- **No marker, no charge.** An `Unclassified` review with no marker (for
  example, a malformed block) is not charged. A gate that keeps producing
  malformed blocks can be backed up and rerun forever, with nothing
  charged. Today has the same hole, but the design claims the loop
  stops.
- **A stopped first review is charged.** A stopped first Codex review is
  a gate by the definition: it is not the first *usable* review. So it
  is charged, though it was not refused at launch, because at launch it
  "would be first". Budget 2 then leaves one real gate.

**Fix.** Charge every review by the gate client on the whole tree
launched after a usable review exists, whatever its outcome, except
`Crashed` and `RateLimited` with no marker. Say that a stopped first
review is not charged.

### N10. "Launched after the session's last restore" over-charges, and "restore" is undefined. IMPROVE

**Counterexamples.**

- **A rate limit costs a gate.** G asks for changes, minors only. The
  coordinator starts a correction and it is rate-limited. Unusable steps
  allow only back-up, so `back-up G`. G now predates the last restore and
  no longer stands, and a new gate is charged for a rate limit, which
  the design says is not charged. With the budget spent, the session
  needs a grant.
- **A retry may count as a restore.** If `StepRetried` counts, a retried
  re-review after a minor-only gate unseats the gate the same way.

**Fix.** Name the event: `BackedUp` only. Better, adopt N3's fix (G2's
findings block until disposed of). Then a gate revived by a back-up is
harmless, and the restore clause can go.

### N11. The exit's close is underspecified: tree, checks, position, carriage. IMPROVE

- **"Current tree" is not the accepted set.** A change logged after a
  minor-only gate makes the exit refuse (its tree is not the gate's tree).
  The normal path admits the same change (`onAcceptedTree`). So the
  owner has a reason to overrule the minors in order to reach the looser
  path. Say whether the tree is the observed snapshot or the session's
  current tree, and how logged changes are treated.
- **The other close checks.** The design does not say whether the exit
  keeps `closeChecked` (dogfood-27 ruling 1), `attest`, `headOnBase` and
  the drift rule.
- **Carriage.** `FindingsCarried` is appended only on the exit. Open
  minors from earlier reviews at a normal close, and every open finding
  at `--without-gate`, `--unconverged` and `--abandoned`, are not
  carried.
- **Order in the batch.** `FindingsCarried` must precede `SessionClosed`
  in the batch, because `lineOf` ends the session at `SessionClosed`.
  State it.

### N12. "A gate, defined once" is false: the schedule and the normal close keep `isGateReview`. IMPROVE

**Facts.** `standingGateOf`, `gateOwed` and `nextReview` (rule 3/4) still
seat the first review as a gate. If the default policy's first review
passes, `next` says `NoReviewOwed` and the normal close admits it, while
the design's definition says there is no gate. If condition 1's restore
rule is not applied to `standingGateOf`, then after a back-up `next`
says "close" and the exit refuses.

**Fix.** Either say that the schedule and the normal close keep
`isGateReview`, and why, or change them, and list what `next` prints in
each state.

### N13. "Answered, reviewed" does not require the later review to be on the current line. IMPROVE

**Counterexample.** C answers F1. B, which ran after C, re-reports the
defect as B:N1. `back-up C` supersedes B. Now F1 is "answered,
reviewed", because B ran on a tree after C, and B:N1 is superseded. The
defect is disposed of twice, with no finding open.

**Fix.** Count only a usable review on the current line. Since-last
scope is acceptable only because the exit also needs a whole gate after
the last correction; say so.

### N14. Decision 3's guard is ill-formed. IMPROVE

- It names "Claude since-last", not the policy's between review.
- It is undefined in a session with no correction.
- It can never be met under a plain policy (N8).

### N15. The evidence models a different exit. IMPROVE

- The evidence's minor exit starts at **G2** ("G2 minor exit" for
  semver-gate and lint-lift, though G1 was minor-only, semver-gate `G1:cx
  m6`). Revision 2's exit opens at the first D1 gate. Decisions 2 and 3
  quote stops and skipped majors for the G2 rule.
- Decision 1 says that of the 9 low labels "one of them" is `moderate`.
  The evidence counts 3 `moderate` findings, all in one review
  (dogfood-6e, gate 1).

### N16. Reading the assessment, and the briefs, left to the implementer. IMPROVE

- **The second pass.** It is not stated that the three fields are read in
  a second, lenient pass after the strict `Findings` decode. `Finding`'s
  struct ignores excess keys, so it is safe today, but say it.
- **Non-string values.** Nothing says how a value such as `"proof": {…}`,
  `null` or a number is "recorded as given". `FindingsAssessed` needs a
  raw JSON-text field.
- **Stopped reviews.** Nothing says whether stopped reviews get
  `FindingsAssessed`.
- **The briefs.** The session brief must ask for `scope`, `proof` and
  `urgency`, and say that every label but `minor` blocks. Today it says
  "every value is a non-empty string", which invites `"proof": "n/a"`.
  The task brief must not ask, which forks the shared
  `findingsBlockFormat` and amends dogfood-17 ruling 4. Brief goldens
  change too.

### N17. Smaller gaps. IMPROVE

- **Precedence.** "Carried" is not in the precedence list, so the list is
  not total as written.
- **Legacy policy.** "Under a plain or legacy policy … the same rule
  applies" contradicts "a session opened by 0.3.x keeps 0.3.x's rules".
  A session with the legacy policy has no `PolicyRecorded`, so it is a
  0.3.x session.
- **Actors.** `GatesGranted`, `FindingSettled` and assessment rulings
  take their actor by flag, unverified, as `RoundsGranted` does. Say
  that the owner-only rules are practice, not enforced. As written, the
  coordinator can grant itself gates without limit.
- **Legacy sessions under 0.4.0.** Nothing says whether 0.4.0 appends
  `FindingsAssessed` in a legacy session, which would raise its log
  mid-session, or whether `next` prints the set there.

### N18. Still to invent. IMPROVE

- **The recurrence prompt.** "Two rare words": rare against what corpus,
  how tokenized, and which file match (path equality? the `file` key
  only?).
- **The ruling notice.** "About ten" is not a threshold.
- **The menu after `GateBudgetSpent`.** `next`'s menu per policy (I3).
- **Owner decision 5.** Where 41a stops, given that N2 needs an overrule
  change in 41a and `assess` is in 41b.

## Claims verified

- `isGateReview` is the gate client on the whole tree, whatever the
  outcome. Client and scope are recorded (`Intended.client`,
  `ReviewScoped`, absent means whole), so D1 needs no new event
  (`standing-gate.ts:21-38`).
- `ChangeRecorded` carries `opId` and `by: ChangeAuthor`, so a settlement
  can cite its change (`change-events.ts:117-130`).
- `Finding` is a plain `Schema.Struct`, and extra keys in a block do not
  fail the strict decode (`domain/findings.ts:19-24`). New fields read
  beside it cannot make a review malformed.
- A non-legacy session's corrections all use the dogfood-40a contract.
  Sessions opened before 0.4.0 keep 0.3.x's rules, so the free-form
  copies from before 0.3.11 never reach the "answered" test.
- New events, with no new key on an old one, raise the log to 6, and
  0.3.x then refuses the whole log, so it never misreads one
  (`formatNeeded` is an exhaustive `Match.valueTags`,
  `log-format.ts:61-69`).
- Within one line, "answered" implies "not superseded": a correction's
  parent is the review it answers, so the precedence of "answered" over
  "superseded" never conflicts.
- Out-of-set labels in session findings: 16 of 1,510, in 9 of 523
  reviews. All labels in the data are already lowercase.
- Numbers checked against the evidence:
  - semver-gate: 5 corrections, 11 reviews, minors only after the first
    review;
  - exact-and-total: 18 rulings, 4 D1 gates;
  - fourth-out T01: 38 rulings, 23 of them the session's own, 7 grants;
  - mixed sessions: budget 2 stops 10 of 21, budget 3 stops 5.
- Stopped-review findings are correctable after a stop
  (`command-rules-correct.ts:35-53`) and answerable from the handoff at
  its digest (`answerableFindings`).
