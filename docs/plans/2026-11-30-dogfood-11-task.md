# Dogfood-11: test commands in the configuration, the profile, the launch and the briefs

## Task

Slice 2 of [the agent-run tests plan](2026-11-30-agent-run-tests-plan.md)
(Tasks 2.1 to 2.4), on [the design](2026-11-30-agent-run-tests-design.md)
("Configuration", "The profile", "The time cap", "Briefs and the
handoff", "Configuration and the binding", "Network reach",
"Preflight", "Removing the temporary directory"). Read both, the probe
record `research/live/agent-run-tests-probe-2026-11-30.md`, and
dogfood-10's `tl-test` (`src/facade/README.md`, section `tl-test`, and
the Runtime README), which this slice launches. The fresh task review is
[beside this file](2026-11-30-dogfood-11-task-review.md); its findings
are folded in below.

After this task, a target whose configuration declares `testCommands`
gets, in each implement and correct launch, a launcher and a launch file
outside the worktree, a fresh temporary directory, an editing profile
that allows exactly the launcher with arguments and grants writes to
that directory and the configured `writablePaths`, the client's default
Bash timeout raised to 600 seconds, and briefs that name each command
and how to call it. With no `testCommands`, nothing new is created or
looked up, and every byte of the settings, the argv, the environment and
the briefs is as v0.2.1's (C10). Network grants are dogfood-12.

### Input domain

macOS, Claude Code 2.1.331 (the pin), Node 26 or later on the `PATH`
of the environment tarlatan's entry passes down. Configurations written
by an owner, possibly wrong or hostile in the ways the design's tables
list. Worktrees an agent has written, with an escaped process possibly
still running at the step's end. Linux launches are outside (design
ruling 8).

Stated restrictions: the Bash tool's `PATH` may differ from the client
environment's (the client's shell snapshot), so preflight can pass a
program the agent then cannot start, and the reverse. A step that
crashes or is interrupted leaves its temporary directory in
`~/.tarlatan/scratch`, named by session and op, for the owner to remove
(owner, 2026-11-30); nothing removes it later.

### Coordinator's preparation (not yours)

None. You add `src/runtime/remove-tree.ts` to the process gate's list,
header and scan minimums (`test/runtime/git-process-gate.test.ts`,
`process-gate-scan.ts`), by the owner's ruling 8, as an expected change
listed in the handoff; it may import `node:child_process` and nothing
else of the process modules, and pass no environment but an empty one.

### Owner rulings for this task (do not reopen)

The design's rulings stand. These are the owner's (2026-11-30) and the
coordinator's, as marked.

1. **The configuration** (Task 2.1, design "Configuration"). A new Format
   module `src/format/test-commands.ts` decodes the optional
   `testCommands` list (absent: empty) and refuses the whole list,
   naming the entry, by the design's rules: `name` matches
   `^[a-z][a-z0-9-]*$` and is unique; `command` a non-empty argv array,
   each element non-empty, meeting the check commands' character rules
   with no space, the program's basename not `git`, `curl` or `env`;
   `files` a non-empty list of patterns, relative, no `..`, no leading
   `/`, `-` or wildcard, no `{`, `}`, `!` or extended glob, each
   compilable by picomatch with dogfood-10's options (move those options
   to Domain so Format and Features share them; Format may not import
   Features); `env` plain names and values, never `TMPDIR`, `TMP`,
   `TEMP`, `HOME`, `PATH`, a proxy variable (`HTTP_PROXY`, `HTTPS_PROXY`,
   `ALL_PROXY`, `NO_PROXY`, in any case), or a name starting `NODE_` or
   `BUN_` except `NODE_USE_ENV_PROXY` (design "Network reach";
   coordinator's call); `timeLimitSeconds` an integer from 1 to 540;
   `maxFiles` an integer from 1, default 50; `writablePaths` optional
   plain absolute paths. Domain's `TestCommandSpec` is reused, not
   retyped.
2. **`writablePaths`** (A2, D4). A pure Features check with the
   real-path lookup injected: each entry, as written and as its real
   path, must lie strictly under `~/.cache`, `~/Library/Caches` or
   `~/.bun/install/cache`; a root itself is refused; an entry whose real
   path leaves the roots (a link to `~/.claude`) is refused, and so is
   one outside the roots as written whose real path is inside. The
   profile renders real paths. The refusal is a typed error naming the
   entry and the reason, raised at launch.
3. **Where the launch's files live** (owner, 2026-11-30: fixed files per
   state directory, review B1). The op id is minted at admission, after
   the profile and the brief are written, so the launcher and the launch
   file have fixed names, as `claude-settings.json` has:
   `<stateDir>/tl-test.sh` and `<stateDir>/tl-test.json`, rewritten by
   each launch under the project lock. After admission, the launch file
   is copied to `<stateDir>/<sessionId>.<opId>.tl-test.json` and kept
   with the step's records. The temporary directory is made after
   admission, under `~/.tarlatan/scratch/` (created 0700 at both levels
   when absent; a link or a foreign owner is refused, as
   `store-directory.ts` judges a directory), named
   `<sessionId>.<opId>.<unique>`, mode 0700, and its path is written into
   the kept and the fixed launch file. The profile's `allowWrite` names
   the scratch directory's real path for this launch, so the profile is
   written after the temporary directory exists: move what must follow
   admission (the temporary directory, the launch files, the profile
   publish and the brief) after it, and keep every check that can refuse
   before it. Name the `LaunchPlan` and `Prepared` changes in
   `src/program/attempt.ts` and their tests in the handoff. Every root is
   injected so tests can use their own.
4. **The launcher and Node** (owner, 2026-11-30: `node --version`,
   review I3). The launcher is a `/bin/sh` script, mode 0500, written
   with exclusive creation over a removed predecessor: it unsets every
   `NODE_*` and `BUN_*` variable with absolute helper paths (the
   review's form: `for v in $(/usr/bin/env | /usr/bin/sed -n ...); do
   unset "$v"; done`) and execs `<absolute node> <absolute tl-test.ts>
   <absolute launch file> "$@"`. Node is found on the `PATH` of the
   environment `main.ts` passes down (Runtime may not read `process`);
   its version is read by running `<node> --version` with every `NODE_*`
   variable cleared, through the existing version-read module
   (`src/runtime/client-version.ts`, generalized to take a program, not
   only a client; it is already in the process gate). Below 26, or not
   found, refuses the launch with a typed error. `tl-test.ts`'s path is
   the running tarlatan's own (`import.meta.dirname` in a Runtime
   module, then its real path). The launch is refused when the real path
   of Node, `tl-test.ts` or tarlatan's root lies under the worktree,
   under `/private/tmp/claude-`, under an `allowWrite` path, or fails
   `plainAbsolutePath`.
5. **The profile** (Task 2.3, design "The profile"). Keep
   `claudeEditingSettings(identity, checkCommands)` as it is, and add a
   separate function for a profile with test commands, so every existing
   two-argument caller and fixture stays. With test commands:
   `Bash(<stateDir>/tl-test.sh *)` appended to `allow` after the check
   commands; `sandbox.filesystem.allowWrite` holds the temporary
   directory's and each `writablePaths` real path, sorted and
   deduplicated; `denyWrite` adds the launcher, the launch file, the
   state directory and tarlatan's root (it holds `src/` and
   `node_modules`, both imported by `tl-test`). Every existing rule
   stays, in place. The same inputs give the same bytes. A second guard
   re-checks the test commands and refuses an unplain launcher,
   temporary directory or `writablePaths` path (`ProfilePathUnsafe`),
   and refuses a worktree inside the state directory.
6. **The default Bash timeout** (design "The time cap", probe 1, review
   I1; coordinator's call). A new pure function, used only by implement
   and correct with test commands, adds `BASH_DEFAULT_TIMEOUT_MS=600000`
   to the client's environment and removes any inherited
   `BASH_MAX_TIMEOUT_MS`, so the client's default maximum (600 seconds)
   applies. `clientEnvironment`, the reviewer's environment and the
   version reads are unchanged.
7. **Preflight** (design "Preflight"). `implement` and `correct` refuse
   to launch, with a typed error naming the command, when a configured
   command's program, an absolute path or a name on the client's `PATH`,
   or a relative path resolved from the worktree, is not an executable
   regular file. No process is started to check.
8. **Removal of the temporary directory** (owner, 2026-11-30:
   `shutil.rmtree`, review B2). macOS `/bin/rm -rf` follows a directory
   swapped for a link mid-walk (reproduced by the reviewer and the
   coordinator, 10 of 10 runs), so it is not used. After the client's
   leader has exited, batch F is written and the step has settled (never
   in a finalizer on interruption), tarlatan `lstat`s the temporary
   directory and compares its device and inode with those recorded at
   creation (a mismatch: leave it and warn), renames it to
   `~/.tarlatan/scratch/removed/<name>`, then runs
   `/usr/bin/python3 -I -c <fixed program> <path>` with an empty
   environment, no `timeout` and no `killSignal` option (Node would send
   the signal). The program removes the tree with `shutil.rmtree` only
   when `shutil.rmtree.avoids_symlink_attacks` is true (fd-based
   removal, Python's published fix for this class), and otherwise
   removes nothing and exits with a distinct code. The process runs from
   a new module, `src/runtime/remove-tree.ts`, which joins the process
   gate's list for this one program. A failed or skipped removal is a
   warning on the command's output (stderr, one line), never an event and
   never a failure of the step (review B3: `StepOutcome` is a log schema).
9. **New typed errors** (review I4). Preflight, `writablePaths`, Node
   missing or too old, path refusals, and the launch files' creation each
   get a typed error that joins `AttemptStop` and is classified in
   `src/program/waiver-expiry.ts` as a refusal (nothing launched) or a
   failure; name each and its class in the handoff.
10. **Briefs** (Task 2.4, design "Briefs and the handoff", review I7).
    The implement and correct briefs, only with test commands, list each
    name, its patterns, its limit and `maxFiles`, the exact call
    `<stateDir>/tl-test.sh <name> <file>...`, and state: runs are the
    agent's own feedback, not a gate, and `tl-test`'s argument check is
    not a security boundary; read the result line, not which files ran
    (D2); pass Bash's maximum timeout; the handoff lists each run (name,
    files, result line) under the heading "Test runs (the agent's report,
    unverified by tarlatan)"; a `maxFiles: 1` command takes one file;
    never start a background service from a test; on macOS, `mktemp -d`
    without a template ignores `TMPDIR`. The review brief carries the
    sentence that every statement in the handoff about tests or their
    results is the agent's unverified claim, whatever heading it sits
    under (A13), whenever the reviewed attempt's kept launch file exists
    (test commands sit outside the binding, so the current configuration
    is not the test). Without test commands, every brief is byte for
    byte v0.2.1's.
11. **Configuration and the binding** (design). Test commands are not in
    the target binding; the kept launch file records what the agent could
    run.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Duplicate name; a name with a capital; an element with a space; an empty `command` or element; programs `git`, `/usr/bin/git`, `env`, `curl`; `env` setting `TMPDIR`, `HOME`, `PATH`, `https_proxy`, `no_proxy`, `NODE_OPTIONS`, `BUN_X`; `timeLimitSeconds` 0, 541, 1.5; `maxFiles` 0 and 1.5; empty `files`; a pattern starting with `-`, `*`, `/`, or holding `{a,b}`, `!`, `..`: each refuses the whole list, naming the entry. A list with one good and one bad entry accepts nothing. | One valid entry of each shape, `NODE_USE_ENV_PROXY=1` and `maxFiles` 1 (accepted). |
| Absent `testCommands` decodes to an empty list, and every existing configuration fixture still decodes. | A configuration with one entry. |
| `~/.cache/bun` and `~/Library/Caches/x` accepted and rendered by real path; `~/.cache` itself, `~/.config`, `~/.zshrc` refused; a link under `~/.cache` to `~/.claude` refused; a path outside the roots linking inside refused. | A path checked only as written. |
| With no test commands: no file is created, no Node looked up, and the settings bytes, the client's argv and environment, and the three briefs equal what the existing golden assertions pin (none of those expected values changes). | A comparison of some fields only. |
| With test commands, the whole rendered settings object: the allow rule exactly `Bash(<stateDir>/tl-test.sh *)` after the check commands; `allowWrite` the temporary directory and the `writablePaths` real paths, two entries with one real path deduplicated; `denyWrite` adding the launcher, the launch file, the state directory and tarlatan's root; every v0.2.1 rule present. | Membership tests only. |
| The launcher run with an inherited `NODE_OPTIONS=--import=<hostile module>` does not load the module. | The same `node tl-test.ts` run without the launcher, with the variable set, does load it (shows the fixture works). |
| End to end: the written launcher, Node and `tl-test` with the written launch file give PASSED for a trivial command; the launch file decodes as Domain's `TestLaunch`. | — |
| The temporary directory is fresh per launch, 0700, outside the state directory and the worktree, under its real path; the kept launch file holds the op's own path. | Two launches sharing one directory. |
| Removal: a pre-planted link to a sentinel inside the directory leaves the sentinel; an escaped writer swapping a subdirectory for a link to a sentinel during removal leaves the sentinel (record the iterations; the coordinator's `/bin/rm` reproduction failed within 10); a device and inode mismatch before the rename removes nothing and warns; removal never runs on interruption. | Removal with no writer and no link. |
| The removal program removes nothing when `avoids_symlink_attacks` is false (a stand-in interpreter). | The real interpreter. |
| Preflight refuses `implement` and `correct` for a missing program, a non-executable file, a directory, and a relative program that exists only relative to tarlatan's working directory; it launches when the program exists; a capability that fails if called proves no process starts. | — |
| `BASH_DEFAULT_TIMEOUT_MS=600000` is in implement's and correct's environment only with test commands, an inherited `BASH_MAX_TIMEOUT_MS` is removed then, and the review environment is unchanged with test commands. | The variable set in `clientEnvironment`. |
| A Node below 26, a missing Node, and Node, `tl-test.ts` or tarlatan's root under the worktree or `/private/tmp/claude-` each refuse the launch with its typed error, classified as a refusal. | A valid layout. |
| The briefs with test commands carry each fact of ruling 10; the review brief's sentence follows the reviewed attempt's kept launch file. | A configuration that gained test commands after the attempt. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the design, the plan's slice 2, the probe record, the review
   beside this file, dogfood-10's modules (`src/domain/test-runs.ts`,
   `src/facade/tl-test.ts`, `src/program/test-run.ts`), and
   `src/format/tarlatan-config.ts`, `check-command.ts`,
   `claude-settings.ts`, `brief.ts`, `src/program/claude-profile.ts`,
   `implement.ts`, `correct.ts`, `attempt.ts`, `attempt-admission.ts`,
   `waiver-expiry.ts`, `src/features/client-environment.ts`,
   `src/domain/profiles.ts`, `src/runtime/state-files.ts`,
   `client-version.ts`, `store-directory.ts`, and their tests, with
   `test/program/session-harness.ts` and `production-harness.ts`.
3. Test-first. `bun run docs` and `bun run check`. Inside your sandbox
   `TMPDIR` lies under `/private/tmp/claude-501`, which ruling 4
   refuses, so the launch's success paths run only in the owner's check;
   list those tests in the handoff.
4. Documentation: the Format, Features, Program, Runtime and facade
   READMEs, the root README's configuration section (with the stated
   restrictions above), and CHANGELOG lines under "Unreleased".

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion,
  and change no existing expected value of a settings file, argv,
  environment or brief; list each existing test you changed and why.
  Expected: harness literals of `LaunchPlan`, `Prepared` or
  `SessionSettings` where they gain a member; the version-read tests
  where the module takes a program; the process gate's list (ruling 8).
- TSDoc on every export citing the design's labels; Effect modules in new
  code; no casts, lint-disable comments or non-null assertions; no
  changes to lint configuration, check scripts, `package.json`,
  `bun.lock` or CI.
- Do not commit; no `git` other than `git status` and `git diff` outside
  a test's own repository. Do not start `claude` or `codex`; never
  signal a process your test did not start; never read a credential
  file.

### Done when

`bun run docs` and `bun run check` pass in your step, the owner's
`bun run test` passes after it, and every fact above has a test that
would fail on its counterexample. The handoff lists every file changed,
a rendered settings file with test commands, the launcher's text, the
removal program's text, each new typed error and its class, each
existing test changed and why, and anything you were unsure about.
