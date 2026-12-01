# Review of the dogfood-15 task draft (2026-12-01)

A fresh Opus review agent read the first draft (no output limit that
ends in a signal; v0.2.3) against `main` at ee1cd08 and the v0.2.2
release worktree, read-only, with no git, and ran experiments under Bun
1.3.6 and Node 26 in a scratch directory (99,197 tokens).

Experiments: Bun's `execFile` has a default `maxBuffer` of exactly 1 MiB
for both encodings; a 2 MiB or 20 MiB child got SIGTERM every time; the
callback reports `ERR_CHILD_PROCESS_STDIO_MAXBUFFER`, never the signal,
with stdout cut at 1,048,576 bytes; `maxBuffer: Infinity` read 20 MiB;
an explicit small limit races; `spawn` with both pipes drained read 50
MiB and reported the child's exit; closing our end gave a Node child
SIGPIPE, and pausing the stream hung `close`.

Blocking: B1, the draft's gate would not catch the bug (git takes the
default limit through an options object); B2, "stop reading" either
signals by SIGPIPE or hangs. Important: I1, the v0.2.2 `spawn`
declaration forces `detached: true`; I2, `ps`'s 64 MiB bound is a memory
bound; I3, the tests' counterexamples did not separate old code from
new; I4, missing facts (stderr, split UTF-8, start failures, external
signals); I5, cherry-pick conflicts (main's `client-version.ts`, gate and
declarations differ); I6, existing tests that change. Minor: M1 to M3.

Owner rulings (2026-12-01): no `execFile` anywhere, `spawn` with both
pipes drained (B1); bounds kept by draining to the end and keeping the
first N bytes (B2); `detached` made optional (I1); implement from v0.2.2
and forward-port to `main` (I5). The rest are folded into the task.
