# dogfood-50: git that is fast in an editor's sandbox

Owner approval (2026-12-23): the clean git environment gains `TMPDIR`
(ruling 1), and this task runs as drafted, enrolled in the measurement
study. The owner's order of 2026-12-20 names dogfood-50 as "Codex editors running Bun checks". The probes of
2026-12-23 (`research/live/agent-run-tests-tarlatan-2026-12-23.md`)
found that Bun runs in both editors' sandboxes. Two things stand
between an editor and tarlatan's tests: the configuration names no test
command, and git is slow there. This slice is the second. The first is
a configuration edit the coordinator makes at landing (ruling 6).

## The problem, as the code stands (b14e303)

- `cleanGitEnvironment` (`src/runtime/git-environment.ts:68-76`) gives
  every git command five variables and no `TMPDIR`. The pinned and the
  snapshot environments build on it.
- On macOS `/usr/bin/git` is a wrapper that finds the real git and
  caches the answer in the user's temporary directory. In an editor's
  sandbox that directory is refused. The wrapper then falls back to
  `TMPDIR`, and with none it starts `xcodebuild` on every call: 2 to 6
  seconds a call, against 0.02.
- In Codex's sandbox 568 of tarlatan's 900 test files pass, and 326
  time out. With `TMPDIR` passed through in a scratch copy, 868 pass,
  and 13 more on a rerun. The probe's record lists the other 19.
- Four files pin the environment's exact contents:
  `test/runtime/git.test.ts`, `test/runtime/snapshot-git.test.ts`,
  `test/program/git-coverage-commands.test.ts` and
  `test/program/git-coverage-environment.test.ts`.

## The task

Pass tarlatan's own `TMPDIR` to every git command, and change nothing
else about its environment.

## Input domain

- `TMPDIR` set to an absolute path, the ordinary case on macOS: git gets
  the same value.
- `TMPDIR` unset, empty or relative: git gets no `TMPDIR`, as today.
- No other variable of tarlatan's environment reaches git, `TMP` and
  `TEMP` included.

## Rulings (settled)

1. (Owner, 2026-12-23.) The clean git environment gains `TMPDIR`. It stays
   a closed list: the names are fixed in the code, and nothing else is
   inherited.
2. (Coordinator.) The value is read once, where Program wires the
   runners, and injected beside `home`. `git-environment.ts` reads no
   process environment.
3. (Coordinator.) A value that is not an absolute path is left out, with
   no warning: git then behaves as it does now.
4. (Coordinator.) The tests that pin the exact environment change to
   expect `TMPDIR` as well, still by exact equality, and the doc
   comments that count the variables are corrected. No other expected
   output changes.
5. (Coordinator.) Run every shell command from the worktree root, never
   with a working directory inside `.claude/`.
6. (Coordinator; the owner's OK is needed at landing.) The coordinator
   then adds this to `~/.config/tarlatan/tarlatan.json`:

   ```json
   "testCommands": [
     {
       "name": "unit",
       "command": ["bun", "node_modules/vitest/vitest.mjs", "run"],
       "files": ["test/**/*.test.ts"],
       "timeLimitSeconds": 540,
       "maxFiles": 20,
       "example": "test/format/denials.test.ts"
     }
   ]
   ```

   The command starts Vitest with Bun directly, because `bun --bun
   vitest run` falls back to Node in the sandbox without saying so. A
   run is the editor's own feedback; `tl check` stays the gate.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | the clean, pinned and snapshot environments hold exactly today's variables and `TMPDIR` when one is given | a second variable let through, or `TMPDIR` missing from one of the three |
| 2 | with `TMPDIR` unset, empty or relative, the environments are exactly today's | an empty or relative value passed on |
| 3 | production passes tarlatan's own `TMPDIR`: a run of the real wiring under a known value gives git that value | the injected value never wired in |
| 4 | a variable planted in tarlatan's environment, such as `GIT_DIR` or `TMP`, still does not reach git | the environment inherited instead of listed |

## Rules

- Do not loosen, delete or skip an existing test. Expected output
  changes only as ruling 4 says.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, or anything under
  `.claude/` or `tools/prose/`.

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes.
  Where the implementer cannot run the suite, the handoff says so.
- The handoff lists every file changed and why, and maps each test fact
  to its test.
- Before the session closes, the coordinator runs the whole suite of the
  final tree in Codex's sandbox (`codex sandbox`, no model) with ruling
  6's command, and reruns the files that fail by themselves. The only
  files that then fail are among the 16 the probe's record lists apart
  from the 3 that pin the environment, which now pass.
