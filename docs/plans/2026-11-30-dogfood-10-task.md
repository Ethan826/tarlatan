# Dogfood-10: `tl-test` on its own

## Task

Slice 1 of [the agent-run tests plan](2026-11-30-agent-run-tests-plan.md)
(Tasks 1.1 to 1.4), building the runner that
[the design](2026-11-30-agent-run-tests-design.md) specifies
("The runner, `tl-test`", "The time cap", "Network reach",
"Adversarial review"). Read both before any code, and the probe record
`research/live/agent-run-tests-probe-2026-11-30.md` (probe 2 settled
the group kill and the holder inside Seatbelt). The fresh task review is
[beside this file](2026-11-30-dogfood-10-task-review.md); its findings
are folded in below.

After this task, `node <release>/src/facade/tl-test.ts <launch file>
<name> <file>...` checks its arguments, runs one configured test command
on the named files as a bounded process group led by a holder, prints a
capped, prefixed tail and one result line last, and exits with the
outcome's code. Nothing launches it yet: tests write the launch file by
hand. The configuration, profile, launch and briefs are dogfood-11.

### Input domain

macOS (ruling 8 of the design); `tl-test` and its tests also run in
Linux CI and must pass there. Node 26 (type stripping of `.ts`, the
project's `.ts` import specifiers), invoked by absolute path. A launch
file tarlatan will write (dogfood-11); here, one a test writes.
Arguments an agent types. Test commands that may hang, ignore SIGTERM,
leave background processes, flood output, forge a result line, kill
their own group, or die by a signal.

Outside the domain, stated blind spots (design, "Blind spot"): a process
that leaves the group (a new session, daemonizing) is not cleaned up; if
the holder itself is killed by SIGKILL, the group is orphaned. A
runner's reading of the files it is given (vitest's path filters, D2).

### Coordinator's preparation (not yours)

Before the launch:

- `picomatch` 4.0.7 (already in `bun.lock` through tinyglobby) and
  `@types/picomatch` become exact-pinned direct dependencies, with a
  dependency-intake record.
- CI: `actions/setup-node`, pinned by SHA, at Node 26.6.0, before the
  tests.
- `eslint.rules.js`: `cliEntrypoint` admits `src/facade/tl-test.ts`
  beside `src/facade/main.ts` (one awaited `Effect.runPromise`), with a
  lint fixture.

After your step, before the first review: `closedNames` gains every
value of `TestOutcomes` and `TestRefusalReasons`, `canonicalModules`
gains `src/domain/test-runs.ts`, the bare-name message names them,
`lint-fixtures/src/features/bare-names.ts` and
`test/lint/fixtures.test.ts` gain them, and AGENTS.md's count of closed
names is updated. (Doing this before your step would fail the fixture
test until your Domain module exists.)

### Owner rulings for this task (do not reopen)

The design's rulings stand. These are the owner's for this task
(2026-11-30).

1. **Layering and files.** `src/domain/test-runs.ts`,
   `src/features/test-arguments.ts`, `src/features/test-outcome.ts`,
   `src/runtime/test-paths.ts`, `src/runtime/test-group.ts`,
   `src/runtime/test-holder.ts`, `src/program/test-run.ts` (new: wires
   `checkTestArguments`, `inspectTestFile`, `runTestGroup` and
   `classifyRun`, and builds the printed text), and
   `src/facade/tl-test.ts`, which imports Program and Domain only (the
   facade may not import Runtime, `eslint.rules.js` `mayImport`).
   Decisions (argument checks, classification, the result line's text,
   the tail's cut, the command's environment) are pure Features over
   Domain. `tl-test.ts`'s import graph must not reach a module that
   imports `bun:` (five Runtime modules do); the end-to-end Node tests
   catch it.
2. **The vocabularies**, `as const` objects in `src/domain/test-runs.ts`,
   distinct from every existing closed name (`interrupted` is already a
   `CloseKinds` value):
   - `TestOutcomes`: `Passed: "test-passed"`, `Failed: "test-failed"`,
     `Killed: "test-killed"`, `TimedOut: "test-timed-out"`,
     `Refused: "test-refused"`, `DidNotStart: "test-did-not-start"`,
     `Interrupted: "test-interrupted"`; `outcomeExitCode` maps them to
     0, 1, 2, 3, 4, 5, 6 exactly.
   - `TestRefusalReasons`: `UnknownCommand: "unknown-command"`,
     `NoFiles: "no-files"`, `TooManyFiles: "too-many-files"`,
     `NotPlainPath: "not-plain-path"`, `LeadingDash: "leading-dash"`,
     `NoPatternMatch: "no-pattern-match"`, `NotRegularFile:
     "not-regular-file"`, `LinkOnPath: "link-on-path"`,
     `OutsideWorktree: "outside-worktree"`, `ExtraFlag: "extra-flag"`,
     `NoArguments: "no-arguments"`. The REFUSED line prints the reason's
     value and the argument it concerns.
   - `testLimits = { maxTimeLimitSeconds: 540, maxGraceSeconds: 10,
     graceAfterExitSeconds: 1, graceAtEndSeconds: 5, defaultMaxFiles:
     50, tailLines: 60, tailBytes: 16384 }`.
3. **A plain path** (D1): one or more components joined by single `/`;
   each component non-empty, not `.` or `..`, of the characters
   `A-Z a-z 0-9 . _ -`. A path that begins with `-` is `LeadingDash`,
   checked before the pattern. A later component may begin with `-`:
   `test/-x.test.ts` is accepted (plan Task 1.1), since only an
   argument's first character makes it a flag. Matching is picomatch
   with `dot: false`, `nobrace: true`, `noextglob: true`,
   `windows: false` (A12; without `windows: false` picomatch reads
   `process.platform`), case-sensitive.
4. **Path checks** (C1): `lstat` every prefix of the relative path under
   the worktree's real path; any symbolic link is `LinkOnPath`; the last
   component must be a regular file (`NotRegularFile`; a FIFO is never
   opened); its `realpath` must lie strictly inside the worktree's real
   path (`OutsideWorktree`). The worktree's real path is computed once,
   in Program, so a worktree under a linked parent is accepted.
5. **The holder** (A1, design step 4). `test-group.ts` starts the holder
   (`process.argv[0]`, the absolute Node that runs `tl-test`, on
   `test-holder.ts`) as a new session and group leader, with an
   environment holding nothing but what Node needs to start (no
   `NODE_*` variable), stdin `/dev/null`, and one extra descriptor
   (fd 3) between `tl-test` and the holder. The command's argv, `cwd`,
   environment and the output file's descriptor reach the holder as data
   or as inherited descriptors, never through the holder's own
   environment. The holder:
   - ignores SIGTERM, so the group id stays its pid until SIGKILL;
   - starts the command inside its own group (not a new one), with the
     output file as stdout and stderr and stdin `/dev/null`;
   - reports over fd 3 exactly one of: started (the command's pid), ended
     (exit status or signal), could not start (the error);
   - kills its group with SIGKILL when fd 3 closes, for any reason;
   - runs no Effect: plain callbacks only (`cliEntrypoint` admits only
     the two entries).

   Every `kill` in both modules goes through one guard that refuses
   unless the group id is greater than 1 and equals the holder's pid
   (C14); `kill(0)` and `kill(-1)` can never be sent. `tl-test` sends no
   signal to any other target, itself included.
6. **Ending a run.** After the command ends on its own: SIGTERM to the
   group, wait `graceAfterExitSeconds`, SIGKILL. At the time limit or on
   interruption: SIGTERM, wait `graceAtEndSeconds`, SIGKILL. Nothing can
   see that the group is empty (`ps` is denied in the sandbox), so every
   run lasts at least its grace. `runTestGroup` takes both graces as
   options so tests use less, and refuses either above 10.
7. **Outcomes** (C7). `classifyRun` is pure:
   - TIMED OUT only when `tl-test` sent its SIGTERM for the limit before
     it learned of the command's end;
   - KILLED when the command died by a signal `tl-test` did not send,
     including a SIGTERM the command sent itself; and KILLED, with the
     line `KILLED (the run's holder died before reporting)`, when fd 3
     closes with no end report (the command can kill its own group,
     holder included);
   - FAILED for a non-zero exit, with "(exit <n>, possibly <SIG>)" when n
     is above 128 (A11);
   - PASSED for exit 0, even though the group is then killed;
   - INTERRUPTED when `tl-test` received SIGTERM, SIGINT or SIGHUP before
     the outcome was printed, which takes precedence over every other
     outcome, including during cleanup after an exit 0.
   The result line is exactly the design's table, `<s>` in seconds to
   one decimal place.
8. **Interruption.** On SIGTERM, SIGINT or SIGHUP, `tl-test` ends the
   run as in ruling 6, prints the INTERRUPTED line last, and exits 6.
   It does not re-raise the signal (owner, 2026-11-30: the only signals
   `tl-test` ever sends go to the holder's group).
9. **`process`, by module** (owner, 2026-11-30). The process gate's list
   gains exactly `src/runtime/test-group.ts` and
   `src/runtime/test-holder.ts`. The scanner's single entry module
   becomes a table of path to permitted `process` members, each written
   as a dotted property access:
   - `src/facade/main.ts`: `argv`, `env`, `exit` (unchanged);
   - `src/facade/tl-test.ts`: `argv`, `env`, `exit`;
   - `src/runtime/test-group.ts`: `kill`, `pid`, `on`, `off`;
   - `src/runtime/test-holder.ts`: `kill`, `pid`, `on`, `argv`, `exit`.
   Must-fail cases: `process.kill` in any other module; `process.cwd`
   in each of these four. The declarations widen to match, and only to
   match: `src/facade/process.d.ts` (its header), and
   `src/runtime/node-child-process.d.ts` (a `spawn` overload for a child
   in the caller's group with stdio `["ignore", fd, fd]`, one for the
   holder with a fourth descriptor, `child.stdio`, the `exit` event);
   and whatever `node:fs` or `node:net` member reads fd 3 and the
   output file's tail through a held descriptor. No declaration gains
   `kill` on a child.
10. **The entry** (C8, D3, A5). `tl-test.ts` takes the launch file's
    path at argv position 2 (after the script), the name at 3 and files
    after. Any argument after the launch path that begins with `-` is
    `ExtraFlag`, refused before the launch file is read; no name is
    `NoArguments`. It loads nothing from its current directory. The
    launch file is `{ worktree, tmpDir, testCommands }`, each test
    command `{ name, command, files, env, timeLimitSeconds, maxFiles }`,
    decoded with Schema; missing or undecodable is DID NOT START. So is a
    launch file, `tmpDir`, worktree or `tl-test`'s own script whose real
    path lies under `/private/tmp/claude-` (probe 1: the client's
    default writable area); that check is a pure function over real
    paths passed in.
11. **The command's environment** (owner, 2026-11-30; design "Network
    reach"). A pure Features function: `tl-test`'s own environment minus
    every variable whose name starts with `NODE_` or `BUN_`, then the
    launch's `env`, then `TMPDIR`, `TMP` and `TEMP` set to the run's
    directory (ruling 12). `PATH`, `HOME` and the sandbox's proxy
    variables reach the command; `NODE_OPTIONS` does not.
12. **The run's directory and output file** (A9, F3). Inside `tmpDir`, a
    directory made for the run (mode 0700, unique name); `TMPDIR` names
    it. In it, the output file opened `O_CREAT|O_EXCL|O_NOFOLLOW|O_WRONLY`,
    mode 0600, through an opener the tests can call on a path they
    choose (the seam for the planted cases). The tail is read through
    the descriptor already held, never by reopening a path: the last 60
    lines and at most 16 KiB, decoded leniently, each line prefixed
    `| `, then the result line last, written synchronously to fd 1
    before exit. A planted link or FIFO at the output path is DID NOT
    START, nothing truncated, no hang. `tl-test` waits only for the
    holder's report, never for end of file.
13. **Starting the command** (step 2). `command ++ files`, no shell,
    `cwd` the worktree, the environment of ruling 11. A program that
    cannot be started (the holder's could-not-start report) is DID NOT
    START. The files pass through unchanged (D2).
14. **The oracle's bound** (owner, 2026-11-30; the design's bound,
    arguments up to 12 characters over five symbols, is about 2.4e8 and
    cannot finish). Arguments are built from at most four tokens drawn
    from `a`, `.`, `..`, `/`, `-`, `t`, `.test` and the tree's names;
    patterns from `*`, `**`, `a`, `.test` in at most three segments;
    trees are every shape of at most three levels and two entries each
    for one or two levels, and a seeded sample of at least 500 for three,
    each entry a regular file, a directory, a FIFO or a link inside or
    outside. The test records the seed and the input count. The bound is
    evidence, not proof.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Unknown name, no files and more than `maxFiles` are refused with their reasons and exit 4; no arguments at all is `NoArguments`. | Exactly `maxFiles` files. |
| `a/../b`, `./a`, `a//b`, `a/`, `/a`, a space, a non-ASCII character are `NotPlainPath`. | `a.b.test.ts`, `d-e.test.ts` (accepted). |
| `--import=x.test.mjs` against `*.test.mjs` is `LeadingDash` in the pure check (F1); end to end it is `ExtraFlag`, before the launch file is read. | `test/-x.test.ts` (accepted). |
| `test/.hidden/a.test.ts` against `test/**/*.test.ts` does not match (`dot: false`). | `test/a/b/c/d.test.ts` and `test/a.test.ts` (both match). |
| `test/link/a.test.ts` with `link` pointing outside is `LinkOnPath`; `test/l.test.ts` linking to `test/m.test.ts` is `LinkOnPath`. | The same tree with real directories (accepted). |
| A FIFO and a directory are `NotRegularFile`, the FIFO never opened (the test would hang). | A regular file. |
| Through Program, a worktree reached through an explicit link to its parent accepts its files. | Program passing the unresolved worktree path (fails the test). |
| The path oracle (ruling 14) agrees with Tasks 1.1 and 1.2's checks in both directions, written without calling them. | An oracle that calls the checks it judges. |
| Exit 0: PASSED, 0. Exit 3: FAILED (exit 3), 1. | — |
| A command that leaves a heartbeating process in the group and exits 0: PASSED, and the heartbeat stops by the time `tl-test` returns. | Checking only the leader. |
| A grandchild in the group with stdout inherited, sleeping: dead at the end (C5). | A grandchild that exits on its own. |
| Hangs past a 2-second limit: TIMED OUT, 3, every heartbeat in the group stopped, elapsed at most limit plus grace plus 2 s. | A command that ends within the limit. |
| Ignores SIGTERM: TIMED OUT, its heartbeat stops only after the grace (elapsed at least limit plus grace), then dead. | A command that honors SIGTERM (stops before the grace). |
| A grandchild started in a new session (Node `detached: true`) holding the output file open, exiting on its own later: `tl-test` returns without waiting for it (the stated blind spot). | Waiting on a pipe or end of file. |
| A command that sends itself SIGTERM: KILLED (signal SIGTERM), 2. | A SIGTERM that `tl-test` sent at the limit (TIMED OUT). |
| A command that kills its own group with SIGKILL: KILLED, the holder named, 2. | The command killing only itself (KILLED, signal SIGKILL). |
| Exit 137: FAILED "(exit 137, possibly SIGKILL)", 1. | Exit 1. |
| The command ends at the limit: TIMED OUT only if the SIGTERM was sent first (pure test of `classifyRun` over both orders). | One order only. |
| `tl-test` receives SIGTERM, SIGINT and SIGHUP (one test each): the group is dead, INTERRUPTED is printed last, exit 6. | A signal sent after `tl-test` exited. |
| `tl-test` interrupted during cleanup after an exit 0: INTERRUPTED. | Interruption after the result line. |
| `tl-test` killed by SIGKILL: the holder kills the group. | Killing the command instead. |
| 100 short lines print exactly the last 60. One 1 MiB line: the tail is at most 16 KiB. A line `tl-test unit: PASSED` in the output prints as `\| tl-test unit: PASSED`, and the real result line is last. | Fewer than 60 lines. |
| A planted link and a FIFO at the output path (through the opener): DID NOT START, the link's target untouched, no hang. | A fresh path. |
| The guard refuses a group id of 0, 1, -1 and one not equal to the holder's pid (unit test with literal values). | The holder's own pid. |
| The process gate fails a fixture module outside the list that calls `process.kill`, and `process.cwd` in each of the four listed modules. | The same `kill` in `test-group.ts`. |
| Run with `node` from a directory holding a hostile `bunfig.toml` (a preload writing a marker), `.env` and `package.json`: no marker, the outcome as expected. | The same entry run with `bun` from that directory writes the marker (shows the fixture works). |
| The `/private/tmp/claude-` check refuses each of the four paths given as literal strings; end to end, a valid launch file elsewhere runs. | `/private/tmp/claudex/...` (accepted). |
| The command's environment holds `PATH`, `HOME`, a proxy variable, the launch's `env` and the three temporary-directory variables naming the run's directory, and no `NODE_OPTIONS` or `BUN_*`. | A parent without `NODE_OPTIONS`. |
| A command whose program does not exist: DID NOT START, 5. | An existing program. |
| Each outcome end to end through `tl-test.ts` under Node, with its exit code. | — |

### Steps

1. Read `AGENTS.md` first and follow it. The skills it names are
   vendored in `.claude/skills/`; load them (test-first,
   readable-functional-code, effect-v4, decision-core-architecture,
   gate-integrity) before writing code. Do not edit `AGENTS.md`,
   `CLAUDE.md`, `eslint.rules.js` or anything under `.claude/`.
2. Read the design, the plan's slice 1, the probe record, and
   `src/runtime/spawn.ts`, `node-child-process.d.ts`, `processes.ts`,
   `state-files.ts`, `src/facade/main.ts`, `process.d.ts`,
   `src/domain/session.ts` (a closed vocabulary), `codex-home.ts` (typed
   errors), `src/features/git-home.ts`, and
   `test/runtime/git-process-gate.test.ts`, `process-entry-gate.test.ts`,
   `process-gate-scan.ts`, `inherited-pipe.test.ts`, `spawn.test.ts`,
   `bun-spawn.d.ts`.
3. Test-first: write each test, watch it fail for the right reason,
   then the code. Tests run under `bun --bun vitest`: find `node` once by
   `PATH`, assert it is Node 26 or later and not Bun, and spawn it by
   that absolute path. Inside your sandbox `TMPDIR` lies under
   `/private/tmp/claude-<uid>`, so end-to-end fixtures made there come
   back DID NOT START by ruling 10, and some temporary-directory tests
   fail with `EPERM`; name them in the handoff, the owner's check runs
   them. Fixtures avoid SIGSEGV (it can stall in macOS's crash reporter)
   and the `setsid` command (macOS has none). Run `bun run docs` and
   `bun run check`.
4. Documentation: a `tl-test` section in `src/facade/README.md`; the
   Domain, Features, Runtime and Program READMEs for the new modules;
   the process gate's header; CHANGELOG lines under "Unreleased".

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list in the handoff each existing test you changed and why. Expected:
  the process gate's list and header; the scanner's entry table and the
  entry gate's cases (ruling 9).
- TSDoc on every export, citing the design's labels (D1, A1, A9, A12,
  C7, C14). Effect modules, never native array or string methods, in new
  code (the holder's callbacks included); named numbers; callback
  nesting within three levels.
- No lint-disable comments, casts, non-null assertions, or changes to
  lint configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit; run no `git` command other than `git status` and
  `git diff`, except inside a test's own disposable repository. Do not
  start `claude` or `codex`, never send a signal to any process your
  test did not start, and never read or print a credential file.

### Done when

`bun run docs` and `bun run check` pass in your step, the owner's
`bun run test` passes after it, and every fact in the table has a test
that would fail on its counterexample. End with a handoff listing every
file changed, each outcome's printed line as observed, the oracle's seed
and input count, each existing test changed and why, tests you could not
run in the sandbox, and anything you were unsure about.
