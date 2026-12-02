# Review of the dogfood-17 task draft (2026-12-02)

A fresh Opus review agent read the draft against the code, read-only,
with no git (186,327 tokens). Blocking: B1, the rollout choice left to
the implementer had one option that met the task's own condition; B2,
`findings` undefined for an unusable review; B3, a v0.2.3 fixture that
would send the implementer outside its worktree (the relevant v0.2.3
files are byte-identical to this tree). Important: I1, the installed-pin
rule; I2, the existing tests that break; I3, today's levels and the
"never lower" rule; I4, paths checked before publishing, FIFO-safe; I5,
the CLI parser; I6, the closing request of the brief; I7, the reuse map;
I8, the review's files unrecorded; I9, missing facts. Minor: M1 to M8
(line references, the process gate, the lock held for the whole run, the
leader's start time, a target's log raised by a dev `tl task review`,
the 128 KiB argument limit, no new closed vocabulary, a missing file in
`task status`).

Owner rulings (2026-12-02): the rollout inside `TaskReviewRecorded`
(B1); the review's files with paths and digests (I8); the leader's start
time in `TaskReviewLaunched` (M4). The rest are folded into the task.
The owner was told that a task review holds the project lock for the
whole Codex run, so it runs between session steps, not during one (M3).
