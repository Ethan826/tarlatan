# Pre-registration (Claude, Opus 5.5), 2026-12-14

Written before reading the other expert's. I am the coordinating agent
for tarlatan and a Claude model, so I have an interest in the result.

## 1. Questions, ranked

1. Reviewer recall by client, holding scope and position fixed: given
   the same tree and the same scope, does one client find more real
   defects, and at what rate of false findings?
2. Whether scope (whole against since-last) explains more of the misses
   than client does. My expectation, stated so it can be refuted: scope
   and position explain most of the gap now attributed to Codex gates.
3. Implementer and corrector quality by client: defects introduced per
   change, rounds to converge, mutant kill rate.
4. Cost and owner attention per converged session by role assignment.
5. Whether answers differ by task kind.

## 2. Measures

- Recall on seeded defects: share of planted mutants a review reports,
  by a script matching findings to mutants by file and line range plus
  a mechanical predicate (see 5). Source: the corpus run's findings.
- Escape: a defect present in a tree a review saw, reported later by
  another review, and fixed. Source: log findings joined to later
  corrections' diffs touching the same file and lines.
- False finding: overruled as wrong with a recorded refutation (a probe,
  a test). Overrules for scope or carry are not false findings. Source:
  overrule notes, labeled per a fixed vocabulary.
- Introduced defects: findings on lines a correction or implement wrote.
  Source: git blame of the tree at the review against launch trees.
- Rounds, grants, gates, owner decisions per session; dollars and tokens
  per launch; mutant kill rate from the coordinator's verifier report.

## 3. Designs

- Observational: every launch, labeled (client, role, scope, position,
  task kind, model, effort, client version). Descriptive only; never
  used alone for a client claim.
- Paired shadow reviews: at each gate, the other client reviews the same
  tree with the same scope; non-binding (the schedule ignores it). Each
  tree is its own control, removing task difficulty.
- Seeded-defect corpus: frozen trees with planted, known mutants,
  reviewed by each client in each scope; the controlled experiment.
- Implementer swaps, few: the same small task done by each client in
  scratch state, reviewed by both clients blind to which implemented.

## 4. Task kinds

Parsing and input boundaries; domain logic; IO and sandbox; docs;
proofs. Multiple labels allowed. Applied by each target's coordinator at
task approval, before any outcome exists, and fixed in the task file.

## 5. Ground truth

Neither expert decides. A seeded defect is true by construction. A
natural finding counts as a defect only with a failing test or probe
that passes after its fix, recorded with the finding; otherwise it is
"unconfirmed" and reported apart, never pooled.

## 6. Analysis

Paired designs analyzed per pair (sign test or exact McNemar on
found/missed); seeded recall as proportions with exact or Bayesian beta
intervals per client and scope; no pooled regression until there are
dozens of pairs. Everything descriptive is reported with counts, not
only rates. Decided now; deviations reported as such.

## 7. Repeatability

Every row carries model, effort and client version. The corpus (trees at
commits, mutants, expected findings, briefs) is versioned and rerun per
model release. It grows from confirmed escapes once fixed.

## 8. Bias

- Me: corpus selection (choosing cases Claude finds), matching rules,
  labeling "false", reading ambiguous results. Safeguards: selection
  rules fixed here; matching by script; labels from a fixed vocabulary
  with evidence; Codex reviews selection and analysis; the owner spot
  checks against cited raw logs.
- The other expert: the mirror image.
- Both: brief wording (the same brief for both clients), and review
  prompts tuned to one client; prompts are versioned and shared.

## 9. What would change my view

If shadow reviews at equal scope show Codex finding confirmed defects
Claude misses in most discordant pairs (say 70% or more of at least 15
discordant pairs), I conclude client matters more than scope, and
recommend Codex for gates regardless of scope. If seeded recall at equal
scope differs by more than its intervals, the same.

## 10. Arbiter

The owner, who has no stake in either vendor and knows the work. For
technical tie-breaks, a model from a third provider, named jointly,
given both positions verbatim.

## 11. Cost

Observational labels: no launches. Shadow reviews: one extra review per
gate (Codex cheap now; Claude about $0.50 to $1). Corpus: about 10 trees
by 3 to 5 mutants, rerun per client and scope, perhaps 40 reviews per
model release. Owner decisions: approving this protocol once, the
arbiter's cases, and the corpus additions in batches.
