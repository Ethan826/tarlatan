# Pre-registration brief: comparing coding agents by role and task kind

You are one of two independent experts. Each writes a pre-registration
for the same study without seeing the other's. Afterwards the two are
exchanged, each critiques the other, and a joint protocol is drafted;
disagreements go to the owner or to an arbiter both experts name. Write
only your own pre-registration now.

Both experts have an interest. One is a Claude model (Anthropic), the
other is you, a Codex model (OpenAI), and the study compares the two
clients. Model judges are known to prefer their own outputs. Design
the study so its conclusions do not depend on either expert's judgment,
and say where your own judgment could tilt it.

## The setting

Tarlatan (`tl`) supervises coding agents on a target repository in
sessions. Roles: an implementer writes the change; a reviewer reviews
the tree (scope `whole`, or `since-last`: the diff since the last
review); a corrector answers a review's findings; reviews repeat until
one passes. A "gate" is a whole-tree review by the policy's gate client
that is not the session's first usable review. Findings carry a severity
(`major`, `minor`). The owner rules on findings (overrule = dismiss with
a note), grants extra correction rounds, and closes sessions. Every
launch, outcome, finding, ruling and cost is an event in a durable log
per target. Each role can be Claude Code or the Codex CLI.

Default roles today: Claude implements and corrects; Codex runs the task
review, the first review and the gates; Claude runs the reviews between
(since-last). One session today (tarlatan's "issue-9") swaps them: Codex
implements and corrects, Claude reviews.

Targets: tarlatan itself (TypeScript, Effect), heald (Lean proofs and
TypeScript), the owner's skills repository (shell, Python, Markdown),
waxwing, durable-effect, fourth-out, Pinnule. Tens of sessions so far,
a few more per week.

## What prompts the study

- Observations from two targets: Codex whole-tree gates repeatedly found
  real defects after Claude since-last reviews came back clean, often
  when correction rounds were spent, costing the owner decisions.
- A counterexample (skills): a defect introduced by a correction was
  seen and missed by a Claude since-last review and by a Codex gate, and
  found only by the next Codex gate.
- In these, client, review scope and position in the loop changed
  together, so they are not yet a comparison of clients.
- The owner expects results to shift as new models are released and
  wants repeatability.

## Data available (read-only; read what helps)

- `~/Desktop/tarlatan-runs/dogfood-41/`: an earlier extraction across six
  targets' logs (`extract.py`, `analyze.py`, `data.json`,
  `findings-evidence.md`), done for another purpose.
- `~/Desktop/tarlatan-state/`: tarlatan's own state directory (events
  log, per-launch raw output, handoffs, findings copies).
- `~/Desktop/skills/AUDIT.local.md`, "Tranche 5: maintenance",
  "Measurement record": one session's 11 reviews labeled by client,
  scope and position, with each finding's outcome.
- Tarlatan's source and docs: `~/Desktop/tarlatan` (read
  `docs/how-it-works.md` for the session rules).

## Constraints

- Small samples: tens of sessions, not thousands.
- Cost: Claude usage is the scarcer budget now; Codex has room until
  about 2027-01-11. Owner attention is the scarcest resource of all.
- The work should fit ordinary development, not a separate program.
- Ground truth is hard: a finding is a claim, not a confirmed defect.

## Your pre-registration

Write Markdown with these sections, plainly and specifically:

1. Questions: what the study should answer, ranked.
2. Measures: each with its exact definition and its source in the data.
3. Designs: how comparisons are made so that client is separated from
   scope, position, task kind and model version; what is observational
   and what is controlled.
4. Task kinds: a labeling scheme and who applies it.
5. Ground truth: how defects are established without trusting either
   expert.
6. Analysis: the methods, decided now, and how small samples are
   handled.
7. Repeatability: what is frozen and rerun when models change.
8. Bias: where each expert, yourself included, could tilt the design or
   the reading, and the safeguard for each.
9. What would change your view: results that would make you conclude
   the opposite of what you expect.
10. Your nominee for an arbiter, if the experts disagree, and why.
11. Cost: launches and owner decisions the design needs.

Do not modify any file. End with the pre-registration only.
