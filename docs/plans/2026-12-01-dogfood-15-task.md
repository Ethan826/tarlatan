# Dogfood-15: no output limit that ends in a signal (v0.2.3)

## Task

A fix for the v0.2.x line (owner, 2026-12-01). On 2026-12-01 a
`back-up` in tarlatan's own dogfood-14 session was refused with
`RestoreRefused`: the restore lists ignored files with `git ls-files
--others --ignored --exclude-standard -z` (`src/runtime/snapshot-refs.ts:213`),
and with `node_modules` in the worktree the output passed `execFile`'s
default limit. The fresh task review
([beside this file](2026-12-01-dogfood-15-task-review.md)) confirmed by
experiment under Bun 1.3.6: `execFile` has a default `maxBuffer` of
exactly 1 MiB for `encoding: "buffer"` and `"utf8"`; a child past it gets
SIGTERM, and the callback reports `code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"`
with stdout cut at 1,048,576 bytes, never the signal. That breaks the
owner's rule that tarlatan never signals, and every target with a large
ignored tree (`node_modules`, `.spago`, build output) hits it on
`back-up` and `retry`. `spawn` with both pipes drained read 50 MiB and
reported the child's own exit.

You work from the tag v0.2.2: the supervisor worktree is on it for this
session. The coordinator forward-ports the change to `main` afterwards.

After this task no module in `src/` uses `execFile`; every process
tarlatan starts has both pipes read to their end, and no size bound ever
leads to a signal.

### Input domain

Every process start in `src/runtime/` at v0.2.2: `git.ts:99` (`startGit`,
which also serves the snapshot's ignored listing, `snapshot.ts:32`, and
the restore's, `snapshot-refs.ts:213`), `processes.ts:46` (`ps`, with
`maxBuffer: maxListingBytes`, 64 MiB, a memory bound: "far above a busy
machine's listing", `processes.ts:31`), and `client-version.ts`
(`<client> --version`), on macOS and Linux. Outputs from a few bytes to
hundreds of MiB, on either stream.

### Owner rulings for this task (do not reopen)

1. **No `execFile`** (owner, review B1). No module in `src/` imports or
   calls `execFile`. `startGit`, the `ps` listing and the version read
   start their child with `spawn`, stdio `["ignore", "pipe", "pipe"]`, an
   explicit environment, and read both pipes to their end with `data`
   handlers, resolving once on `close` with the code or signal the child
   reports. A start that fails (`error`, such as ENOENT) resolves once,
   though `error` and `close` may both fire (see `spawn.ts:156-158`).
   Remove both `execFile` overloads and `ExecFileError` from
   `src/runtime/node-child-process.d.ts`, so the type checker backs up the
   gate.
2. **Detached optional** (owner, review I1). Widen the `spawn`
   declaration only by making `detached` optional (`detached?: true`), so
   git, `ps` and version reads stay in tarlatan's process group as with
   `execFile` today; the client's start in `spawn.ts` keeps
   `detached: true`. Name the widening in the handoff.
3. **Bounds that never signal** (owner, review B2). git keeps everything
   (`startGit`'s contract is unchanged: raw bytes concatenated, then
   strict UTF-8 decoding with the byte order mark kept, `GitCommandFailed`
   with the exit code; never decode chunk by chunk). `ps` and the version
   read keep a bound: they drain both pipes to their end, keep only the
   first N bytes, and on `close` fail with their existing typed error
   (`ProcessReadFailed` for `ps`, the version read's failure) naming the
   bound if more arrived. Nothing closes or pauses a pipe early (closing
   would SIGPIPE the child; pausing hangs). `readProcessesAt` and the
   version read take N as a parameter, so tests use a small one.
4. **The gate.** The process gate (`test/runtime/git-process-gate.test.ts`,
   `process-gate-scan.ts`) gains must-fail cases: an import or call of
   `execFile` anywhere in `src/`; a `maxBuffer`, `timeout` or `killSignal`
   option on a `spawn`; an options object holding a spread
   (`{ ...opts, env }`), which today passes the explicit-environment rule.
   The same three modules may import `node:child_process`, each passing
   `env` explicitly.

### Tests (each fact with a counterexample it must not pass)

Each fact holds for git, `ps` and the version read, and each test fails
on the v0.2.2 module (a mutant that restores `execFile`).

| Fact | Counterexample |
|---|---|
| A child (a fake `git` on the invocation's `PATH`; a program path for `ps` and the version read) that traps TERM and records it to a file, writes at least 4 MiB to stdout, and exits with code 5: the start reports code 5, and no TERM was recorded. | The v0.2.2 module (TERM recorded, a maxBuffer error). |
| The same with 4 MiB on stderr. | stdout only. |
| `startGit` returns all 4 MiB; a multi-byte UTF-8 character split across chunks decodes; invalid bytes still give `undecodableOutput`. | Decoding each chunk. |
| The restore pre-check (`back-up` through the session harness) succeeds on a worktree whose ignored listing passes 1 MiB (about 10,000 ignored files with 100-byte names). | A worktree under 1 MiB. |
| Past its bound, `ps` and the version read fail with their typed error naming the bound, the child exits by its own code, and no TERM or SIGPIPE was recorded. | Closing the pipe at the bound. |
| A program that cannot start gives `GitCommandFailed` with no exit code (and the others' start failures), resolved once. | — |
| A signal from another process is still reported (the test signals only the child it started). | — |
| The gate fails on an `execFile` import, on each forbidden option, and on a spread options object. | The same `spawn` without them. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the review beside this file, and `src/runtime/git.ts`,
   `processes.ts`, `client-version.ts`, `spawn.ts`,
   `node-child-process.d.ts`, `snapshot.ts`, `snapshot-refs.ts`, and their
   tests, with `test/runtime/git-process-gate.test.ts`,
   `process-gate-scan.ts` and `test/program/session-harness.ts`.
3. Test-first. `bun run docs` and `bun run check`.
4. Documentation: the Runtime README (each start's reading and bound) and
   the comment at `git.ts:88`. Do not edit `CHANGELOG.md`.

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list each existing test you changed and why. Expected: the gate's scan
  minimums (`git-process-gate.test.ts:74-77`: `execFile` 1 to 0 and
  `spawn` 0 to 1 for git, processes and the version read) and the
  "passes a process start like its own" cases written with `execFile`.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit; no `git` other than `git status` and `git diff` outside
  a test's own repository. Do not start `claude` or `codex`; never signal
  a process your test did not start.

### Done when

`bun run docs` and `bun run check` pass, the owner's `bun run test`
passes, and every fact above has a test that fails on its
counterexample. The handoff lists every file changed, the declaration
widened, each existing test changed and why, and anything you were
unsure about.
