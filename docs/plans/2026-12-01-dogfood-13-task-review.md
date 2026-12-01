# Review of the dogfood-13 task draft (2026-12-01)

A fresh Opus review agent read the first draft (a usage-limit cutoff
classified `RateLimited`, not counted, retriable, and named by `status`;
to ship as v0.2.2) against `assisted` at 28e961d, read-only, with no git,
comparing files against the v0.2.1 release worktree; one experiment
decoded the two real streams, printing tags only (139,908 tokens).

Blocking: B1, 108 of 110 real results carry `"api_error_status": null`,
so decoding the field as a plain optional number would make every normal
run `Unclassified`; B2, a held retry of a finished attempt had no way to
close; B3, parts 2 and 3 (not counted, retriable) change how the log is
read without moving the store version: v0.2.1 ignores a `StepRetried`
naming a finished attempt and counts corrections differently, and
`back-up` to the preceding step already restores the same tree and
refunds the round.

Important: I1, every role's unusable attempt leaves `AwaitingHandoff`;
I2, the classifier cannot see `rate_limit_event` today (`ClaudeDecoded`
holds only the result and malformed lines); I3, quota holds need an
explicit "not in this task"; I4, the session-line model and its C5 claim
(moot after the scope change); I5, existing fixtures and literals; I6,
the `status` field's shape; I7, cherry-pick: every touched src file is
identical to v0.2.1, but the session harness and CHANGELOG differ.

Minor: M1, wording of the window order; M2, a transient 429 would also
match without `api_error: "usage_limit_reached"`; M3, missing
distinguishing rows; M4, files to read.

Owner rulings (2026-12-01): scope reduced to classification and
`status` (B3; `back-up` stays the way on, so B2 and I4 fall away), and
`usage_limit_reached` required (M2). The rest are folded into the task.
