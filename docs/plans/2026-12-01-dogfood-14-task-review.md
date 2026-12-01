# Review of the dogfood-14 task draft (2026-12-01)

A fresh Opus review agent read the first draft (`tl next` and qualified
finding ids) against `assisted` at d7e585d, read-only, with no git and
no runs (129,154 tokens).

Blocking: B1, `status` cannot supply every input of `allowed`'s checks
(the lock, `--attest`, the snapshot, the reports and briefs predicates,
the kept refs); B2, "the command then behaves as stated" overclaimed,
since several commands hit gates outside `allowed`; B3, a finding id may
itself hold `:`, so the qualified form needed a parsing rule.

Important: I1, `status` runs the clients' `--version`; I2, "latest
review" and "newest handoff" were undefined after a back-up; I3, a
precise rule for each command's representative argument; I4, layering:
Format may not import Features, and the facade may not render; I5,
showing qualified ids in `status` without changing `state`; I6, the
findings draft reaches the corrector's brief, and `back-up` republishes
it; I7, the new refusal's place and order. Tests: T1 to T4 (separating
counterexamples, the read-only comparison, missing facts, existing
tests that break). Minor: M1 to M4.

Owner rulings (2026-12-01): verdicts presume the lock, `--attest` and a
passing snapshot, as each command's first check does, and say so (B1);
a qualified id splits at the first `:` when the prefix decodes as an op
id (B3); a Domain `NextReport` with a Format renderer (I4). The rest are
folded into the task.
