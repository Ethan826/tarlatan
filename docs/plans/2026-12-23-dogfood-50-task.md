# dogfood-50: git that is fast in an editor's sandbox

Owner approval (2026-12-23): the clean git environment gains `TMPDIR`
(ruling 1), and this task runs as drafted, enrolled in the measurement
study. The owner's order of 2026-12-20 names dogfood-50 as "Codex
editors running Bun checks". The probes of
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

Give every git command tarlatan's own temporary directory as `TMPDIR`,
and change nothing else about its environment.

## Input domain

- Tarlatan's temporary directory is what `tmpdir()` of `node:os`
  reports: the value of `TMPDIR` when it is set, as it is on macOS, and
  the runtime's own fallback when it is not. An absolute path goes to
  git as `TMPDIR`, as reported.
- When the reported path is not absolute, git gets no `TMPDIR`, as
  today, with no warning.
- No other variable of tarlatan's environment reaches git. `TMP` and
  `TEMP` are never set for it.

## Rulings (settled)

1. (Owner, 2026-12-23.) The clean git environment gains `TMPDIR`. It
   stays a closed list: the names are fixed in the code, and nothing
   else is inherited.
2. (Coordinator, changed after task review F2 and F4.) There is one
   source: `src/runtime/git-environment.ts`, where `cleanGitEnvironment`
   is built. The 15 places in `src/program/` and `src/runtime/git.ts`
   that make a runner all reach it, so none is rewired and none can be
   missed. The value comes from `tmpdir()`, as in
   `src/runtime/version-home.ts:13`, and not from `process.env`, which
   the process gate allows only in the entry modules. A pure function
   that takes the reported directory builds the environment; the
   exported ones apply it to `tmpdir()`.
3. (Coordinator.) No caller's signature changes. The production
   definition that `test/program/git-coverage-definition.test.ts` pins
   stays as it is.
4. (Coordinator.) The tests that pin the environment's exact contents
   (`test/runtime/git.test.ts`, `test/runtime/snapshot-git.test.ts` and
   `test/program/git-coverage-commands.test.ts`) expect `TMPDIR` as
   well, still by exact equality. `test/program/git-coverage-environment.test.ts`
   compares two runs and checks a subset, so it passes either way: it
   gains a check of `TMPDIR`. Test fixtures that run git with an
   environment of their own, such as `testGitEnvironment` in
   `test/program/change-real-fixtures.ts:158`, may add `TMPDIR`. Their
   assertions and time limits stay. No other expected output changes.
5. (Coordinator.) Every text that lists or counts the variables is
   corrected: the doc comments in `git-environment.ts` and `git.ts`,
   the Runtime README ("Git environment"), and the design
   (`docs/plans/2026-11-14-agent-supervisor-design.md:1410`), which
   records the owner's exception of 2026-12-23.
   Run every shell command from the worktree root, never with a working
   directory inside `.claude/`.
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
   run is the editor's own feedback. The coordinator's full check stays
   the gate, and this session's editors run only the check commands
   their briefs name.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | for a given absolute directory, the clean, pinned text, pinned bytes and snapshot environments hold exactly today's variables and `TMPDIR` with that value unchanged, a trailing slash included | a second variable let through, `TMPDIR` missing from one of the four, or a path tidied on the way |
| 2 | for an empty or a relative directory, the environments are exactly today's, with no `TMPDIR` key | an empty or relative value passed on, or a key with no value |
| 3 | a real git command through the production clean runner sees `TMPDIR` equal to `tmpdir()`, and one through a pinned runner does too | the pure function right and the exported one not using it |
| 4 | in a run of tarlatan's entry with `TMPDIR`, `TMP`, `TEMP`, `GIT_DIR` and an unrelated marker planted, all with different values, git sees the planted `TMPDIR` and none of the other planted values | the environment inherited, or `TMP` used in place of `TMPDIR` |

For facts 3 and 4 a command can report its own environment through an
alias given with `-c`, or through a stand-in for git where the test
already has one.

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

## Task review

Codex task review `my0y74jc-4eroh` (2026-12-23), eight findings, each
checked against the tree and answered here:

- F1 (major): eight files not named. The probe's record now names them.
- F2 (major): production wiring in many places. Ruling 2 uses the one
  function they all reach.
- F3 (major): test fixtures with a git environment of their own. Ruling
  4 lets them add `TMPDIR`.
- F4 (major): no `process.env` in Program. Ruling 2 uses `tmpdir()`.
- F5 (minor): the pinned production definition. Ruling 3: it does not
  change.
- F6 (minor): exact values, absent keys, the bytes runner and planted
  variables. Test facts 1, 2 and 4.
- F7 (minor): the design and the README. Ruling 5.
- F8 (minor): the gate's name. Ruling 6.

### Session record (my0yclxj-jb98j8, 2026-12-23)

Enrolled in wave w2. Implementer draw 2638b0a2: Claude implemented, and
Codex (`gpt-6.2-sol`) ran every review. Corrector draw e6e05d39: Codex.
Claude cost $3.12 (the implementation); Codex used its plan.

- Implement (Claude): `TMPDIR` in the clean git environment, read from
  `tmpdir()` as each command starts, with the tests for facts 1 to 4.
  `tl check` passed (903 files, 7400 passed, 1 skipped). The implementer
  outcome is a success.
- Review 1 (Codex, whole): 1 major, 2 minor, all accepted. The major:
  the test for fact 4 did not run the real command line.
- Correct 1 (Codex): every edit was made, but the handoff said `Work
  incomplete:` because its session could not run the tests, so the
  attempt was unusable. The corrector outcome is recorded as not
  committed. Backed up to review 1 and corrected again under ruling R5,
  which says that tests an editor cannot run do not make the work
  incomplete. The second attempt succeeded, and `tl check` passed.
- Review 2 (Codex, whole): 1 major, 3 minor, all accepted. The major was
  the coordinator's: the sandbox replay had to run on the final tree.
- Correct 2 (Codex), the last of two: the tests accept a relative
  `tmpdir()`, and the empty environment is `Record.empty()`.
- Review 3 (Codex, whole), the gate: 1 major, 1 minor, both overruled
  with the owner's OK. F1 (R8): a runner now takes its arguments and
  identity when the command runs, not when it is built. Both are
  read-only types, and the lint forbids mutation in `src/`, so
  tarlatan's code cannot reach the difference. F2 (R9): the real-git
  test misreads a `TMPDIR` that contains a newline; carried to the
  roadmap. Closed finished with the owner's OK, with no grants.

On the final tree `9d612a29` the coordinator:

- ran `tl check` `my10jvaq-d1wfsn`: passed (903 files, 7400 passed, 1
  skipped);
- checked the three frozen witnesses: all true;
- ran the five test files of review 2's F2 with an absolute and with a
  relative `TMPDIR`: all passed;
- ran the whole suite in Codex's sandbox with ruling 6's command: 889 of
  903 files passed, and the 14 that failed are all among the 16 the
  probe's record lists.

The final check on `assisted` passed: `bun run check`, `bun run docs`,
`bun run recursion` and the suite (903 files, 7400 passed, 1 skipped).
The slice commit's tree is the reviewed tree.
