# Amendment 1: running the live role assignment (2026-12-16)

Owner's decision, 2026-12-16. This amendment replaces the permuted
blocks of protocol item 5 and correction 5 with an independent draw for
each task, so the owner can move work between clients when usage runs
low. The amendment takes effect at the first draw. Before then, Codex
signs this text, Codex writes the code below, Claude checks that code
(protocol Round 2 E), and the coordinator fills in the key commitment
and commits it.

Codex rejected two earlier drafts on 2026-12-16. Under permuted blocks,
anyone who has seen the first draw of a block of two knows the second,
so the owner could use an opt-out or a ratio switch to send a task to
the client he wanted. Under switches timed by the owner, a live p-value
is not valid. The owner then asked Codex what it would sign, and Claude
wrote this text from Codex's answer (`codex-amendment-1.md`).

## The draw

1. **Mechanism.** Each draw is an independent Bernoulli draw: Codex with
   probability p, Claude otherwise. The coordinator computes it from a
   domain-separated HMAC under the sealed key, keyed by role, wave, and
   draw index, with rejection sampling so that 1/2 and 1/3 are exact.
   Without the sealed key, no one can predict a draw from the draws
   before it.
2. **Binding.** The coordinator freezes the task and its checks before
   an independent Bernoulli draw at the committed p, binds the draw to
   its role, its wave, and the frozen task's ID, and logs it before
   anyone sees it. A retry with the same role, wave, and frozen task ID
   returns the original assignment and receipt. The coordinator keeps
   every draw, including any that a later deviation overrides.
3. **Owner's controls.** p starts at 1/2. The owner may set p to 1/2 or
   1/3, or pause, whenever he judges that usage or availability requires
   it, with no notice, thresholds, or scheduled checks. Before showing
   the next draw, the coordinator logs the change, its time, any usage
   readings or reason, and a new period ID, including on a resume at a
   ratio used before. While draws are paused, the coordinator makes none
   and leaves the queue in its order. Whether or not draws are paused,
   the owner may take any task that has no draw yet out of the study
   immediately.

## Who runs each step

4. **Reviewers.** In an enrolled session, the client that did not draw
   the implementer role runs every production review, the gate included,
   each in a fresh process. For enrolled sessions only, this rule amends
   the clause of protocol item 3 that leaves the production schedule
   unchanged. The study therefore compares two bundled policies: Codex
   implementing with Claude reviewing, and the reverse. The coordinator
   keeps the paired study's outputs isolated from production and from
   the seeded panel, and freezes launch and scoring rules that are the
   same for both clients before the first draw.
5. **Corrector.** For the first eligible correction, the coordinator
   draws the corrector separately, after freezing the incoming tree,
   packet, verified failing witnesses, and round allowance, as
   correction 5 says. The reviewing client keeps its role. When the
   reviewing client and the drawn corrector are the same client, the
   coordinator reports which reviews, the gate included, judged that
   client's own correction.

## Screening, opt-outs, and deviations

6. **Screening.** Before enrollment, the coordinator freezes the intake
   order and the objective compatibility rules. The coordinator logs
   every screened task, its family (protocol item 8), and what happened
   to it.
7. **Opt-outs.** Before a task is drawn, the owner may choose the task's
   roles himself. The coordinator logs the opt-out before showing any
   draw, takes the task out of the live queue, and reports opt-outs by
   family. With each opt-out, the randomized results apply to a narrower
   set of tasks.
8. **Deviations.** The coordinator logs waits, cancellations, overrides,
   times, assigned and actual roles, and fallbacks. The scoring script
   scores the assigned first attempt under correction 5's frozen checks.
   The attempt scores zero after a documented cancellation, after an
   override that displaces it, or if the assigned client did not attempt
   it by the evidence deadline. If none of these conditions applies and
   the scoring evidence is missing, the script marks the attempt
   unresolved. The coordinator reports fallback outcomes separately.
   Until the evidence deadline, the coordinator may record a later
   outcome for the same receipt to update the latest unresolved outcome.
   The live path refuses an update whose number of check slots differs
   from the first outcome for that receipt, or that contradicts any
   value an earlier outcome settled, the commit status included. Once
   the coordinator has recorded success or failure for an attempt, the
   live path rejects a new cancellation, no-attempt, or displacing
   override for it, and returns the existing record when an identical
   deviation is retried. The analysis script scores the latest outcome
   unless a zeroing deviation applies (owner, 2026-12-16).

## Limits

9. **Caps and waves.** Each role has a cap of 12 draws per wave, counted
   across all periods. At the start of each wave, the owner fixes the
   model and effort for both clients for the whole wave. The owner
   approves a new wave's cap before either expert, Claude or Codex, sees
   results (protocol Round 2 D).
10. **Deadlines.** The coordinator makes no draws after 2027-01-10
    23:59:00 and accepts no scoring evidence after 2027-01-24 23:59:00,
    both inclusive, America/New_York time.
11. **Targets.** The coordinator does not enroll Skills tasks, which
    have no package-level test command. Heald, which `study.json`
    excludes from the seeded panel, is part of live enrollment (owner,
    2026-12-16). The historical cohort still includes every target
    (protocol item 2).

## Analysis

12. **Estimate.** This item replaces protocol item 9's randomization
    inference for live assignments. For each role and wave, the analysis
    script averages AY/p − (1 − A)Y/(1 − p) over every draw, where p is
    the probability recorded for that draw, A is 1 for Codex, and Y is
    the as-drawn success bit. The coordinator reports arm counts by
    period, one-arm periods included, and worst-case bounds over
    unresolved outcomes with every draw in the denominator. The live arm
    is secondary and descriptive, and the frozen seeded panel remains
    the primary benchmark. Adaptive stopping, such as the owner's
    pauses, can bias the realized mean, so the coordinator reports no
    p-values for live assignments. As before, the coordinator bases
    protocol item 10's recommendation and guardrail only on the
    whole-tree yield of the paired study on ordinary work.

## Code and freeze

Codex owns the enrollment and analysis code (step 2 plan, Tasks 6 and
8), so Codex writes the change, with tests, and Claude checks it on
synthetic fixtures with known answers before the first draw.

- `enroll.py`: Codex adds a versioned live path beside the legacy API,
  preserves the legacy log's bytes, and bars legacy calls from live
  enrollment. Under one lock, the live path enforces eligibility, queue
  order, pauses, caps, the cutoff, and idempotent retries. It appends
  typed events to a hash chain, verifies the chain, and checkpoints the
  chain's head independently, to detect rollback, before showing each
  draw. It draws as item 1 describes.
- `analyze.py`: Codex replaces the live block test with the summary in
  item 12. The script joins outcomes to draws by receipt and rejects
  repeated scoring evidence for the same receipt, updates that change
  the number of check slots or contradict a settled value, and orphaned
  outcomes.
- Before the first draw, Codex and Claude freeze the schemas and scripts
  together with the Round 2 E fixtures. The tests that run on the
  fixtures cover six cases: a task ID reused across roles; a legacy call
  that attempts live enrollment and is refused; recovery after a crash;
  rollback of the log; a stop that depends on earlier assignments; and
  bounds for one-arm periods.

## Anchor

The independent checkpoint is the `measurement-anchors` branch of the
tarlatan repository on GitHub. For each draw, outcome, and deviation,
the live path takes three steps:

1. It records the event in a pending journal.
2. It pushes a line with the wave, the event count, and the head hash,
   in a commit marked `[skip ci]`.
3. Only after that push succeeds, it appends the event to the local log.

On every read, the live path first validates the local checkpoint. It
then fetches the anchor branch and checks every anchor against the
checkpointed events plus any pending event. It rejects an anchor that
lies beyond that chain, or whose wave, count, head hash, or time differs
from the event at that count. Next it pushes every missing anchor, in
count order. Last, it writes the pending event to the log at the
checkpointed offset and clears the journal. The owner chose this anchor
on 2026-12-16, after a Claude reviewer found that someone could restore
the sealed directory and a local checkpoint together without the live
path detecting it. Until a second Claude review later that day, the live
path wrote each event to the log before the push. If the push then
failed, someone could restore the log to remove a written draw, and the
live path would not detect it.

## Key commitment

The SHA-256 of the sealed assignment key, committed by the coordinator
before enrollment: `64a7800a29798f5b1390a717a2b8f21a9d3e10ca21ec2e4fabe1d703199cd2a5`.