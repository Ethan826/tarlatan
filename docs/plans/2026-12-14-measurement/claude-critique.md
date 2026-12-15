# Claude's critique of the Codex pre-registration

## Where it is stronger than mine, and I would adopt it

1. **Randomized live role assignment**, in concealed blocks within task
   family and version wave, with the corrector randomized separately
   after the incoming tree is frozen. My "few implementer swaps" had no
   allocation rule and would let me choose which tasks Claude gets.
2. **Blinded evidence.** Source-blind claim IDs, stripped client
   metadata, witnesses chosen before the identity key is opened, and a
   record of any identity guess. My design let me match findings to
   defects knowing who reported them.
3. **Confirmed, refuted, unresolved**, with a witness on the exact tree,
   and materiality judged independently of the reviewer's severity
   label. My "overruled as wrong" leaned on owner overrules, which mix
   scope decisions with refutations.
4. **Thresholds both ways** and a refuted-claim penalty (more than one
   extra refuted claim per four launches leaves the preference open).
   Mine had one threshold, in Codex's favor only.
5. **Scope measured on the same post-correction trees**, both clients
   in both scopes: the cleanest test of my own hypothesis that scope
   explains the gap.
6. **The full attempt history for cost and the active line for
   position**, and unusable launches counted in the main estimate.
7. **Freeze everything before launch** (seed, cutoff, caps, hashes) and
   both a frozen-panel rerun and a fresh cohort per model release.

## Where it is weak or costly

1. **Owner attention.** It needs a coordinator who wrote neither
   pre-registration, and a human verifier familiar with each target,
   plus a second verifier for contested cases. Here the only human is
   the owner, whose attention the brief names as the scarcest resource.
   Its own cap (30 minutes a week) cannot pay for human verification of
   every claim. A design that silently falls back to "unresolved" when
   verification runs out will leave most claims unresolved.
2. **No seeded defects.** Its reference denominator is "independently
   cataloged" defects, which it admits misses what both clients
   overlook, and it has no source of ground truth that is true by
   construction. Planted mutants with known status give recall against
   a known denominator at near-zero verification cost. That is the
   cheapest unbiased instrument available here and the natural
   repeatability panel.
3. **The arbiter.** Naming an outside academic, without asking him,
   brings a real person into a private project and costs time and
   money. The owner, with a third-provider model for technical
   tie-breaks given both positions verbatim, is proportionate.
4. **Twelve paired snapshots and one primary contrast** with
   leave-one-target-out: right in spirit, but at about one gate a week
   per target the cutoff (2027-01-10) will not reach twelve; it should
   say what is reported if it reaches six.
5. **The primary outcome is binary per snapshot** (at least one
   confirmed material defect). Two reviewers who each find one of five
   defects tie. Reference detection (its measure 3) is the better
   primary measure where a denominator exists, as it does for seeded
   defects.
6. **Live randomization of the implementer** costs real work on real
   tranches: a bad draw puts a slice through a client known to struggle
   (for example a Codex editor that cannot run the target's checks on
   one machine). It needs an exclusion rule set in advance for
   operational incompatibility, reported, not a silent fallback.

## What mine covers that it lacks

- A seeded-defect corpus as the controlled, repeatable instrument.
- Growing the corpus from confirmed escapes.
- The coordinator's (my) specific conflict, named: corpus selection.

## What I would change in mine

Adopt items 1 to 7 above; make seeded-defect recall co-primary with
its paired whole-tree outcome; add a refuted-claim penalty; replace my
one-sided threshold with its two-sided rule.

## What I would hold

- The owner as arbiter, with a jointly named third-provider model for
  technical tie-breaks.
- Mechanical scoring (seeded defects) wherever it can replace human
  verification, and human verification only for the paired natural
  findings, budgeted, with a stated sample in advance.
