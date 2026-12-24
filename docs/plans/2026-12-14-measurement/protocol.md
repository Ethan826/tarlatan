# Joint protocol (draft), comparing Claude Code and Codex CLI by role

Drafted by Claude from both pre-registrations (`claude-prereg.md`,
`codex-prereg.md`) and both critiques; for Codex's check and the owner's
decision. Section numbers follow the pre-registrations.

## Agreed

1. **Questions.** In order: whole-tree review on the same tree; scope
   and position on the same post-correction trees; implementer and
   corrector first-attempt success; task kind and operating cost. Task
   review is described only.
2. **Historical cohort.** All reconstructable sessions, every target,
   tabulated client × scope × position × kind × version with empty cells
   and missing artifacts shown; descriptive only, never alone the basis
   of a client claim. Built from the event logs (active line for
   position, full attempt history for cost), extending the dogfood-41
   extraction, checked by sample against the source logs.
3. **Paired review study.** Snapshots frozen at three checkpoints (before
   the first usable review; after the first committed correction; when
   the gate is first owed), assigned to checkpoint slots in a fixed
   rotating order before implementation. Both clients review each
   snapshot `whole`; at post-correction checkpoints both also review
   `since-last`. Non-binding, in fresh read-only environments, seeded
   random order, outputs hidden from every other launch; the live
   schedule is unchanged.
4. **Seeded-defect panel** (its status: disagreement A). Mutants planted in frozen trees,
   each verified independently (it fails a witness, and the unmutated
   tree passes), selection and matching rules frozen before launch
   (to be written before launch: how mutants are chosen, how equivalent
   findings are matched across wording and lines, and how mutants
   sharing a tree and review are analyzed), with its own launch cap; the original panel is never
   changed, and later additions are reported apart. Clustering (several
   mutants in one tree and review) is accounted for.
5. **Live role assignment.** Implementer randomized in concealed blocks
   of two within task family and version wave, before launch; corrector
   for the first eligible correction randomized separately, after the
   incoming tree and packet are frozen. An exclusion rule fixed in
   advance for operational incompatibility (for example an editor that
   cannot run the target's checks on that machine), every exclusion
   reported.
6. **Ground truth.** Confirmed (an executable witness on the exact tree,
   a checked counterexample, or a contradiction with a frozen controlling
   source), refuted (evidence contradicts it, or the contract excludes
   it), unresolved (otherwise). Materiality judged independently of the
   reviewer's severity label. Owner overrules are workload data, not
   verdicts. A "late discovery" needs a witness on the exact earlier
   tree and an earlier brief that covered it; neither line edits nor
   `git blame` establish a miss.
7. **Blinding.** Source-blind claim IDs, client names and formatting
   stripped where feasible, witnesses chosen before the identity key is
   opened, identity guesses recorded and their removal reported.
8. **Task kinds.** Tags (runtime behavior and state; IO, process and
   sandbox; parsing and boundaries; proofs and specifications; tests and
   tooling; docs) applied by a coordinator before assignment from the
   frozen task, and three randomization families (formal, documentation,
   software and tooling).
9. **Analysis.** Paired counts published (both, Codex only, Claude only,
   neither) with conservative exact intervals and leave-one-target-out;
   scope effects in percentage points on the same trees; randomization
   inference for the live assignments; unresolved claims bounded both
   ways; no regression models on small cells; secondary contrasts
   labeled as such.
10. **Decision rule, symmetric.** A client lead of at least 15 points
    whose interval excludes zero and which survives leave-one-target-out
    and the unfavorable treatment of unresolved claims; either client.
    More than one extra refuted claim per four launches leaves the
    operational preference open. Four scope comparisons can motivate,
    never establish.
11. **Repeatability.** Freeze protocol, enrollment order, seed, cutoff,
    rules, analysis version and caps; hash trees, tasks, briefs, packets
    and check commands; record resolved model, effort, permissions,
    limits, client and tarlatan versions on every row. Per model
    release: rerun the frozen panel (and both old and new models in the
    same period where possible) and enroll a fresh cohort.
12. **Bias.** Each expert's possible tilts are listed in both
    pre-registrations and kept with the protocol. Neither expert
    supplies scored verdicts, settles disputed cases or sees the identity
    key before the evidence ledger is locked.

## Disagreements, for the owner

A. **Primary outcome.** Codex: confirmed material findings on ordinary
   work (the paired whole-tree snapshots) is primary; seeded recall is
   secondary. Claude: seeded recall co-primary, because it has a known
   denominator and needs almost no verification. Both agree both are
   reported.

B. **Who verifies.** Codex: a coordinator who wrote neither
   pre-registration prepares blinded packets, and a human verifier
   familiar with each target judges them, with a second verifier for
   contested cases. Claude: the owner is the only human here and the
   brief names his attention as the scarcest resource; verify
   mechanically wherever possible (witness runs scripted by the
   coordinator, checked by Codex), reserve the owner for contested
   cases within a stated budget, and fix in advance how many claims are
   verified (a random sample if more arrive).

C. **Arbiter for design disputes.** Codex: a conflict-checked outside
   human expert (it nominated Arie van Deursen, TU Delft, subject to
   consent and a conflict check). Claude: the owner, with a
   third-provider model given both positions verbatim for technical
   tie-breaks.

D. **Sample and cutoff.** Codex: up to 12 per arm by 2027-01-10. Claude:
   likely fewer arrive; state now what is reported at six, and allow the
   cutoff to move with the owner's OK, recorded before results are read.

E. **Cross-review by the experts.** Claude: each expert reviews the
   other's case selections and analysis before results are read. Codex:
   not agreed; its safeguards are frozen enrollment, selection and
   scoring rules, comparable inputs and independent blinded
   verification.

## Codex's corrections (accepted)

Codex checked this draft for fairness (`codex-joint-check.md`). All 13
corrections are accepted and amend the items they quote: the position
comparison is descriptive (1); the cohort includes issue-9 and uses each
session's recorded gate client (2); same inputs per scope, production
unchanged, interventions recorded (3); the seeded panel's status and
rules (4); corrector assignment, freezing and first-attempt scoring (5);
the definitions of material, unresolved and late discovery (6); the
scope-effect reporting and the decision rule anchored to the paired
whole-tree outcome, its direction surviving (7); the bias item (8); its
primary outcome stated exactly (9); verification as it proposed (10);
the arbiter's conflict check including the JetBrains collaboration, and
the owner keeping budget and production policy (11); its sample, cutoff
and shortfall reporting (12); its owner-time cap and launch rules (13).
Where a correction and the text above differ, the correction holds.

## Costs, combined

Historical cohort: no launches. Paired reviews: at most 32 extra
launches (16 per client). Seeded panel: a separate cap, proposed 40
reviews per model release. Live assignments: no extra launches. Owner:
one batch decision on this protocol and its caps; disagreement B's
verification budget; at most one bundled request a week.

## Round 2: resolution after the mediator's feedback (2026-12-14)

The owner: no human verifier or arbiter beyond the owner, whose time is
scarce; no resources beyond the Claude and Codex subscriptions. Both
experts revised (`claude-round2.md`, `codex-round2.md`). Resolved, and
replacing A to E above:

A. **Primary benchmark: paired whole-tree recall on the seeded panel.**
   One mutant per tree; its witness passes on the original and fails on
   the mutant; candidate pool, eligibility, sampling seed and matcher
   frozen before launch; reports matched by requirement, trigger and
   observed failure, by the same rules for both clients; ambiguous
   matches bounded both ways. It supports a claim about the frozen panel
   only. The paired ordinary-work whole-tree yield (witness-confirmed
   defects only) is the only basis for a production recommendation, under the
   symmetric 15-point rule and the refuted-claim guardrail, both also
   under the unfavorable scoring of unresolved claims; if that leaves
   the guardrail unsettled, the production preference stays open even
   with a clear seeded winner.

B. **Verification: a scripted, source-blind evidence ledger.** Frozen
   checks run on every snapshot before either report is read. A natural
   finding is confirmed only when replay on the exact tree shows a
   violation of a frozen, in-scope requirement; refuted only by
   decisive evidence under its stated conditions; otherwise unresolved.
   Either model may supply a runnable witness; the same script scores
   both. Only evidence independent of both reports enters the natural
   recall denominator. A frozen replay budget, with a seeded client-blind
   queue past it. The ledger is locked before unmasking; bounds
   published. Added from Claude's position, uncontested: the owner spot
   checks a random 10% of verdicts within 30 minutes a week, and if more
   than one in ten sampled verdicts is overturned, verification is
   reported as unreliable. Every overturned spot check counts toward
   that threshold, and a change to a scored verdict needs the same
   scripted evidence standard; the owner's ordinary production rulings
   go through the existing workflow. Packets are prepared by a frozen script.

C. **Disputes.** The owner makes one pre-launch batch decision on budget
   and production policy, from both positions verbatim. For a technical
   dispute, both executable interpretations are frozen where feasible
   and a conclusion is drawn only where they agree; otherwise the
   contrast stays open for the wave. No outside arbiter.

D. **Sample and cutoff.** As before: 2027-01-10 23:59 Eastern; up to 12
   whole-tree pairs from distinct sessions (four per checkpoint as a
   target, enrolled in the frozen order) and up
   to 12 assignments per live role, as caps; capacity reserved to finish
   each pair before starting it. At six pairs or any shortfall, report
   the achieved checkpoint mix, paired counts, intervals, unresolved
   bounds and reasons for missing slots.
   An extension only with the owner's approval before either expert sees
   results; later enrollment is a new wave.

E. **Pre-launch reciprocal check.** Each expert checks the other's
   enrollment rules, matcher and analysis scripts on synthetic fixtures
   with known answers; scripts and fixtures frozen before launch,
   replay inputs and outputs published after the ledger locks. Neither
   expert has discretion over actual selections, scores or exclusions.

Repairs to agreed items: 6, 7 and 12 use the ledger in B (with the
earlier-tree witness and frozen-remit checks for late discoveries); 8's
task families are derived from the frozen acceptance criteria by the
agreed priority rule before assignment, ambiguous tags left unlabeled.

Signed off by Codex after its three corrections (`codex-signoff.md`), applied; by Claude.

Approved by the owner (2026-12-14), one batch decision: budget up to 32
extra paired review launches (16 per client) and a seeded panel of about
40 reviews per model release; owner spot checks at most 30 minutes a
week; cutoff 2027-01-10 23:59 Eastern. Next: the historical extraction
(no launches), then the scripts (packet preparer, matcher, ledger,
analysis) and their synthetic fixtures for the reciprocal check (E).

Amended 2026-12-16 by `amendment-1-live-roles.md`, signed by Codex (`codex-amendment-1.md`): an independent draw for each task replaces the permuted blocks of item 5 and correction 5, and the live arm is reported descriptively.

## Frozen: seeded panel (2026-12-17)

The seeded review panel is frozen at measurement commit
`0e75ee4e97d1173c186f2ea39755e95de634aa82`. `FREEZE.md` there gives the
seed, the live key commitment, the review models, and the manifest
digest
`a59e5c7acd59410d6c698da0aeb29ccd62a20e1cb1b086612103a5bc4a4ce5c4` (213
files: scripts, prompts, fixtures, `study.json`, `pool.json`,
`panel.json`, and the witnesses). The panel has 20 trees: tarlatan 7,
pinnule 7, durable-effect 6. The owner switched the Codex review and
judge model from `gpt-6.3-astra` to `gpt-6.2-sol` at the freeze, so the
whole study uses one Codex model; Codex's judge reran its 15 check cases
on Sol and agreed on all 15. Step 3, the 40 panel reviews, waits for the
owner.

## Closed early in part (owner, 2026-12-23)

The paired review study (item 3) is not run, and the live draws end with
wave w2. The reasons are in `paired-reviews-plan.md`. The text above is
unchanged.
