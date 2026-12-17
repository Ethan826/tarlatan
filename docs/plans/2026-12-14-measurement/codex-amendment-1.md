# Codex on amendment 1 (2026-12-16)

Codex's three read-only answers, verbatim. Each ran as codex exec --ephemeral -s read-only.

## Check 1: the permuted-block draft

DO NOT SIGN

1. **“For any task, and for any reason”** and **“They cannot bias the randomized comparison”**. After Claude draws first in a pair, Codex is certain next. After Codex draws in a triple, the remaining slots go to Claude. An owner who sees prior assignments can route tasks by opting out, delaying, or reordering them. Freeze intake order and objective exclusion rules before enrollment. Log every screened task and reason. Exclude genuine pre-draw opt-outs from randomized estimates and report them descriptively. [Permuted-block predictability study](https://www.sciencedirect.com/science/article/pii/0378375894901082)

2. **“At any time, the owner may switch”**. Precommit usage thresholds, decision times, and pause/resume rules. Lock the queue and its order across pauses. Moving a task between regimes changes its Codex probability from ½ to ⅓, and usage can itself depend on earlier assignments. Specify when blocks resume or restart, record readings and transitions, and give periods distinct IDs even when ratios repeat.

3. **“the randomization test permutes within periods”**. Replay the actual assignment mechanism separately by role, preserving family, wave, period, block, and the probabilities of truncated block prefixes. Fixed-period inference requires justified exogenous boundaries. Assignment-dependent switches or stopping need valid replay of those rules or descriptive reporting. Prespecify a standardized as-drawn success difference, weights, uncertainty, and treatment of sparse or single-arm periods. Report arm counts and missing-outcome bounds. Item 10’s 15-point rule and refuted-claim guardrail apply only to paired ordinary-work whole-tree yield, so unequal live allocation does not change them. `analyze.py` currently assumes pairs. [Adaptive randomization inference](https://faculty.washington.edu/nrsimon/ADAPT.pdf)

4. **“it is analyzed under the assignment that was drawn”**. Retain every draw, including waits, cancellations, and overrides. Record the assigned and actual roles, timing, reason, and fallback. Freeze follow-up and scoring for unattempted or undocumented runs. A fallback cannot rescue the assigned first attempt under correction 5.

5. **“The other client runs every review”**. Define the live contrast as assignment to an implementer–reviewer combination. Freeze what happens when the independently drawn corrector is also the reviewer, including at the gate. Explicitly amend item 3 wherever this changes the production schedule. Preserve correction 5’s separate sequence, frozen tree, packet, witnesses, and round allowance.

6. **“Once a role reaches its cap”** and **“outside the trial too”**. State which role stops and whether a new wave renews Round 2 D’s approved cap. Count draws across periods, including deviations. Define the exact cutoff and late follow-up. Apply target exclusions to the relevant prospective cohorts while retaining item 2’s all-target historical coverage.

7. **“calls `next_assignment`”** and **“periods recorded in the hash-chained log”**. Implementable, but insufficient as specified. The current API returns only a client, the reader assumes every row is a draw, and `eligible` is advisory. Use typed events under the same lock and hash chain, bind draws to frozen task IDs, and return the matching index/hash on retries. Preserve legacy bytes and caller behavior. Freeze and reciprocally check enrollment and analysis before launch under Round 2 E. Test both ratios, incomplete blocks, repeated periods, pause and opt-out bypasses, role independence, cap and cutoff boundaries, concurrent and interrupted retries, legacy logs, tampering and rollback checkpoints, and exact inference against hand-enumerated cases. Commit the key digest before enrollment and restrict key access.

## Check 2: the independent-draw draft

DO NOT SIGN

1. **“For any task … for any reason.”** Freeze intake order and objective compatibility rules. Log every screened task, its family, and any exclusion or owner opt-out before revealing its draw. Report opt-outs descriptively. Concealed independent draws prevent routing to a known next client. Discretionary opt-outs still change which tasks the comparison represents.

2. **“At any time, the owner may set p.”** Keep ½, ⅓ and pause. Freeze usage thresholds, decision times and resume rules. Commit each transition and its readings before revealing another draw. Preserve queue order and distinct period IDs across pauses and repeated ratios. Each eligible draw uses the probability committed before its reveal.

3. **“The test is exact for the first period”** and **“weighted by the inverse of each draw’s recorded probability.”** Per role and wave, report the mean of \(AY/p-(1-A)Y/(1-p)\), with \(A=1\) for Codex and \(Y\) the as-drawn success bit. Include one-arm periods, counts and worst-case missing-outcome bounds. Adaptive stopping can bias this realized mean, so report it descriptively. Use an exact two-sided sharp-null test only for a prospectively fixed roster and horizon. Enumerate Bernoulli assignment vectors with their probability masses and inclusive absolute-statistic tails. Omit adaptive-period p-values. In an exhaustive 12-draw example, assignment-dependent stopping raised nominal 5% rejection to 7.08% even at constant p. Item 10 and its guardrail stay with paired ordinary-work whole-tree yield.

4. **“The report gives the result both ways.”** Retain every draw and log waits, cancellations, overrides, assigned and actual roles, times and fallbacks. Apply correction 5’s frozen checks. A documented override, cancellation or failure to attempt by the deadline scores zero. Missing evidence stays unresolved. Tabulate fallback outcomes separately.

5. **“The other client runs every review”** and **“the reviews … stay with the reviewing client.”** Amend item 3’s production-schedule clause for enrolled sessions. Keep paired study reviews isolated. Use symmetric launch and scoring rules. Label implementation as a bundled implementer–reviewer policy and correction as a separate contrast among eligible frozen packets. Use fresh reviews and disclose when a reviewer judges its own client’s correction, including at the gate.

6. **“until 2027-01-24”** and **“the targets that `study.json` excludes.”** Accept the separate 12-draw role caps and prior approval for new-wave caps. Freeze inclusive America/New_York timestamps of January 10 at 23:59:00 for draws and January 24 at 23:59:00 for evidence. Name Heald and Skills explicitly and preserve all-target historical coverage.

7. **“typed events … in one hash-chained log.”** Freeze versioned schemas, queue transitions, role/wave/task retry identity, outcome joins, exact keyed sampling, digest verification and an independent rollback checkpoint. Preserve legacy bytes and callers while barring legacy calls from live enrollment. Freeze scripts and reciprocal fixtures under Round 2 E. Add fixtures for cross-role task reuse, legacy bypass, crash recovery, adaptive stopping and weighted one-arm results.

## Check 3: what Codex would sign, given the owner's needs

**SIGN.** Keep concealed independent draws and let the owner pause or resume immediately, without notice, fixed thresholds, or scheduled checks. When Codex needs relief, pause and route work outside the draw. Lowering Codex’s editing odds can still leave it reviewing Claude-led sessions. Every live draw gives both clients a chance. Equal totals and an exact live p-value are incompatible with this design’s discretionary stopping. For an exact sharp-null test, use a separate prospectively fixed roster, horizon, and probabilities, with every assignment retained and scored.

### Replacement amendment text

**Draw and screening (§§1–3, 6–7).** Start with Codex probability \(p=½\). The owner may switch to \(½\), \(⅓\), or pause at any time based on usage or availability. Before the next reveal, record the change, timestamp, available readings or reason, and a new period ID, including on resume at a previously used ratio. Pause consumes no draws and preserves queue order. The owner may route undrawn work outside the study immediately. Record each opt-out before reveal, retire it from the live queue, and report it by family. Opt-outs narrow the population represented.

Freeze intake order and objective compatibility rules. Log every screened unit, family, and disposition. Freeze the task and its checks before an independent Bernoulli draw at the committed \(p\). Bind each draw to role, wave, and frozen unit ID. Retries return the original assignment and receipt.

**Roles and deviations (§§4–5, 8).** In enrolled sessions, the other client runs every production review, including the gate, in a fresh process. This amends item 3’s production-schedule clause. Implementation compares bundled implementer–reviewer policies. Draw the first eligible corrector separately after freezing the incoming tree, packet, verified failing witnesses, and round allowance. Keep the reviewer assignment and disclose when it reviews its own client’s correction, including at the gate. Freeze symmetric launch and scoring rules. Keep paired study outputs isolated from production and the seeded panel.

Retain every draw. Log waits, cancellations, overrides, timestamps, assigned and actual roles, and fallbacks. Score the assigned first attempt under correction 5’s frozen checks. A documented cancellation, override that displaces the assigned attempt, or failure to attempt by the evidence deadline scores zero. Missing scoring evidence stays unresolved. Report fallback outcomes separately.

**Limits (§§9–11).** Cap each role at 12 draws per wave across all periods. Freeze model and effort per wave. New-wave caps need owner approval before either expert sees results. Draws close at 2027-01-10 23:59:00 and evidence closes at 2027-01-24 23:59:00, both inclusive in America/New_York. Heald and Skills are outside live enrollment. Historical coverage includes all targets.

**Analysis (§12 and item 9).** The live arm is secondary and descriptive. For each role and wave, average \(AY/p-(1-A)Y/(1-p)\) over every draw, with \(A=1\) for Codex and \(Y\) the as-drawn success bit. Report arm counts by period, including one-arm periods, and worst-case bounds over unresolved outcomes using all draws as the denominator. Adaptive stopping can bias the realized mean. Omit live p-values. The frozen seeded panel remains the primary benchmark. Paired ordinary-work whole-tree yield alone governs item 10’s production recommendation and guardrail.

**Code and freeze.** In `enroll.py`, add a versioned live path beside the legacy API and preserve legacy bytes. Under one lock, enforce eligibility, queue order, pause, cap, cutoff, and idempotent retries. Append typed events to a verified hash chain and checkpoint its head independently before reveal. Sample with domain-separated HMAC by role, wave, and index, using rejection sampling for exact probabilities. Commit the sealed key’s digest before enrollment. Bar legacy calls from live enrollment. In `analyze.py`, replace the live block test with the summary above. Join outcomes by draw receipt and reject duplicates or orphan records. Freeze schemas, scripts, and Round 2 E fixtures for cross-role reuse, legacy bypass, crash recovery, rollback, adaptive stopping, and one-arm bounds before the first draw.

The shell check hit “can't create temp file for here document: operation not permitted.” An in-memory check verified a two-draw stopping-bias example and 64 three-draw bound cases.

## Sign-off checks on the written amendment

### Pass 1

DO NOT SIGN

1. “HMAC, under the sealed key, of the role, the wave, and the draw’s index” → “domain-separated HMAC under the sealed key, keyed by role, wave, and draw index.” In item 2, replace “before the draw” with “before an independent Bernoulli draw at the committed p.”

2. “The coordinator runs the paired study’s reviews separately from production and from the seeded panel. Launch and scoring rules are the same for both clients.” → “Keep paired study outputs isolated from production and the seeded panel. Freeze symmetric launch and scoring rules before the first draw.”

3. “The attempt scores zero if the owner or the coordinator canceled it, if the owner overrode the draw before the attempt, or if the assigned client did not attempt it by the evidence deadline.” → “A documented cancellation, override that displaces the assigned attempt, or failure to attempt by the evidence deadline scores zero.”

4. “the first wave is claude-opus-5-5 with gpt-6.3-astra at medium effort, as in `study.json`” → Delete this clause. Check 3 requires freezing model and effort per wave.

5. “The live arm is secondary.” → “This section replaces protocol item 9’s randomization inference for live assignments. The live arm is secondary and descriptive. The frozen seeded panel remains the primary benchmark.” In the formula, replace “p” with “the probability recorded for that draw.”

6. “leaves the legacy API’s code unchanged” → “preserves legacy bytes.” Replace “saves the chain’s head outside the log” with “checkpoints the chain’s head independently to detect rollback.”

### Pass 2

DO NOT SIGN

1. “preserves the legacy API's bytes; the legacy API cannot make live draws” → “preserves legacy bytes and bars legacy calls from live enrollment.” The restriction applies at enrollment, before a draw is possible.

2. “a legacy call that bypasses the live path” → “a legacy call that attempts live enrollment and is rejected.”

3. “If the scoring script finds no scoring evidence, it marks the attempt unresolved.” → “If none of the zero-score conditions applies and scoring evidence is missing, the script marks the attempt unresolved.”

4. “Because the owner can stop or pause at will, the realized mean can be biased, so the coordinator reports no p-values for it.” → “Adaptive stopping can bias the realized mean. The coordinator reports no p-values for live assignments.”

### Pass 3

DO NOT SIGN

1. Replace “If the coordinator asks again for the same task, the live path returns the same draw and receipt.” with “A retry with the same role, wave, and frozen task ID returns the original assignment and receipt.” The current wording can reuse an implementer draw for a separately randomized corrector.

2. Replace “Codex adds a versioned live path and preserves the legacy API's bytes, and live enrollment refuses calls through the legacy API.” with “Codex adds a versioned live path beside the legacy API, preserves legacy bytes, and bars legacy calls from live enrollment.” This makes preservation apply to existing legacy data.

### Pass 4

SIGN

## Item 11: Heald in the live arm (owner, 2026-12-16)

SIGN

Heald’s parser work can enter under the same pre-draw compatibility and runnable-check rules as other tasks. Including it changes the task mix represented by the descriptive live estimate. Correction: amendment 1 uses independent draws by role and wave. Task family is recorded before assignment. I verified that the list reflow changed only whitespace outside item 11.


## Items 8, "Code and freeze", and "Anchor": second-review changes (2026-12-16)

SIGN

Signed on the fourth pass, against measurement commit `5055581`. The
first three passes objected: the text overstated outcome-update checks
and anchor recovery, and the third pass found that the code compared an
update only with the previous outcome and matched anchors by count and
hash alone. Codex tightened the code in `5055581`, and this pass found
that the outcome, deviation, analysis, and anchor descriptions match it
and that all six hashes in `wave-1/frozen-scripts.md` match the
committed files.
