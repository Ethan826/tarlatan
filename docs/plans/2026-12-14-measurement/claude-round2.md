# Claude's revised positions after the mediator's feedback (round 2)

Written before reading Codex's round-2 positions.

The constraint removes every human judge but the owner. What can stand
in for one without letting either expert decide: verdicts that are
mechanical (a witness runs or it does not), checks by both models with
disagreement made visible, and a small random sample the owner spot
checks.

## A. Primary outcome

Concede part: I no longer ask for seeded recall to be co-primary by
default. Propose: the primary outcome is the paired whole-tree outcome
as Codex defined it, but counted only over **witness-confirmed**
defects (below), because without human verifiers a natural finding is
confirmed only by an executable or mechanically checked witness. Seeded
recall is the secondary outcome and the repeatability panel. If fewer
than six paired snapshots reach a confirmed-or-refuted verdict for every
claim by the cutoff, seeded recall becomes the headline and the paired
result is reported as descriptive.

## B. Who verifies

No human verifier. Propose a two-model verification with mechanical
verdicts:

1. Each claim in a blinded packet gets a witness (a failing test, a
   command and its output, a checked counterexample) written by **both**
   models independently, each blind to who made the claim.
2. The coordinator runs every witness on the exact tree and on the fixed
   tree. Confirmed: a witness fails on the reviewed tree and passes once
   the claim's fix is applied, and the other model accepts that the
   witness tests the claim. Refuted: both models' witnesses pass on the
   reviewed tree and both models agree the claim is refuted. Otherwise
   unresolved.
3. Materiality by a fixed checklist (required behavior, proof
   obligation, release check, observable regression), applied by both
   models; disagreement makes it unresolved, never a vote.
4. The owner spot checks a random 10% of confirmed and refuted verdicts
   (at most the 30 minutes a week Codex proposed); a disagreement with
   the owner is published, and if more than one in ten sampled verdicts
   is overturned, the whole verification is reported as unreliable.

## C. Arbiter

The owner, deciding from both positions verbatim with client names
masked where practical. Concede: no third-provider model, since it is
outside the two subscriptions. Disputes the owner does not decide stay
listed as open in the protocol, and the study runs on the narrower
agreed part.

## D. Sample and cutoff

Keep Codex's numbers (12 paired whole-tree snapshots, 12 implementation,
12 correction assignments) as caps, not targets, through 2027-01-10;
report what arrives as Codex specified. Add: the owner may extend the
cutoff only before any result is unblinded, recorded in the protocol.

## E. Cross-review

Concede: drop my proposal of each expert reviewing the other's
selections and analysis, as Codex does not agree and frozen rules make
it less necessary. Replace it with the two-model witness step in B,
which is narrower: each model writes witnesses, neither judges.

## Agreed items the constraint breaks

- Item 6 (ground truth) and item 7 (blinding) assumed a human verifier
  and a coordinator who wrote neither pre-registration. Repair: the
  coordinator (me) prepares packets mechanically (a script strips client
  names, formatting and severity; the owner never needs to), and the
  witness step in B replaces the verifier. My conflict as packet
  preparer is contained because the script is frozen before launch and
  Codex reviews it once.
- Item 9's "second verifier for contested cases": replaced by "both
  models must agree, else unresolved".
