# Review convergence check against dogfood-35 to 37 (2026-12-11)

A read-only check of the adopted design
(`docs/plans/2026-12-09-review-convergence-design.md`) against the three
sessions run since it was adopted, with dogfood-34 as a contrast.
Nothing here is a ruling. Cause classes are my judgment; each has its
reason beside it.

Sources. `T35`, `T36`, `T37` are the session records at
`docs/plans/2026-12-10-dogfood-35-task.md:232-269`,
`docs/plans/2026-12-10-dogfood-36-task.md:186-233` and
`docs/plans/2026-12-11-dogfood-37-task.md:234-268`. Findings are in
`~/Desktop/tarlatan-state/<session>.<op>.<hash>.findings.md` (or
`.last-message.txt`, `.handoff.md`); below I give the operation id and
the line of the finding in that file. The coordinator's rulings R1 to R6
of dogfood-37 are in
`~/Desktop/tarlatan-state/mxjib97h-6ifsj3.mxjm8zdo-bqz4y4.brief.md:250-262`,
and R2 of dogfood-36 in
`mxi84ewz-94ve6m.mxiyv6b8-dy10ez.brief.md:206-210`.

Not read: the raw transcripts, dogfood-31 to 33 in detail (dogfood-33's
six findings files were only counted), and the log database. I found no
setting for the adopted rules in `src/` (searched `gateBudget`, "gate
budget", `minorOnly`), so all three sessions applied them by hand.

## 1. Every finding, by cause

In all three sessions the implementer and the corrector wrote tests
they could not run (dogfood-37 ruling 8, dogfood-36 task review F1 at
`2026-12-10-dogfood-36-task.md:157-159`, dogfood-32's Rules for 35).

Classes: P product defect in scope; R regression; S test strength (the
test passes on wrong code); F test fixture (the test fails on right
code); G test tooling or golden (base run, deadline, generator); D docs
or handoff; X task-spec gap; E pre-existing. Sev: M major, m minor.
"Run" marks a finding the editor would have met by running its own
tests. Every finding lies in a file the slice added or changed, and
none is pre-existing.

### Dogfood-35 (`mxhw4s46-9acptj`): a timed-out check and the gate

Review 1, Codex, whole (`mxhyg3uw-e2bo42`, lines 8-35):

| Id | Sev | Cause | Reason |
|---|---|---|---|
| F1 | M | S | append and fold compared two runs of the new build |
| F2 | M | S | close refusal passed for another reason (no review yet) |
| F3 | M | S | no CLI assertion for `await` or `OutputUnpublished` |
| F4 | m | S | fixtures did not match the intents they stood for |
| F5 | m | D | README, CHANGELOG, a doc comment overstated |

Review 2, Claude, since-last (`mxi0x63p-xtdn59`, handoff line 27): none.

Gate 1, Codex, whole (`mxi0yoxw-stbsef`, lines 6-21):

| Id | Sev | Cause | Reason |
|---|---|---|---|
| F1 | M | G | guards import new modules; zero tests collected on base |
| F2 | m | S | a scratch mutant survived all 39 focused tests |
| F3 | m | D | `how-it-works.md` wording |

Review 3, Claude, since-last (`mxi1ktmq-l0ue7e`, handoff line 20): none.
Closed `--without-gate` (T35, line 234).

### Dogfood-36 (`mxi84ewz-94ve6m`): a test file passed as its package

Review 1, Codex, whole (`mxiddp9d-nf5pjh`, lines 8-35):

| Id | Sev | Cause | Reason |
|---|---|---|---|
| F1 | M | G | integration test under the 5 s default; timed out (Run?) |
| F2 | M | S | briefs proven for Claude's implement launch only |
| F3 | m | S | holder request never asserted (ruling 5) |
| F4 | m | P | mapping evaluated before the disk checks; no visible effect |
| F5 | m | D | README overstated the stale-launch guard |

Review 2, Claude, since-last (`mxiek3vm-ae3cz1`): none.

Gate 1, Codex, whole (`mxif0tol-t029cn`, lines 8-16):

| Id | Sev | Cause | Reason |
|---|---|---|---|
| F1 | M | S | no whole-brief comparison with 0.3.5 (task test row) |
| F2 | m | D | handoff inventory covered 9 of 48 paths |

Review 3, Claude, since-last (`mxig48tc-91jxmp`, lines 9-12):

| Id | Sev | Cause | Reason |
|---|---|---|---|
| F1 | M | G | `git archive v0.3.5` at test time; fails in CI's clone |

That finding is churn (correction 2 introduced it while answering gate
1's F1) over a task-spec gap (no rule on tags until R2), and it restates
R2, which was already in its brief. Review 4, Claude
(`mxiyv6b8-dy10ez`): none. Closed `--without-gate` (T36, line 188).

Two coordinator changes are not findings but cost a cycle each (T36,
lines 194 and 196): six assertions that missed `tl-test`'s output
prefix, and a brief assertion that contradicted the denial rules. Both
are F and Run.

### Dogfood-37 (`mxjib97h-6ifsj3`): earlier logged changes

Review 1, Codex, whole (`mxjk5qq8-e4kvwn`, lines 33-66):

| Id | Sev | Cause | Reason |
|---|---|---|---|
| F1 | M | F | replay fixture hits `QuotaHeld`; restates R2 (Run) |
| F2 | M | F | budget fixture does not overflow; restates R2 (Run) |
| F3 | M | G | golden made by this build's Program, so not independent |
| F4 | M | S | `status` guard compared the current fold with itself |
| F5 | m | G | base-run notes named no stubs; suites fail at import |
| F6 | m | S | placement fixtures omitted the checks section |

Review 2, Claude, since-last (`mxjkxbp3-2psxef`, lines 16-19):

| Id | Sev | Cause | Reason |
|---|---|---|---|
| F1 | M | F | live `status` keys against fold keys; restates R3 (Run) |

Churn: correction 1 wrote that comparison. Review 3, Claude
(`mxjl9lyd-jtwcv1`): none.

Gate 1, Codex, whole (`mxjlnvad-toy8ia`, lines 19-40):

| Id | Sev | Cause | Reason |
|---|---|---|---|
| F1 | m | S | `status` projection never compared with 0.3.6 |
| F2 | m | S | mutant 8 killed by a thrown error; restates R5 |
| F3 | m | S | section slice unbounded, so ruling 10 could pass wrongly |
| F4 | m | S | test searched its own expected text; R5 had flagged it |

Review 4, Claude (`mxjm7w1w-r08zja`): none. Gate 2, Codex, whole
(`mxjm8zdo-bqz4y4`, last message lines 5-9):

| Id | Sev | Cause | Reason |
|---|---|---|---|
| F1 | m | G | regeneration command returns `rm`'s status; overruled |

### Totals

| Cause | 35 | 36 | 37 | All | Major |
|---|---|---|---|---|---|
| S test strength | 5 | 3 | 6 | 14 | 6 |
| F test fixture | 0 | 0 | 3 | 3 | 3 |
| G tooling or golden | 1 | 2 | 3 | 6 | 4 |
| D docs or handoff | 2 | 2 | 0 | 4 | 0 |
| P product, in scope | 0 | 1 | 0 | 1 | 0 |
| R, X (primary), E | 0 | 0 | 0 | 0 | 0 |
| All | 8 | 8 | 12 | 28 | 13 |

Twenty-three of 28 findings, and all 13 majors, are about tests. The
one product finding is a minor with no visible effect. By reviewer:
Codex 26 findings in 6 runs; Claude 2 findings in 8 since-last runs,
and both restate a coordinator ruling already in the brief. Five of the
28 restate coordinator evidence (37 review 1 F1 and F2, review 2 F1,
gate 1 F2; 36 review 3 F1); gate 1 F4 of 37 repeats R5 without citing
it.

Contrast, dogfood-34 (`mxgs0p96-vtlhq6`, a larger slice; findings files
`mxgu14uj-is0agc` and `mxgw1knp-etwsmu`): review 1 had two product
majors and two product minors in `src/` and one S minor; gate 1 had one
product major that correction 1 caused (`next` and `correct` ordering
refusals differently, `src/program/next-line-steps.ts`) and two S
minors. So the loop does find product defects late when the slice has
them; 35 to 37 did not have them.

### Rounds that running tests would have avoided

- 37: check 1's two failures (T37, line 243) and so review 1's F1 and
  F2; and all of round 2 (check 2's failure, review 2, correction 2,
  check 3, review 3), since a corrector that ran its new assertion
  would have fixed it inside correction 1.
- 36: coordinator changes 1 and 2 with their checks; probably review
  1's F1. Not review 3's F1: the test passes in a full clone.
- 35: none. Gate 1's F1 needed a run on the
  base; a run on the slice was not enough.

## 2. The adopted rules replayed

Rules: a minor-only gate after the first allows close; a blocking
finding is major, comes with proof and is in scope; a later gate is scoped to
the corrections and runs on Claude; two gates by default; cause tags.

**Dogfood-35.** Gate 1's F1 is major, has proof (a base run that
collected zero tests) and is in scope (the task's "Done when" asks each
test to say whether it needs the base stub). It blocks. Correction 2,
then a scoped re-gate on Claude, which is what review 3 was. Stop: where
the session did stop, with nothing left open. There was no earlier stop,
and no product defect was at stake at any point.

**Dogfood-36.** The replay turns on one reading. Gate 1's F1 says a
change to the brief's Searching or Denials text "would pass", and names
"the brief test row" without quoting it; nobody ran that mutant.

- Read as a quoted contradiction with the task: it blocks. Correction
  2, the scoped re-gate (review 3) finds the R2 major, which blocks
  with proof (the tagless clone). The two-gate budget is now spent, so
  the owner decides; he granted a round (T36, line 199). Stop: as the
  session did. No earlier stop.
- Read strictly (a hypothetical mutant is not a failing input): F1 is
  recorded minor, gate 1 is minor-only, and the session stops at gate
  1 and leaves open a required test the task promised and the handoff
  inventory. That saves two corrections, two reviews and a coordinator
  change, and lets through no product defect, but it closes with an
  acceptance criterion unmet.

The design does not say which reading holds. Format would check only
that the proof field is present.

**Dogfood-37.** Gate 1 is minor-only. The session stops there; the four
S minors and the coordinator's own item (`keeps the change itself`,
`mxjlnvad-toy8ia` findings lines 3-6) stay open. Saved: correction 3,
coordinator change 3, check 4, review 4 and the second Codex gate. No
product defect gets through: correction 3 was test-only (the
coordinator's note, same file line 3; its handoff
`mxjlrdny-44vxx0` names no `src/` path). But two tests that R5 showed pass
on the base for the wrong reason, and one mutant killed only by a throw,
would ship as open minors. The owner chose to fix them (the standing
grant, T37, line 250), which suggests the severity exit alone is not the
rule he wants for this class.

**Dogfood-34 (contrast).** Gate 1's product major blocks under the
adopted rules, as it should; the scoped re-gate replaces the two Claude
passes that followed.

Outcome. No rule lets a product defect through on this data, because
35 to 37 contain only one, a minor fixed in correction 1. The rules
stop 37 one gate earlier at the price of leaving weak tests open; they do
not stop 35 or 36 earlier, since the blocking majors there are test
findings that pass the proof and scope filters. The scope filter and
the pre-existing rule never fired (0 of 28). Cause tags are what make
the pattern visible: without them the three sessions read as "13
majors", with them as "0 product majors".

## 3. The smallest change that would help

### The rule (invented; its parts are published)

Add one condition to "blocks", and one path beside it:

> A finding blocks, and can owe a gate, only when its cause is a
> product defect or a regression (and it is major, proof-carrying and
> in scope). A finding whose cause is test strength, test fixture, or
> test tooling or golden never owes a gate. It is settled by evidence
> from the coordinator's check, base run and mutation step. A
> correction that changes no product path and answers only such
> findings is accepted on that evidence, with no re-review and no
> re-gate.

What is published: judging a test suite by the mutants it kills
(DeMillo and others, "Hints on test data selection", 1978);
surviving mutants shown to authors as review findings (Petrovic and
Ivankovic, "State of mutation testing at Google", ICSE-SEIP 2018);
mutant detection tracking real-fault detection (Just et al., FSE 2014);
defect seeding (Mills 1972, in `literature.md:79`); and re-inspecting
only when the rework is large (Fagan; Gilb and Graham; the design's
point 1), of which a test-only correction is the small case. I cite the
first three from memory and did not check them against their text. What
is invented: making "blocks" depend on the cause class, treating the
evidence below as equal to a re-gate, and every threshold in it.

### The evidence the gate must be shown

For a test-only correction to close without a re-gate, the coordinator
records (today as a ruling's text, as R5 and R6 of dogfood-37 are):

1. **Test-only.** The diff between the gated tree and the corrected
   tree leaves every product path (`src/`) unchanged, computed from the
   trees. If it does not, the ordinary rules apply.
2. **Check green** on the corrected tree, in CI's shape where the
   finding concerns the environment (a tagless depth-1 clone for R2 of
   dogfood-36).
3. **Each S finding as a mutant.** The reviewer states the wrong
   implementation its test would pass (35's gate F2 did; 36's gate F1
   did not). The coordinator runs it on the gated tree: killed means
   the finding is refuted and recorded so; survived means confirmed.
   After the correction it must be killed at an assertion; a kill by a
   throw or a timeout does not count (37's mutant 8; 35's load timeouts, which
   `dogfood-35/base-and-mutations.md` rightly did not count).
4. **The whole mutant list again**, including the new mutant, so a fix
   that weakened another test shows. Every earlier kill still a kill.
5. **Base run.** Every guard passes on the base; every new-behavior
   test fails there at a named assertion; no file collects zero tests
   (35's gate F1) and no new test passes on stubs (37's R5).
6. **A golden** comes from the release worktree by a recorded command,
   is identical over two runs, has no machine path, and its test
   fails when one byte of it changes (37's ruling 9; 36's R2).

A strengthened test that then fails on the real code is a product
finding from that moment, and the ordinary rules take over. That is the
path by which this rule can still catch a product defect.

### What it would have changed

- 35: gate 1 owes evidence and no gate. Correction 2 and the
  coordinator's two confirmations (T35, lines 266-269) end it. Saves
  review 3; the close is `finished` rather than `--without-gate`.
- 36: gate 1's F1 becomes "run the mutant". It survives, so the
  whole-brief golden is owed, and item 6 makes it the coordinator's
  artifact from the start. One test-only correction and one logged
  golden, against two corrections, a grant and two reviews. This is a
  counterfactual: the rule removes the ambiguity of section 2, and item
  6 removes the `git archive` detour only because R2 now exists.
- 37: gate 1's four minors and the coordinator's item are fixed by one
  test-only correction, accepted on R6's evidence. No gate 2, no review
  4, and nothing weak is carried. This beats the adopted severity exit
  on this session.
- 34: unchanged. Its gate major is a product defect.

### Blind spots

- The cause tag is a judgment. Default to product when the finding
  names a product path or when in doubt; the coordinator sets the tag,
  the reviewer only proposes it.
- Mutants test what someone thought to mutate. A surviving mutant may
  be equivalent (dogfood-34 had six,
  `docs/plans/2026-12-09-dogfood-34-task.md:260`); the
  coordinator dispositions those.
- Nothing reviews the test-only correction's prose or style; the check
  script's lint and limits are the only gate on it.

### Two smaller changes the data supports

- Stop restating evidence. Five findings restate a ruling. As far
  as the records show, a correction needs a review's findings, so 37's
  review 2 and 36's review 3 existed to pass a failed check to the
  corrector. A correction that takes a failed check or a ruling as its
  input would remove those reviews. Invented; not in the adopted
  design.
- No overlap estimate from this data. The only two sources that saw
  one tree are 37's R5 (3 items) and gate 1 (4 findings, 2 shared).
  Lincoln-Petersen gives 3 x 4 / 2 = 6 in all, so one left, and gate 2
  found one. But the gate's brief held R5, so the samples are not
  independent, and two-inspector estimates are biased low anyway
  (Briand et al. 2000; El Emam and Laitenberger 2001). It stays a
  curiosity, as the design's point 4 says.

## 4. What dogfood-38 should build first

In order. Each step is useful without the next.

1. **A cause on every finding**, from a closed list: product,
   regression, test-strength, test-fixture, test-tooling, docs,
   task-spec, pre-existing. Keep strength and fixture apart, since one
   is settled by a mutant and the other by a check run. The reviewer
   proposes, the coordinator sets. Needs from the log: the cause and
   who set it, per finding id.
2. **A file on every finding and a proof kind** (input, failing test,
   quoted ruling or criterion with its id, mutant, base run). 36's gate
   F2 has no file; 36's gate F1 has no checkable proof. Needs: the two
   fields; the brief asks for them.
3. **Churn, computed.** Whether the finding's file is in the previous
   correction's diff, from the step trees the log already holds. Needs:
   step 2's file.
4. **`status` by cause**, print only: open findings as "blocking
   (product or regression)", "evidence owed (test classes)", "carried";
   and per session the count by cause. This is the readout that would
   have shown "0 product majors" in 35 to 37. Needs: steps 1 to 3.
5. **A link from a finding to the ruling it restates**, when the
   summary cites a ruling id. Needs: ruling ids (already logged) and the
   cited id as a field.
6. **The evidence path of section 3**, last and only if the owner
   adopts it: `next` says "no gate owed" when every open finding is a
   test class and a ruling records the evidence. A proper evidence
   event (mutant, outcome, killing assertion) is a log change and can
   wait for v0.4. Needs: step 1, the test-only diff from the trees, and
   for now the ruling text.

## 5. Open questions for the owner

1. **Adopt the rule of section 3?** Recommend yes, as a practice note
   first (like the Codex economy), judged on the next three sessions'
   cause tags before any enforcement.
2. **Which reading of "proof" for a claim that a test "would pass"?**
   Recommend: it is not proof until the mutant has been run. Under
   section 3 the question disappears; without it, 36 shows the two
   readings stop at different places.
3. **May tarlatan's own implementer and corrector run the tests they
   write?** Recommend yes, focused runs through `tl-test`. On this data
   it removes one whole round of 37 and two coordinator cycles of 36,
   more than any stopping rule does. I did not look into why the ruling
   forbids it (the sandbox, by the reviewers' notes on `bun:sqlite` and
   git timeouts), so the cost is the owner's to weigh.
4. **Is Claude's since-last review owed after a test-only correction?**
   Eight runs, two findings, both restating a ruling. Recommend:
   keep it after a correction that changes a product path, drop it when
   the evidence of section 3 is recorded.
5. **Fix or leave weak tests at a minor-only gate?** The adopted exit
   leaves them open; in 37 the owner fixed them. Recommend fixing, through
   the evidence path, since a vacuous test costs little to fix and
   hides the next regression.
6. **Who writes a golden?** Recommend the coordinator, always, as 37's
   ruling 9; write it into the task template.
7. **Should the gate see the mutation report?** Showing it saves Codex
   tokens but makes overlap estimates meaningless and invites
   restatement. Recommend showing it, with a brief line that a finding
   restating a ruling is left out.
8. **Where does the cause live?** A log field needs a minor release and
   a migration or refusal (`AGENTS.md`, "Releases"). I did not read the
   codec. Recommend the owner decide whether dogfood-38 is that minor
   release before the slice is scoped.
