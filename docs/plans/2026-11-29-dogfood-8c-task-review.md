# Review of the dogfood-8c task draft (2026-11-29)

A fresh Opus review agent read the first draft of the dogfood-8c task
(`back-up`) against a2f966a, read-only, with no git and no test runs
(234,618 tokens). The coordinator wrote every finding into the task and
brought one product decision to the owner.

Blocking: B1, the command in `src/domain/session.ts` typed with the
back-up targets from `session-events.ts` would close a runtime import
cycle (the targets move to `session.ts`, re-exported); B2, the rules
could not see `backUpTargets` (now `OpenSession.backUpTargets`, set in
`openState`).

Important: I1, the corrector's brief carries only the owner's findings
file, so the R1 fact now names R1 through batch I, `TreeChanged` and
`overrule`; I2, `NoKeptEnd` had no fields and misnamed open's case (now
`NoKeptTree { target }`, a session-filtered lookup shared with status);
I3, each refusal judged only when the one before passes; I4, the hold
first from the log, a `BackUp` branch in `holdExemption` matching target
and keep-count, the rerun restoring the held request's tree; I5, rows for
the rerun's pre-check, the held close, the hold through each Program
entry point, the property test's back-ups and the crash mechanism; I6,
existing tests in `command-restore.test.ts` and the literals; I7,
`BackUpRefused` and `BackUpHeld` named, retry's errors unchanged; I8,
which tree a back-up to a review restores (owner decision); I9, the
target grammar.

Minor: M1 citations; M2 status already shows a held back-up; M3 stale
TSDocs; M4 a back-up to open from an unusable position; M5 finding 7
through the command; M6 targets listed unfiltered (coordinator's call).

Owner ruling (2026-11-29): I8, a back-up to a review restores the tree
it was given (its kept start, equal to its handed tree and to
`reviewedTree` afterwards); an implement or correct target restores its
kept end tree; `open` restores the session's open tree.
