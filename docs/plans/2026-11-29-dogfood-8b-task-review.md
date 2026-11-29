# Review of the dogfood-8b task draft (2026-11-29)

A fresh Opus review agent read the first draft of the dogfood-8b task
(the session line, the retry and back-up events, the hold, `retry`)
against ffcbe6d, read-only, with no git and no test runs (208,199
tokens). The coordinator wrote every finding into the task and brought
three product decisions to the owner.

Blocking: B1, retry had no injected way to reach the restore (now a
`restorer` capability in `SessionCapabilities`, real in production and
with `repository: true`, scripted otherwise).

Important: I1, `reviewedTree` comes from the reviewer's
`HandoffApproved`, not `SnapshotTaken`, and a review's tree needed one
rule (now the handoff in its `Intended`'s batch, nearest on the line);
I2, the hold as a new state would break `close --interrupted` (now an
`Option` field); I3, a rerun appends no second request; I4, the rules
could not see the kept start (now `CommandChecks.keptStart`); I5, the
facade cannot pick an exit code (owner decision); I6, the event name
`RestoreUnverified` clashed with the restore verdict (owner decision);
I7, the hold also refuses `close --finished` and `--unconverged`; I8,
held-retry tests cannot fail while `Interrupted` refuses everything (now
a hand-built held back-up row, each assertion naming `RestoreHeld`); I9,
no practical unverified setup (now the scripted restorer); I10, the
property test's generator and model were underspecified, and findings 7
and 8 not written out; I11, an unfinished correction counts; I12, the
worktree check for `retry` (owner decision); I13, `openState` and
`lastAttemptState` named; I14, `lastEdit` follows the line; I15, rows for
clearing a rejection, a repeated round number and finding 5.

Minor: M1 a stale line citation; M2 `Rejected` cannot precede a launch;
M3 the reading list; M4 the note's type and a missing `--attest` as a
usage error; M5 exactly one incomplete attempt; M6 the usage hint kept;
M7 the raise test's title, union and count; M8 the held back-up's rule
is this task's; M9 the crash injection named.

Owner rulings (2026-11-29): I5, an incomplete or unverified retry
appends its event and fails with `RetryHeld` on stderr, exit 1; I6, one
unverified event per command, `RetryUnverified` and `BackUpUnverified`;
I12, `retry` requires the startup worktree check.
