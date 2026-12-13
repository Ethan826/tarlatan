# Adversarial review: dogfood-40 convergence design (draft of 2026-12-13)

Reviewed: `docs/plans/2026-12-13-dogfood-40-convergence-design.md` against
the adopted design, `our-data.md`, the code at `ab2273c` and the live logs
in every `*-state/log.sqlite`, all opened read-only.

Findings are listed most severe first. B = BLOCKING, I = IMPROVE.

---

## B1. "Gate review" is undefined, and the code's definition counts the first review

**Claim attacked.** Parts 2 and 3 say "after the session's first gate
review" and "at most two gate reviews per session".

**Facts.** `isGateReview` (`src/features/standing-gate.ts:31`) means a
review by `policy.gate` of the whole tree. Under the default policy
(`first: codex`, whole), the session's first review satisfies it. Under a
plain map or the legacy policy (`plainMap`, `legacyPolicy` in
`src/domain/client-policy.ts`), every review satisfies it. Meanwhile
`our-data.md` (line 49) defines a gate as "a Codex whole-tree review
*after the first review*". The draft itself uses both counts:

- semver-gate (`skills-state`, session `mxkqmh2h-vqtfgb`) has six Codex
  whole reviews: the first review `mxkr0leq` plus five gates. The draft
  calls this "6 Codex gates", so it counts the first review.
- dogfood-38 (`mxjtndol-5l90pi`) has four Codex whole reviews: the first
  review `mxjvnw55` plus three gates. The draft calls this "3 Codex gates",
  so it does not count the first review.

**Counterexample.** Take a default-policy session and implement the rules
on `isGateReview`. The first review (Codex, whole) is gate 1. The first
real gate is gate 2. It is "after the first gate review", so a minor-only
first real gate closes the session, which is the case owner ruling 2
excludes. The budget is also spent after a single real gate. Replay
dogfood-38 under that count: gate 1 (`mxjwh3kh`, three minors) spends the
budget, and gate 2 (`mxjyz4io`), the gate that found the session's only
late major, needs the owner's `--reason`. Under a plain `codex` map the
second review of the session already spends the budget and opens the
severity exit. That breaks "no change to the first review or the first
gate".

The draft's semver-gate sentence ("its third gate would have needed the
owner's reason") holds only if the first review counts. Its own
dogfood-38 sentence holds only if it does not.

**Why it matters.** Both stopping rules depend on this count. Get it
wrong and the loop either stops before the first real gate or charges the
owner a reason for the gate that finds the major.

**Smallest fix.** Define the term once in the design: a *counted gate* is
a usable review by `policy.gate` on the whole scope that is not the
session's first usable review. State what this means under the plain and
legacy maps. Correct the semver-gate evidence to "a first review and five
gates", and rework the "third gate" sentence.

---

## B2. Strict severity, if placed in the shared schema, makes every existing log unreadable

**Claim attacked.** "No log format change." Part 1 makes any severity
other than `major` or `minor` `MalformedFindings`.

**Facts.** `FindingsRecorded` and `TaskReviewRecorded` both store
`Findings` from `src/domain/findings.ts`, where `severity` is
`nonEmpty`. The live logs already hold other values in recorded events:

- tarlatan-state: `blocker` ×2 and `moderate` ×3 in `FindingsRecorded`;
  `blocker` ×1 and `blocking` ×3 in `TaskReviewRecorded`.
- pinnule-state: `blocker` ×4, `blocking` ×1, `nit` ×1.
- durable-effect-state: `low` ×3, `info` ×1.

**Counterexample.** The obvious one-line implementation narrows
`Finding.severity` to `Schema.Literals(["major", "minor"])`. The next
`tl status` on tarlatan, pinnule or durable-effect then fails to decode
the log. Even with the check kept out of the schema, a session open
across the upgrade (dogfood-39 is open now) can have a recorded gate whose
severities are neither value. The draft does not say whether the severity
exit treats such a gate as minor-only or not.

**Smallest fix.** State that strictness applies only where a reviewer's
block is decoded (`decodeFindingsBlock`, or a check right after it), and
that `Finding` in Domain stays free text so old events decode. For the
exit, require each open finding to be exactly `minor`; any other recorded
value counts as blocking.

---

## B3. Strict severity drops the findings that matter most, and breaks the stopped-review stopgap

**Claim attacked.** "About one review in a hundred would have rerun",
together with "its reply stays in the handoff".

**Facts.**

- The rate is 8 of 427 usable session reviews (1.9%) and 4 of 48 task
  reviews (8.3%), not one in a hundred.
- The out-of-set findings are the most severe in the data:
  - "`npm run test` (1296/1299) … fail" (pinnule);
  - "Owner ruling R4 … is not implemented" (pinnule);
  - "calls foundNode before checking whether Node's real path is safe"
    and "treat the resolved destination of each cache root as an
    authorized root" (tarlatan, security);
  - three task-review findings that leave required tests with no runner.
- The brief never names the allowed severities or says what they mean.
  `findingsBlockFormat` in `src/format/brief-instructions.ts` only shows
  `"major"` in its example.
- `reportedFindings` (`src/program/review-incomplete-findings.ts:36`), the
  dogfood-33/34 stopgap, uses the same `decodeFindingsBlock`. So does the
  task review (`review-findings.ts`, "for `review` and `task review`
  alike").

**Counterexamples.**

1. A Codex gate (about 1.76M input tokens) reports
   `{"severity": "blocker", "summary": "the suite fails"}`. The review is
   `Unclassified`, so no `FindingsRecorded` is written, no draft is
   published, and the finding exists only in a handoff file that nothing
   indexes. The rerun is a new sample. LLM review samples defects (the
   adopted design's own point), so the rerun may not find it. The owner
   loses the finding he most needed.
2. A reviewer stops early and writes the historical pattern
   `{"id": "BLOCKED", "severity": "blocker", …}` (tarlatan task review
   `mx8c2b18`). Under strict decoding, `reportedFindings` returns none,
   so no incomplete-findings file is written. `awaitsCorrectionAfterStop`
   is then false, and `correct` after the stop is refused. That undoes
   dogfood-34 for exactly the case it was built for.
3. Task review becomes strict as a side effect. The draft does not
   mention it, although 8% of task reviews would rerun.

**Why it matters.** Under the owner's priority rule, losing findings
jumps the queue. Reruns also cost a full gate each.

**Smallest fix.**

- The brief names the two values and defines them. A major breaks a task
  criterion, a ruling or a test, or is a security or data-loss defect.
  Everything else is minor.
- On a block that fails only on severity, write its findings to the
  incomplete-findings file. This is the dogfood-33 stopgap, keyed by the
  review's op id, and `status` and `next` name the file, so the rerun or
  a `correct --findings` can use it.
- The stopgap's `reportedFindings` decodes without the severity check.
- State whether the check applies to task review.
- Correct the rate in the draft.

---

## B4. The draft does not fix its own motivating case (dogfood-39)

**Claim attacked.** That dogfood-39 motivates the patch: "tl could not
record the owner's ruling as a close … close still said `GateReviewOwed`".

**Facts.** In dogfood-39 (`mxkqyvqy-1ty5u8`, still open), gate
`mxksspmz` had two minors. The owner overruled F2 and **corrected** F1:
correction `mxksxa0g`, then the Claude review `mxktbng1`, which passed. A
usable correction unseats a gate (`standingGateOf`, "only a usable
correction does").

**Counterexample.** Run dogfood-39 under dogfood-40. After `mxksspmz` the
owner could close with both minors carried. If he chooses to fix F1, as
he did, the correction unseats the gate, and `nextReview` rule 4 owes a
new gate. That is gate 2 or 3 depending on B1. Under B1's code count the
budget is spent, and the gate is refused with `GateBudgetSpent` unless he
gives a reason. The other path is `--without-gate` again. So the patch
pushes the owner to carry a cheap minor rather than fix it, and the case
the draft cites still ends with `--without-gate`.

**Smallest fix.** Pick one rule and state it:

- (a) The minor exit survives a correction whose findings file holds
  only that gate's minors, once the following between review passes; or
- (b) Say explicitly that fixing a carried minor costs a gate or a
  `--without-gate`, and remove dogfood-39 from the "Why" section.

Rule (a) can be checked from the log plus the findings copy (see B7).

---

## B5. The budget override's `--reason` is refused today, or else unrecorded

**Claim attacked.** "A third is refused `GateBudgetSpent` unless it
carries `--reason`, as a departure from the schedule does today", with no
new event.

**Facts.** When the gate is owed, the gate is the *scheduled* review. A
`--reason` with no departure is refused with `NoDeparture`
(`reasonRefusalsFor`, `command-rules-gate.ts`). The only event that holds
a launch's reason is `ClientChosen`, whose contract says: "A launch that
follows the schedule records none, so a reason in the log always marks a
departure" (`client-events.ts`).

**Counterexample.**

1. The budget is spent, and the owner runs
   `tl review --reason "gate 3: F1 was a real regression" --attest`. The
   result is `NoDeparture` today. Relax that rule and the reason has to
   go somewhere:
   - a `ClientChosen` with `scheduled == chosen` breaks that event's
     stated invariant, which readers rely on;
   - not recording it breaks the log principle;
   - a new event breaks "no new event".
2. Conversely, a departure such as
   `--client codex --scope whole --reason "Claude limit"`, launched while
   a between review is scheduled, is a gate review by definition. The
   one reason then silently pays for the budget too, so the owner never
   makes the separate decision the budget exists to force.

**Smallest fix.** Choose and state one of these:

- Record the budget override as a `ClientChosen` whose meaning is widened
  in writing ("departs from the schedule or from the budget"); readers
  must be audited.
- Defer the override and make the post-budget path `close --finished
  --without-gate` with its `GateWaived` note, which already records the
  owner's reason.

Either way, a departure's reason must not cover the budget implicitly.

---

## B6. New settings are not recorded per session, so they can change mid-session with no trace

**Claim attacked.** "Each configurable and shown by `next`, `status` and
`session open`", "nothing is lost", and the adopted proviso that "session
open prints the policy it records".

**Facts.** `PolicyRecorded` has a fixed shape (implementer, corrector,
review schedule, sources). Adding `gateBudget` or `minorGateCloses` to it
is a log format change, which the draft rules out. The settings would
therefore be read from the configuration at each command.

**Counterexamples.**

1. Gate 2 returns majors. The coordinator edits the config to
   `review.gateBudget: 5` and runs gate 3 with no reason. The log shows a
   gate with no reason and no record that the budget changed. The owner
   cannot tell an evasion from a legitimate run.
2. dogfood-39 is open now. On upgrade, `minorGateCloses` defaults on and
   applies retroactively to a session opened under different rules.
3. Afterwards nobody can say from the log which budget or exit governed a
   closed session. The account (part 4) cannot state it either.

**Smallest fix.** Either:

- record both settings, which needs a format raise and so moves to
  dogfood-41 with its other raise; or
- state plainly that they are read from the current config, and have
  `close` copy the values in force into the `SessionClosed` note (already
  free text) or require them in the note. A session open across an
  upgrade then keeps the old rules unless the owner opts in.

---

## B7. "Which findings a correction answered" cannot be read from the log, and "open" is undefined

**Claim attacked.** For a correction, the account lists "the findings
open at its launch". "Everything comes from the log and the kept trees."

**Facts.** A correction receives the owner's *edited* findings file. The
log keeps only its SHA-256, in `HandoffApproved`. The text lives in the
state directory as `<sessionId>.<reviewOpId>.<sha256>.findings.md`
(`program/README.md`, `correct.ts`). The owner can delete findings from
that file, rewrite them, or add his own. The log has no "fixed" state for
a finding: once recorded, it is open until overruled.

**Counterexamples.**

1. Review 1 records F1 (major), F2 and F3. The owner defers F3 by
   leaving it out of the file. The correction answers F1 and F2. The
   account says the correction answered F3, which is wrong. The scope
   alarm also treats F3's `file` as covered.
2. Read "open" as "every non-overruled finding of every earlier review".
   At correction 5 that includes every finding corrections 1–4 already
   fixed. Their files are all "named by a finding it answered", so the
   alarm goes quiet exactly as scope accumulates.
3. Read "open" as "the awaited review's non-overruled findings". An
   earlier review's major that the owner left out of the file, and that
   no later review re-flagged, disappears from every view. The
   minor-only exit then closes over it (see B8).
4. A correction after a stopped review (dogfood-34) follows an unusable
   review with no `FindingsRecorded`. The account shows it answering
   nothing, and every path it touched that the implementer did not touch
   raises the alarm.

**Why it matters.** This is the owner's second goal. The account would
give a confident, wrong explanation.

**Smallest fix.**

- Define "answered" as the qualified ids in the findings copy the
  correction's `HandoffApproved` digest names, read from the state
  directory and verified against that digest.
- Parse strictly: a `## <op>:<id> (<sev>)` heading per finding, as the
  draft renders. A copy that does not parse is shown as "findings file
  not parseable", not guessed.
- After a stopped review, read the incomplete-findings file the same
  way.
- Correct the claim to "from the log, the kept trees and the
  digest-verified findings copies".
- Define "open" separately: recorded on a usable review on the current
  line, not overruled, and not in any later correction's answered set.

---

## B8. Earlier and passed-over findings are neither blocked on nor carried, and carried minors vanish after the next session opens

**Claim attacked.** "A major still blocks." The carried minors are
"printed … listed … so nothing new is recorded and nothing is lost."

**Counterexamples.**

1. **Earlier review.** Review 1 records major M, which the owner leaves
   out of the findings file. Gate 1 does not re-find M. Gate 2 is
   minor-only and closes. M blocks nothing, is not carried and is not
   printed.
2. **Back-up.** Gate G2 returns two majors. The owner runs `back-up` to
   G1, a minor-only gate, which makes G1's findings the awaited ones
   again (`back-up.ts`). The exit now applies to G1. G2's majors are off
   the current line, and `overrule` cannot reach them
   (`ReviewNotAwaited`). They may describe code G1's tree already had,
   since G1 sampled and missed them. If the budget is counted on the
   current line, the back-up also refunds G2's slot. A back-up thus
   evades both the exit's major rule and the budget.
3. **The next session.** "Status lists the open findings of a closed
   session's last review." Once the next session opens, which the
   landing routine does at once, those carried minors are no longer on
   any screen. The adopted design carried them "to the roadmap list or a
   carried-findings file the release commit drains"; the draft dropped
   the drain.

**Why it matters.** The owner's rule says discarded findings jump the
queue. "Carried" without a durable list is discarded on a delay.

**Smallest fix.**

- `close` prints, and the account and the landed record include, every
  non-overruled finding of every usable review in the session: on the
  line, earlier, and passed over by a back-up. Each is marked "carried"
  or "never disposed".
- A major among the earlier ones on the current line blocks the exit
  until overruled. Allow `overrule` to name a finding of any usable
  review on the current line, which is a rule change, not an event.
- Count the budget over all usable counted gates in the session, on or
  off the line. A back-up refunds nothing.
- Add `tl carried` (read-only), listing carried findings of every
  finished session from the log, so they survive the next open.

---

## B9. The reviewer's label is a weak exit criterion, and the data shows it

**Claim attacked.** The exit "codifies" the owner's practice: the
22-of-22 evidence, and "a major still blocks" read as the safety net.

**Facts.**

- "22 of 22" in `our-data.md` (lines 288–293) counts the *findings* of
  the last reviews, not sessions. The draft says "Every closed session …
  (22 of 22)".
- Of the eight closing reviews in that table, five held majors the owner
  overruled to close: dogfood-23 #6, dogfood-24 gate 1, dogfood-25
  gate 3, dogfood-27 gate 4 and dogfood-30 gate 3. Only three were
  minor-only.
- Minors that cite a ruling or a contradiction are common. A crude text
  match on "ruling", "R<n>", "contrary to" or "contradicts" hits 253 of
  708 minors, about a third (a text match, not a classification).
- Concrete cases where a ruling violation was labeled minor:
  - semver-gate gate `mxkrxsp9` F1: "can end in a traceback, contrary to
    R9";
  - dogfood-39 gate `mxksspmz` F1: "R3 requires the runner to match …".

  Under the draft, both are carried by default. The owner's own proof
  rule (dogfood-41) would make a quoted contradiction with a ruling a
  blocking candidate.

**Counterexample.** semver-gate under the draft: every gate finding after
the first review is minor, so the session closes at the first gate after
the one that cannot exit (see B1), carrying "traceback, contrary to R9".
The coordinator closes on `close --finished`, the owner's OK being the
only check.

**Smallest fix.**

- Add the severity definitions to the brief (B3).
- At an exit close, have `close` print each carried minor whose summary
  the reviewer tied to a ruling, and require the close note to
  acknowledge the carried list. The note is already recorded.
- Correct "22 of 22" to "the 22 findings of the 8 closing reviews", and
  say that five of the eight closed over majors. That is evidence for
  the budget, not for the severity exit.

---

## I1. The account's endpoints are wrong for a landed slice

**Claim attacked.** The account covers "session base to the current
tree", and "the record of a landed slice includes it".

**Counterexamples.**

1. dogfood-38's close note says "F1 fixed in the 0.3.9 release commit".
   That edit lands in the slice's diff after the session closed, and the
   account does not mention it.
2. `KeptAtOpen` is "the base to be, with any uncommitted work". If the
   worktree was dirty at open, base commit → current tree shows paths no
   step changed. Diffing from `KeptAtOpen` instead omits them from a
   diff that does land.

**Smallest fix.** `tl account [--to <rev>]`. Show paths that differ
between the base commit and `KeptAtOpen` as "present at open". Show paths
that differ between the session's last kept tree and `<rev>` as "after
close: unexplained".

---

## I2. Steps are not the only things that move the tree, so attribution needs gap rows

**Facts.** A review keeps an end tree that may differ from its start
"with no refusal" (`program/README.md`). An attempt can lack a kept end
tree (`noKeptEndTree`). A back-up restores a tree. A change in
`.git/info/exclude`, whose digest is in every `SnapshotKept`, can add or
remove paths from the snapshots without anyone editing them.

**Counterexample.** Someone edits a file while a Claude review runs, and
the next step's start tree equals that review's end tree. The account,
which lists only implementer, corrections and logged changes, gives that
path no step, or gives it to the next correction that also touches it.

**Smallest fix.** Walk the current line in order, chaining each step's
start tree to the previous kept tree. Print every difference as a row:
"changed during review R", "between steps (unlogged)", "end tree not
kept", "exclude rules changed". Never fold a gap into a neighboring step.

---

## I3. Scope alarm misses growth inside the implementer's files and fires on test companions

**Facts.**

- Paths the implementer changed are exempt. In semver-gate every
  correction edited `changelog_gate.py`, `test_changelog_gate.py`,
  `README.md` or `CHANGELOG.md`, all files the implementer touched, so
  the alarm would never fire on the case that motivates the draft.
- The house test-first rule makes a correction add or change a test for
  each fix. A finding naming `src/x.ts` makes `test/x.test.ts` alarm
  unless the implementer touched it.
- Of 1,290 session findings, 342 (26.5%) write `file` as `path:N`, 52
  (4%) have no `file`, and two name a directory (`negative/`,
  `research/live`). No finding uses a glob, a list or an absolute path.
- The patch reads diffs with `--no-renames`, so a rename shows as a
  deletion plus an addition, and the new path alarms.

**Smallest fix.**

- Normalize `file` with a strict rule: strip a trailing `:<digits>` only;
  treat a value naming a directory in the tree as a prefix.
- Show, per correction, its paths with the finding ids that name them,
  the implementer's files included. Mark "outside the findings" only for
  paths no answered finding names, whoever touched them first.
- Pair a deletion and an addition of the same blob in one correction as
  a rename for this check.
- Before shipping, measure the alarm rate on the existing logs and kept
  trees, which hold everything needed.

---

## I4. Post-budget close path and the gate-owed state are unspecified

**Facts.** After the budget is spent, `next` offers "a correction (rounds
permitting)". After that correction the between review runs. If it
passes, `gateOwed` holds, and the only closes are a reason-bearing gate
(B5) or `--without-gate`. The draft does not say which is meant.

**Counterexample.** Implement the exit by widening `reviewPasses` or
`awaitsClose`, the shortest route. That predicate also drives
`standingGateOf`, `nextReview` and `reviewState`. Under the default
policy a minor-only *first review*, a gate by `isGateReview`, would then
stand and close the session.

**Smallest fix.**

- State that the exit is a close-only predicate. It is not a change to
  `reviewPasses`, `awaitsClose` or `standingGate`.
- State that after the budget is spent, a passing between review closes
  through `--without-gate` with its `GateWaived` note, which is the
  recorded owner decision.

---

## I5. Budget counting rules are missing

The draft must say which reviews count:

- Usable reviews only? A `RateLimited` or `Unclassified` gate, including
  a strict-severity rerun from B3, should not spend the budget.
- Withdrawn by retry? Excluded.
- Passed over by a back-up? Counted (B8).
- A Claude whole review run by `--reason` because Codex is limited? Not a
  gate under `isGateReview`. It does not count and cannot exit, and the
  draft should say so.
- Re-reviews after an overrule? Under a plain map they are gate reviews,
  so they count.

Smallest fix: one table in the design that answers each of these.

---

## I6. Settlement by change: not first, but say what the account shows meanwhile

**Facts.** With the exit, the cheapest way to handle a trivial minor is
to fix it by hand with `tl change` and close. The fixed finding then
prints as "carried at close". The `tl change` paths are explained only by
the change's note, and nothing links that note to the finding.

**Assessment.** Settlement does not need to come first. The exit and the
budget do not depend on it, and the change's note already records the
fix in the log. It does make the account wrong in a predictable way.

**Smallest fix.**

- In the account and the carried list, show next to each carried or
  overruled finding the changes logged after its review whose note names
  its qualified id (an exact-token match, nothing fuzzier). Label them
  "named by change <op>", not "settled".
- Have the coordinator's brief require the qualified id in such notes.

---

## I7. Evidence wording

- The count "1,784 of 1,803 say major or minor" does not reproduce from
  the live logs. I count 1,689 of 1,708: 1,290 session findings plus 418
  task-review findings. The 19 other values match exactly. The draft's
  totals may include a backup log; it should name its sources.
- semver-gate:
  - "each gate found a narrower mutation-survivor gap" is only partly
    true. Gates also found a traceback against R9, README and CHANGELOG
    contradictions, and handoff-mapping omissions.
  - "the sixth gate's three test-strength findings" is inaccurate: F3 of
    `mxkwi5ru` was a handoff-mapping finding.
- "the session closes with `--without-gate`" (dogfood-39) describes a
  plan. The session is still open in the log; the last event shown is
  review `mxktbng1` passing.

---

## Claims verified true

- semver-gate `mxkqmh2h-vqtfgb`: 5 corrections, 11 reviews (6 Codex
  whole, 5 Claude since-last). Closed `finished` after the owner
  overruled F1–F3 of `mxkwi5ru` (R11–R13).
- Every finding of every semver-gate review after the first is `minor`.
  The first review held one major (F4).
- dogfood-38: three Codex gates after the first review; gate 3
  (`mxknfzuh`) had two minors; the close note says they were overruled.
  Gate 1 was minor-only and gate 2 found a major, which supports not
  exiting at the first gate.
- dogfood-39: gate `mxksspmz` recorded minors only; F2 was overruled as
  carried tech debt (R5); F1 was corrected and the Claude review passed.
- The 19 out-of-set values are exactly `blocker`, `blocking`, `moderate`,
  `low`, `nit` and `info`.
- Severity is free text in Domain (`findings.ts:21`), and `overrule` is
  the only disposition.
- `ChangeRecorded` has no field that could carry a settlement, so
  settlement needs a format raise.
- `SnapshotKept` exists at open, start, end and change, and `ChangeRecorded`
  records from/to trees, paths and a patch digest, so path-level diffs
  between kept trees are derivable.
- `standingGateOf` is read from the current line, and only a usable
  correction unseats a gate, as the draft assumes.
- The adopted data's literature points (44% churn, Codex gate cost
  1.76M median input tokens) are quoted correctly from `our-data.md`.
