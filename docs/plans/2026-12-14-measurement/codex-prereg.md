# Pre-registration for comparing Claude Code and Codex CLI in Tarlatan

## 1. Questions

1. **Whole-tree review.** Given the same tree and review brief, which client is more likely to report at least one independently confirmed material defect? How many refuted claims does each produce?
2. **Scope and position.** On the same post-correction trees, how does changing the brief from `since-last` to `whole` affect each client’s findings? How does the client difference vary across first reviews, post-correction reviews and reviews at gate-owed checkpoints?
3. **Implementation and correction.** Which client more often delivers an implementation that meets the frozen acceptance criteria on its first attempt? Given a verified defect and a fixed correction packet, which client more often fixes it on its first attempt without breaking the frozen checks?
4. **Task kind and operating cost.** Where do the differences recur across kinds of work? What do successful attempts cost in launches, provider usage, elapsed time and owner decisions?

Task-file review is a distinct role. This wave will describe its logged results and cost. A controlled comparison would require a separate paired study on frozen task files.

## 2. Measures

Join events by target, session ID and operation ID. Recover the actual role and client from `Intended` and `ClientChosen`, the scope from `ReviewScoped`, and the scheduled policy from `PolicyRecorded`. Use the reviewed revision, comparison base, task revision and brief from the launch record and retained artifacts. Reconstruct both the active session line and the full attempt history, including retries and back-ups. The active line determines position. The full history determines cost.

| Measure | Definition and source |
|---|---|
| Primary review outcome | One if the assigned launch reports at least one distinct, confirmed material defect present on the frozen tree and covered by the task or its regression contract. Zero if it reports none or produces no usable review. Use `Finished`, `FindingsRecorded` or the version-appropriate retained handoff, and the blinded evidence ledger. Record unusable outcomes separately and show the result among complete pairs as a sensitivity analysis. |
| Review yield and burden | Per assigned launch, count distinct confirmed material defects, other confirmed defects, refuted claims and unresolved claims. Count a repeated claim once within a report. Also report raw claim counts, including duplicates, as a reading burden. Use findings copies and the evidence ledger. An overrule is an owner action. Its reason can point to evidence. |
| Reference detection | Among independently cataloged material defects present on a snapshot, the fraction each client identifies. The denominator comes from checks or artifacts found independently of the two study reports. Record whether each defect was within the `since-last` brief’s remit before examining who found it. |
| Late discovery | The first report of a confirmed defect after an earlier usable review whose exact tree contained the defect and whose brief covered it. Use the active event line, the prior brief and a witness run or checked proof on the prior revision. Record separately whether the defect was already present, introduced by a correction, or brought into scope by a later task revision. |
| Implementation success | One if the first assigned implementation produces a committed tree that passes every frozen acceptance and regression check. Zero for a missing tree or a failed check. Use launch and commit events and independently captured check output. |
| Correction success | One if the first assigned correction produces a committed tree on which every verified witness in the correction packet passes and all frozen regression checks pass. A witness must fail on the incoming tree. Zero for a missing tree or a failed check. Use the packet, commit events and independent before-and-after output. |
| Session and cost outcomes | Report close disposition, gate waivers, correction attempts and extra rounds granted from the event log. Count each spawned operation once, including retries. Measure launch-to-finish time and report unfinished runs separately. Use `StepCostRecorded` and raw streams for provider-reported usage, with missing values explicit. Keep dollars and token categories in their provider units. Count logged owner actions by type, including approvals, discretionary waivers, rulings, overrules, round grants and close decisions. Record study-only owner minutes prospectively. |

The dogfood-41 extraction supplies an inventory and a starting point for event joins. Check a sample against the source logs and apply the parser rules in force at each launch. The extraction covers six targets and uses a historical Codex-based gate definition. Add heald if its source records are available and use the session’s recorded gate client for every target. [Dogfood-41 extractor](/Users/ethan/Desktop/tarlatan-runs/dogfood-41/extract.py) · [Tarlatan session rules](/Users/ethan/Desktop/tarlatan/docs/how-it-works.md:156)

## 3. Designs

**Historical cohort.** Describe all reconstructable sessions through the registration cutoff, including issue-9. Tabulate client × scope × position × task kind × version, showing empty cells, missing artifacts and departures. A study gate is a whole-tree review by the recorded gate client after the first usable review. Keep this classification distinct from Tarlatan’s close rule and classify the checkpoint from the state before launch. Show which contrasts the logs actually support. The skills maintenance record supplies examples to audit, including a defect missed by both clients and findings that followed a change in the input domain. [Skills maintenance measurement record](/Users/ethan/Desktop/skills/AUDIT.local.md:507)

**Paired review study.** Enroll up to 12 snapshots from distinct ordinary sessions, four per checkpoint:

- Before the first usable review, on the first implementation.
- After the first committed correction, before its next review.
- When the live close gate is first owed, before that gate runs.

Assign incoming eligible sessions to checkpoint slots in a fixed rotating order before implementation. Log checkpoints that are never reached. Refill their slots using the same order. Freeze the tree, task, rulings, check evidence and, where applicable, the preceding usable review, its comparison base and the findings in play. Run both clients on `whole` at every checkpoint. At the four post-correction checkpoints, also run both on `since-last`. The same tree thus supplies all four client-by-scope cells at that position. `since-last` changes the brief and review remit, including the prior findings it asks the reviewer to verify. It does not require an artificial first-review base.

Run these reviews in fresh read-only environments outside the live review line, in a seeded random order within snapshot. Give both clients the same substantive input and check evidence within each scope. Record tool access and permission differences that the clients require. Hide each research output from all other launches. Keep the production gate and normal correction process in place. If verified research evidence requires an immediate live intervention, record the intervention and preserve the original snapshot and outcomes. The paired comparison estimates the effect of choosing one configured client over the other on these trees. Position-specific results describe the trees reached at those checkpoints, which differ partly because of earlier reviews and corrections.

**Live role assignments.** Enroll up to 12 ordinary tranches with a frozen, independently runnable acceptance check. Before the launch, randomize the implementer using concealed blocks of two within task family and version wave. Keep the live review policy fixed. Independently randomize the corrector for the first eligible correction in each enrolled tranche after freezing the incoming tree, verified witnesses, packet and round allowance. Use a fresh assignment sequence within the same blocks defined by family and version, independent of the implementer assignment. Include assigned failures and any routine fallback in the record. Estimate the correction effect among sessions that reach an eligible correction under this workflow. With this sample, the interaction between implementer and corrector remains descriptive.

For each arm, use the first 12 eligible units or the available units by **January 10, 2027, at 23:59 Eastern**, subject to the resource limits below. Freeze eligibility and allocations before seeing study results. Each model pair forms a version wave. Pause enrollment into a wave if either resolved model changes. Keep both clients’ review launches within the same version wave and usage window where feasible, and record every uncompleted assignment.

## 4. Task kinds

A human coordinator labels the frozen task before assignment or access to study results. Use the task’s acceptance criteria and intended change surface. Apply every relevant tag:

- Runtime behavior and state, including concurrency and performance.
- I/O, process, filesystem and sandbox behavior.
- Parsing, validation and representation boundaries.
- Formal proofs and specifications.
- Tests, verification gates and tooling.
- Documentation and operating instructions.

For randomization, use three task families. A proof obligation as the main acceptance criterion makes the task **formal**. Prose or operating instructions as the main deliverable makes it **documentation**. The remaining tasks are **software and tooling**. If the task has multiple equally central criteria, use the first acceptance criterion in frozen task order and retain all applicable tags. Record the target and whether the task repairs existing behavior or adds behavior. For retrospective labels, give the coordinator the earliest available task text with client and outcome hidden. Leave insufficient records unlabeled. Freeze the labels before unmasking.

## 5. Ground truth

A coordinator who did not author either pre-registration prepares evidence packets. Assign source-blind IDs, remove client names, author metadata, formatting and severity labels where feasible, and preserve each claim’s preconditions and alleged consequence. A human verifier familiar with the target deduplicates claims by the violated requirement and failure mechanism, then applies these rules:

- **Confirmed.** An executable witness reproduces the failure on the exact tree under the contract in force at launch. A proof obligation may use a mechanically checked counterexample or a check of the required theorem, including its statement and allowed assumptions. A documentation claim may use a direct contradiction between the text and a frozen controlling source or observed command behavior.
- **Material.** The confirmed defect violates a required behavior, proof obligation or release check, or produces an observable regression under supported conditions. The reviewer’s `major` or `minor` label plays no part.
- **Refuted.** Evidence contradicts the claim under its stated conditions, or the frozen contract explicitly excludes those conditions. Preserve confirmed issues outside the task’s remit as separate entries. Lack of reproduction alone leaves a claim **unresolved**.

Run a fixed independent pass over every snapshot using the frozen acceptance and regression checks and any pre-existing witnesses. A later report can add a confirmed discovery to review yield. It enters the independent reference denominator only if a source independent of both study reports establishes it. That denominator measures detection of cataloged defects and can miss defects both clients overlook.

A second source-blind verifier handles contested materiality, scope or equivalence where available. Unsettled cases remain unresolved even if the owner accepts, fixes or overrules them in production. Keep the commands, outputs, revisions and cited requirements with each disposition so another person can check it. Neither expert supplies scored verdicts, resolves disputed cases or sees the identity key before the evidence ledger is locked.

## 6. Analysis

The primary estimate is the **Codex minus Claude percentage-point difference** in the primary review outcome across the 12 paired whole-tree snapshots. Publish the four paired counts: both detect, Codex only, Claude only and neither. Report a conservative 95% interval by taking two-sided 97.5% exact binomial intervals for the two discordant proportions and subtracting their endpoints. That interval treats snapshots as independent. Show counts by target and checkpoint, and recompute the point estimate leaving out each target in turn so readers can see dependence on any one repository. With an incomplete wave, show the actual checkpoint mix and pair counts.

For scope, report each client’s paired `whole` minus `since-last` difference on the same post-correction trees, then the difference between those two scope effects. Show which additional findings were outside the narrower remit. Report position and task-tag comparisons as individual paired counts with denominators. Skip regression models and formal interaction claims for these small cells.

For implementation and correction, estimate the assigned-client difference in first-attempt success. Use exact randomization inference by enumerating the recorded blocked allocation scheme, with the two roles analyzed separately. Report assignment counts, crossovers and first-attempt failures. A missing check record stays unknown. Give bounds by scoring unknown results both ways. For review, also show bounds favorable to each client when unresolved claims could change a snapshot’s primary outcome. Report whether the result still holds under those bounds. Launch failures remain in the main operational review estimate.

Use the historical cohort for descriptive counts and case histories. The paired study has one primary contrast. All other contrasts are secondary. A wide interval or a result that changes when one target is removed leaves the client ranking open. A near-zero point estimate alone provides little evidence of equivalence.

## 7. Repeatability

Before launch, freeze this protocol, the enrollment order and exclusions, allocation seed, cutoff, score rules, analysis version and all resource caps. Hash task files, trees, comparison bases, briefs, evidence packets and check commands. Retain the pinned CLI builds, requested and resolved model identifiers, reasoning settings, permissions, turn and time limits, Tarlatan version and environment. Mark an unresolvable model ID as unknown. Keep it out of version-specific claims.

For a later release, rerun the same frozen review panel, including both scopes where originally run, with the identical evidence rubric. Expose only repository history available at the captured checkpoint and withhold the study answers. If both old and new versions are callable, rerun them in the same period to check for changes in the surrounding service. Report any toolchain or permission change with the version comparison. Also enroll a fresh consecutive cohort under the same rules, since repeated snapshots can become familiar or unrepresentative. Rerun the live assignments on fresh tranches and carry forward the original acceptance and correction scoring rules.

## 8. Bias

| Where judgment could tilt the result | Safeguard |
|---|---|
| I could favor Codex by choosing late whole-tree snapshots or familiar TypeScript failures. The Claude expert could favor correction-heavy work or cases where the previous report already names the defect. | Freeze checkpoint counts, task labels and consecutive enrollment before seeing outputs. Keep missed checkpoints and every exclusion visible. |
| Either expert could choose a larger reasoning budget, a favorable tool profile or a stronger brief for their own client. | Freeze comparable role inputs and limits. Retain exact invocation settings and document client-specific tool differences. Count unusable launches and their costs. |
| Either expert could elevate a preferred client’s finding, split one issue into several or treat an overrule as evidence that a rival erred. | Use source-blind IDs, a common evidence requirement, one count per defect and a verifier outside both providers. Report unresolved cases and the effect of uncertain labels. |
| I could generalize a Codex review advantage to the model itself, or discount superior Claude implementation results by changing the success measure. The Claude expert could make the reciprocal move. | Lock the role-specific outcomes and interpret them within the tested configurations and version wave. Keep the owner’s live decisions available as workload data. |
| The coordinator or verifier could infer the client from writing style, or choose witnesses after seeing which client benefits. | Redact and standardize packets before verification, timestamp independent witnesses, and record any identity guess before unlocking the key. Show whether removing guessed cases changes the direction. |

## 9. What would change my view

I expect Codex to find more material defects on whole-tree reviews of the same tree. I expect part of the historical gate advantage to shrink once both clients have the same scope. I have no directional expectation for implementation or correction.

I would reverse my whole-tree expectation if Claude leads by **at least 15 percentage points**, the primary interval excludes zero in Claude’s favor, and the direction survives both leave-one-target-out analysis and the treatment of unresolved claims most favorable to Codex. I would apply the same standard to a Codex advantage. A detection advantage accompanied by more than **one additional refuted claim per four assigned launches** would leave the operational preference open even if the detection result is clear. These are proposed decision thresholds for this study and should be fixed before enrollment.

If the post-correction pairs repeatedly show that both clients find the same additional material defects when given `whole`, while matched-scope client differences remain small, I would shift my expectation toward scope as the explanation worth testing in the next wave. Four scope comparisons can motivate that update. They cannot establish equivalence.

## 10. Arbiter nominee

I nominate **Arie van Deursen** of TU Delft, subject to consent and a conflict check. His work covers empirical software engineering, testing and language models for code. TU Delft also lists his role in a collaboration with JetBrains, which should be disclosed and considered before appointment. I would ask him to adjudicate disputed design choices from the written alternatives with client identities masked where practical. The owner decides operational questions, including budget and production policy. [TU Delft faculty profile](https://www.tudelft.nl/staff/arie.vandeursen/)

## 11. Cost

- **Review study.** The ceiling is 32 additional launches, 16 per client. That covers 12 whole-tree pairs and four additional `since-last` pairs. Each assignment gets one attempt. Failed launches count against the budget. Reserve Claude capacity for ordinary development first and stop taking new research assignments if the reserved study allocation runs out.
- **Live role study.** Up to 12 implementation assignments and up to 12 first eligible correction assignments use launches the tranches already require. The expected split is roughly half per client. Report the actual split and all operational retries. Historical extraction requires no agent launches.
- **Owner attention.** Ask for one batch decision on the protocol and resource limits. Preserve ordinary approvals, rulings, grants and closes. Research reviews require no per-finding owner ruling. Bundle requests about genuinely ambiguous requirements into at most one request per week and cap study-specific owner time at 30 minutes per week. The coordinator and verifier handle replay, evidence packets and check execution. If verification capacity runs out, stop enrolling and mark pending claims unresolved. Report the achieved sample, the original targets and the reason for any shortfall.