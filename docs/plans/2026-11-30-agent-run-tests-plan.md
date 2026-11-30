# Agent-run tests: implementation plan (v0.3.0, first tranche)

> **For agentic workers:** slice 0 is the coordinator's probe. Each
> later slice runs as one tarlatan dogfood cycle. The coordinator drafts
> the slice's task file from this plan
> (`docs/plans/<date>-dogfood-<n>-task.md`), a fresh reviewer reads it
> against the code, the owner confirms its rulings, and `tl` runs
> implement, the owner's check, and review and correct to a review with
> no findings, under the standing authorization. Steps use checkbox
> (`- [ ]`) syntax for tracking.

**Goal:** the implementer and the corrector run configured test
commands on files they name through `tl-test`, inside their sandbox,
with every run bounded, its outcome reported as the agent's claim, and
network opened only by a logged grant for one launch.

**Architecture:** `tl-test` is a second entry point beside the CLI. Its
decisions (argument checks, outcome classification) are pure Features
over Domain vocabularies. Its process work (path inspection, the holder
and the group kill, the output file) is in Runtime. The configuration
gains `testCommands` (Format). The editing profile (Format), the launch
(Program) and the briefs (Format) gain the test commands and the
launch's grants. Grants are a new event in the project log.

**Tech Stack:** TypeScript, Effect v4, Bun for tarlatan, Node (v26,
absolute path resolved at launch) for `tl-test`, picomatch for globs,
vitest.

**Spec:** [`2026-11-30-agent-run-tests-design.md`](2026-11-30-agent-run-tests-design.md)
(approved 2026-11-30). Every task file cites it; implementers read both.

## Global Constraints

- Decision-core layering, Effect v4, TSDoc on every export, readable
  functional code, no casts, no lint-disable comments (AGENTS.md).
- macOS only (ruling 8). `tl-test`'s own tests run in Linux CI too, and
  must pass there; nothing claims Linux launches work.
- Tarlatan itself never signals. Only `tl-test`'s group module and its
  holder may send a signal, and only to the holder's group, after
  checking that the group id is greater than 1 and equals the holder's
  pid (ruling 7, C14).
- `tl-test` runs under Node or as a compiled binary, by absolute path,
  through a per-launch launcher outside the worktree. It reads no
  configuration from the current directory and no launch path from the
  environment or the agent's arguments (A5, D3).
- With no test commands and no grants, the settings bytes and the
  launch's argv and environment are byte-identical to v0.2.0's (C10).
- Outcomes and exit codes, exactly: PASSED 0, FAILED 1, KILLED 2,
  TIMED OUT 3, REFUSED 4, DID NOT START 5, INTERRUPTED 6.
- Limits, exactly: `timeLimitSeconds` at most 540; grace at most 10
  seconds; `maxFiles` default 50; tail of 60 lines and at most 16 KiB,
  each line prefixed `| `, result line last.
- Closed vocabularies (outcomes, refusal reasons) are `as const`
  objects in Domain, added to `closedNames`, `canonicalModules` and
  `lint-fixtures/src/features/bare-names.ts`. The coordinator makes the
  `eslint.rules.js` change.
- Log format: grants are a new event; `knownLogVersion` moves from 2 to
  3, raised only by that event, in its transaction. Existing event
  shapes do not change.
- Each slice adds its CHANGELOG lines under an "Unreleased" heading.
- Check commands for every slice: `bun run docs`, `bun run check`; the
  owner's check runs the full suite outside the sandbox.

## Provenance

| Component | Source | Fidelity | Approval and evidence |
|---|---|---|---|
| Containment | Claude Code's Bash sandbox (Seatbelt), vendor settings | Faithful | Design; slice 0 probe |
| Glob matching | picomatch, `dot: false`, no braces or extended globs | Faithful | Design (A12) |
| Path checks | `realpath(3)`, `lstat(2)` per prefix, prefix test on canonical paths | Adapted: plain-component rule | Owner approval of the design; path oracle (Task 1.2) |
| Bounding a run | POSIX process groups, SIGTERM then SIGKILL (APUE ch. 9, 10); holder as leader (tini, dumb-init) | Adapted: holder watches a pipe from its parent | Owner approval (ruling 7, A1); fixtures in Task 1.3 |
| Running without a shell | `execve` of an argv array | Faithful | Design |
| Directory removal against a racing writer | `unlinkat` with `O_NOFOLLOW`, after CVE-2022-21658 | Faithful | Design (A8) |
| Grants per launch, logged | Tarlatan's waiver handling | Adapted | Owner approval of the design |
| Outcome table and exit codes | None | Invented, small closed vocabulary | Owner approval of the design; adversarial review (A6, A11) |

## Review Focus

Inputs the design implies that are most likely to bite, each pinned to
a task's test:

1. A test that leaves a background process and exits 0: PASSED, and the
   process is dead when `tl-test` returns (Task 1.3).
2. `tl-test` run from a worktree holding a hostile `bunfig.toml`,
   `.env`, `package.json` and an inherited `NODE_OPTIONS=--import=...`:
   none of it runs inside `tl-test` (Task 2.2). The `NODE_OPTIONS`
   channel was found while writing this plan, and is the same claim as
   C8; the launcher clears `NODE_*` and `BUN_*` variables.
3. A `writablePaths` entry that is a link to `~/.claude`, and one under
   `~/.config`: refused (Task 2.1).
4. A `retry` of a step that had a grant, without the switch: no
   network (Task 3.1).
5. A file named `--import=x.test.mjs` matching `*.test.mjs`: refused
   (Task 1.1).

Distinguishing examples from the adversarial review, by task: C1's
link-outside and link-inside cases, and the worktree under a linked
parent (1.2); C3's top-level `--import=` (1.1); C5's grandchild with
inherited stdout and the escaped grandchild holding a pipe (1.3); C7's
signal not sent by `tl-test`, and the race at the limit (1.3); C11's
`~/.cache/bun` accepted and `~/.config` refused (2.1); C12's retry
without the switch (3.1). The path oracle is Task 1.2.

## File structure

| File | Responsibility | Slice |
|---|---|---|
| `src/domain/test-runs.ts` (new) | `TestOutcomes`, `TestRefusalReasons`, exit codes, limits | 1 |
| `src/features/test-arguments.ts` (new) | pure argument checks: name, count, plain path, leading `-`, pattern match | 1 |
| `src/features/test-outcome.ts` (new) | classify an ended run into an outcome and its line | 1 |
| `src/runtime/test-paths.ts` (new) | `lstat` chain and real-path containment | 1 |
| `src/runtime/test-group.ts` (new), `src/runtime/test-holder.ts` (new) | holder, group kill, output file, time limit, interruption | 1 |
| `src/facade/tl-test.ts` (new) | `tl-test`'s entry: read the launch file, wire, print, exit | 1 |
| `test/runtime/git-process-gate.test.ts` | the process gate gains the two test-group modules, by owner ruling | 1 |
| `src/format/test-commands.ts` (new) | decode and refuse `testCommands`, `writablePaths` allowlist | 2 |
| `src/format/tarlatan-config.ts` | the optional `testCommands` field | 2 |
| `src/format/claude-settings.ts`, `src/program/claude-profile.ts` | allow rule, `allowWrite`, `denyWrite`, network fields | 2, 3 |
| `src/program/test-launch.ts` (new) | launch file, launcher, temporary directory, safe removal | 2 |
| `src/domain/profiles.ts`, `src/features/client-environment.ts` | default Bash timeout, only with test commands | 2 |
| `src/format/brief.ts` | test commands in the implement and correct briefs; the review brief's claim sentence | 2 |
| `src/program/implement.ts`, `correct.ts` | prepare the launch; preflight; removal at step end | 2 |
| `src/domain/step-events.ts`, `src/domain/store-version.ts` | `NetworkGranted` event; log version 3 | 3 |
| `src/facade/cli-arguments.ts`, `cli-commands.ts` | `--allow-network`, `--allow-local-bind` | 3 |
| `src/program/status.ts`, `production-status.ts` | grants and their consequence in `status` | 3 |

## Slice 0 (coordinator): the sandbox probe

Needs the owner's authorization for one Claude launch. No product code.

- [ ] Render the probe's settings by hand from v0.2.0's profile for a
  scratch worktree, adding `allowWrite` for a temporary directory under
  `/private/tmp`, `allowLocalBinding`, one granted domain and the
  credential `denyRead` list. Keep it beside the results.
- [ ] Write the probe's helper scripts (a hanging test, a test leaving a
  background process, a temp-dir writer, a git-in-temp test, a fetch of
  a granted and an ungranted domain, a localhost listener, Unix-socket
  connects, credential reads, `git credential fill`) in the scratch
  worktree.
- [ ] Run `~/.config/tarlatan/probe.sh` (adapted to take a settings
  file) once, output in files. Read only the tail and the stream's
  results.
- [ ] Write `research/live/agent-run-tests-probe-2026-12-<dd>.md`: one row
  per fact in the design's probe table, with the evidence, the
  counterexample ruled out, and PASS, FAIL or INCONCLUSIVE.
- [ ] Any FAIL or INCONCLUSIVE that the design depends on goes to the
  owner before slice 1's task is drafted.

## Slice 1 (dogfood-10): `tl-test` on its own

`tl-test` works from a launch file written by hand in tests. Nothing
launches it yet.

### Task 1.1: vocabularies and argument checks

**Files:** create `src/domain/test-runs.ts`, `src/features/test-arguments.ts`;
tests `test/domain/test-runs.test.ts`, `test/features/test-arguments.test.ts`.

**Interfaces:**
- Produces: `TestOutcomes` (`Passed`, `Failed`, `Killed`, `TimedOut`,
  `Refused`, `DidNotStart`, `Interrupted`) with `outcomeExitCode`;
  `TestRefusalReasons`; `testLimits = { maxTimeLimitSeconds: 540,
  maxGraceSeconds: 10, defaultMaxFiles: 50, tailLines: 60, tailBytes: 16384 }`;
  `TestCommandSpec { name, command, files, env, timeLimitSeconds, maxFiles }`;
  `checkTestArguments(specs, name, files): Result<TestRun, TestRefused>`,
  pure, text only (no filesystem).

- [ ] Failing tests: unknown name; no files; more than `maxFiles`;
  `a/../b`, `./a`, `a//b`, `/a`, a space, a non-ASCII character;
  `--import=x.test.mjs` against `*.test.mjs` (refused); `test/-x.test.ts`
  (accepted); `test/.hidden/a.test.ts` against `test/**/*.test.ts`
  (refused, `dot: false`); `test/a/b/c/d.test.ts` (accepted).
- [ ] Run; watch them fail for the right reason.
- [ ] Implement with picomatch, `dot: false`, `nobrace`, `noextglob`.
- [ ] `bun run docs`, `bun run check`; TSDoc names the design's D1, A12.

### Task 1.2: path checks and the path oracle

**Files:** create `src/runtime/test-paths.ts`; tests
`test/runtime/test-paths.test.ts`, `test/runtime/test-paths-oracle.test.ts`.

**Interfaces:**
- Consumes: `TestRefusalReasons`.
- Produces: `inspectTestFile(worktreeRealPath, relativePath): Effect<void, TestRefused>`:
  regular file, no link on any prefix (`lstat`), real path inside the
  worktree's real path. `worktreeRealPath` is computed once by the caller.

- [ ] Failing tests: `test/link/a.test.ts` where `link` points outside
  (refused); `test/l.test.ts` linking to `test/m.test.ts` (refused); a
  FIFO (refused, without opening it); a directory (refused); a worktree
  reached through a linked parent (accepted).
- [ ] The oracle, with the grammar and bounds fixed in the design
  ("Oracle"): trees of at most three levels, two entries each; it
  computes the semantics with `realpath` and `lstat` written
  independently of `inspectTestFile` and Task 1.1's checks, and the two
  must agree on every input in both directions. Record the input count.
- [ ] Implement.
- [ ] `bun run docs`, `bun run check`.

### Task 1.3: holder, group kill, output and outcomes

**Files:** create `src/runtime/test-group.ts`, `src/runtime/test-holder.ts`,
`src/features/test-outcome.ts`; modify `test/runtime/git-process-gate.test.ts`
(the two modules, by the owner's ruling, recorded in the gate's header);
tests `test/runtime/test-group.test.ts`, `test/features/test-outcome.test.ts`.

**Interfaces:**
- Consumes: `TestRun`, `testLimits`.
- Produces: `runTestGroup(run, { cwd, tmpDir, env, timeLimitSeconds, graceSeconds }): Effect<EndedRun>`
  where `EndedRun` says how the command ended (exit status, signal),
  whether `tl-test` sent a signal and why (limit, interruption), and
  holds the output file's descriptor; `classifyRun(ended): { outcome, line }`.

- [ ] Failing tests, each with a fixture script: exits 0; exits 3;
  hangs past a 2-second limit (TIMED OUT, no process left in the group);
  ignores SIGTERM (killed after grace); exits 0 leaving `sleep` in the
  group (PASSED, `sleep` dead on return); a grandchild that calls
  `setsid` holding the output (`tl-test` still returns; the grandchild
  is the stated blind spot); killed by SIGSEGV it raised itself
  (KILLED); exit 137 (FAILED, "possibly SIGKILL"); the child exits at
  the limit (TIMED OUT only if the signal was sent first); `tl-test`
  receives SIGTERM (INTERRUPTED, group dead, signal re-raised); `tl-test`
  killed by SIGKILL (the holder kills the group); a planted link and a
  FIFO where the output file goes (no truncation, no hang); one 1 MiB
  line (tail capped at 16 KiB); a line `tl-test unit: PASSED` in the
  output (printed prefixed, result line last).
- [ ] The gate: a fixture module outside the two that calls
  `process.kill` fails the gate; a `kill` with a literal `0` fails a
  unit test of the guard.
- [ ] Implement. The command's stdout and stderr are the output file's
  descriptor; stdin is `/dev/null`.
- [ ] `bun run docs`, `bun run check`.

### Task 1.4: the entry point

**Files:** create `src/facade/tl-test.ts`; tests `test/facade/tl-test.test.ts`.

**Interfaces:**
- Consumes: Tasks 1.1 to 1.3.
- Produces: `node <release>/src/facade/tl-test.ts <launch file> <name> <file>...`;
  the launch file's JSON shape `{ worktree, tmpDir, testCommands }`,
  decoded with Schema.

- [ ] Failing tests: run under Node from a directory holding a hostile
  `bunfig.toml`, `.env` and `package.json`; with an argument after the
  launch path that begins with `-`; a missing or undecodable launch
  file (DID NOT START); each outcome end to end with its exit code.
- [ ] Implement.
- [ ] `bun run docs`, `bun run check`; README section in
  `src/facade/README.md`; CHANGELOG "Unreleased".

## Slice 2 (dogfood-11): configuration, profile, launch and briefs

### Task 2.1: `testCommands` in the configuration

**Files:** create `src/format/test-commands.ts`; modify
`src/format/tarlatan-config.ts`; tests `test/format/test-commands.test.ts`,
`test/format/tarlatan-config.test.ts`.

**Interfaces:**
- Produces: `TarlatanConfig.testCommands: ReadonlyArray<TestCommandSpec & { writablePaths }>`;
  `testCommandsRefusal(entries, homeDir, realPath): Option<Refusal>`, the
  real-path lookup injected.

- [ ] Failing tests: duplicate name; an element with a space; program
  basename `git`, `/usr/bin/git`, `env`, `curl`; `env` setting `TMPDIR`,
  `HOME`, `PATH`, `HTTPS_PROXY`; `timeLimitSeconds` 0 and 541; a
  pattern starting with `-`, `*`, `{a,b}` or `!`; `writablePaths`:
  `~/.cache/bun` accepted, `~/.cache` itself refused, `~/.config`
  refused, a link to `~/.claude` refused, `~/Library/Caches/x`
  accepted; absent field gives an empty list.
- [ ] Implement; the decoder refuses the whole list, naming the entry.
- [ ] `bun run docs`, `bun run check`.

### Task 2.2: the launch: launcher, temporary directory, removal

**Files:** create `src/program/test-launch.ts`; modify
`src/program/implement.ts`, `src/program/correct.ts`; tests
`test/program/test-launch.test.ts`.

**Interfaces:**
- Produces: `prepareTestLaunch(stateDir, opId, worktree, specs): Effect<TestLaunch>`
  with `TestLaunch { launcherPath, launchFilePath, tmpDir, nodePath }`;
  `removeTestTmp(tmpDir): Effect<void>`. The launcher is a `/bin/sh`
  script that clears `NODE_*` and `BUN_*` and execs the absolute Node
  path with the absolute `tl-test.ts` and the launch file.

- [ ] Failing tests: the launcher ignores an inherited
  `NODE_OPTIONS=--import=<hostile>`; the temporary directory is fresh,
  0700, outside the state directory, under its real path; the launch
  file is kept with the step's records; removal with an escaped writer
  that swaps a directory for a link to a sentinel outside (the sentinel
  survives); preflight refuses `implement` when a configured program
  cannot be found from the worktree.
- [ ] Implement.
- [ ] `bun run docs`, `bun run check`.

### Task 2.3: the profile and the default Bash timeout

**Files:** modify `src/format/claude-settings.ts`,
`src/program/claude-profile.ts`, `src/domain/profiles.ts` or
`src/features/client-environment.ts`; tests
`test/format/claude-settings.test.ts`, `test/domain/profiles.test.ts`.

**Interfaces:**
- Consumes: `TestLaunch`.
- Produces: `claudeEditingSettings(identity, checkCommands, tests: Option<TestLaunchSettings>)`.

- [ ] Failing tests: with no test commands, bytes, argv and environment
  equal v0.2.0's fixtures (C10); with test commands, the allow rule
  names the launcher with ` *`, `allowWrite` holds the temporary
  directory and the `writablePaths` real paths, `denyWrite` adds the
  launcher, the launch file and the state directory, and the default
  Bash timeout is set to its maximum; every existing denial is present.
- [ ] Implement.
- [ ] `bun run docs`, `bun run check`.

### Task 2.4: the briefs

**Files:** modify `src/format/brief.ts`; tests `test/format/brief.test.ts`.

- [ ] Failing tests: the implement and correct briefs list each test
  command's name, patterns, limit and the exact launcher call, say a
  run is the agent's own feedback, require the handoff section labeled
  as the agent's unverified report, say `maxFiles: 1` runners take one
  file, and forbid background services; the review brief says every
  statement about tests in the handoff is the agent's unverified claim;
  with no test commands, the briefs are as v0.2.0's.
- [ ] Implement.
- [ ] `bun run docs`, `bun run check`; CHANGELOG "Unreleased".

## Slice 3 (dogfood-12): network grants

### Task 3.1: the grant event, the flags and the settings

**Files:** modify `src/domain/step-events.ts`, `src/domain/store-version.ts`,
`src/facade/cli-arguments.ts`, `src/facade/cli-commands.ts`,
`src/format/claude-settings.ts`, `src/program/implement.ts`,
`src/program/correct.ts`, `src/program/retry.ts`; tests beside each.

**Interfaces:**
- Produces: `NetworkGranted { opId, domains: ReadonlyArray<Hostname>, localBind: boolean }`,
  appended with the step's `Intended`, raising the log to 3;
  `implement` and `correct` accept repeatable `--allow-network <host>`
  and `--allow-local-bind`.

- [ ] Failing tests: a hostname with a wildcard, a scheme, a port, a
  path or an uppercase letter is refused; a grant on `review` is a
  usage error; a grant with no test commands configured is refused;
  `retry` without the switch launches with no network; the settings
  carry `allowedDomains` and `allowLocalBinding` and the credential
  `denyRead` list exactly when a grant is present; v0.2.0 refuses a log
  at 3 as newer.
- [ ] Implement.
- [ ] `bun run docs`, `bun run check`.

### Task 3.2: `status`

**Files:** modify `src/program/status.ts`, `src/program/production-status.ts`;
tests beside each.

- [ ] Failing tests: `status` shows each step's grants and the sentence
  that a grant exposes readable credentials to the granted domains for
  every Bash command of the launch.
- [ ] Implement.
- [ ] `bun run docs`, `bun run check`; CHANGELOG "Unreleased"; README.

### Outside the repository

- [ ] The coordinator adds the first-time permission rule (ruling 5,
  with A3's sentence) to the `tl-coordinator` skill draft in
  `~/Desktop/skills/skills/tl-coordinator/`, for the owner's review.
- [ ] After slice 2 lands, the coordinator proposes `testCommands` for
  tarlatan, durable-effect (`maxFiles: 1` for its `node` scripts) and
  Waxwing (`node --test`, `test/*.test.mjs`) to the owner; each target
  takes it with v0.3.0, between sessions.

## Self-review notes

- Spec coverage: every design section has a task: configuration (2.1),
  runner steps 1 to 6 (1.1 to 1.4), time cap (2.3), profile (2.3),
  grants (3.1), credentials (3.1, 3.2), briefs (2.4), coordinator
  guidance (outside), preflight (2.2), binding unchanged (2.1, nothing
  added), removal (2.2), probe (slice 0).
- One gap found while planning: an inherited `NODE_OPTIONS` reaches
  Node, the same channel as A5. Covered by the launcher (Task 2.2) and
  Review Focus 2.
- The process gate's list is owner-ruled; Task 1.3 needs the owner's
  ruling to add the two modules, asked at plan review.
- Proportion: the plan names signatures and tests; no bodies.
