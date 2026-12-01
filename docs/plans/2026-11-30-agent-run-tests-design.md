# Design: agent-run tests (2026-11-30)

The first tranche of v0.3.0 (roadmap, "Version map"; owner ruling of
2026-11-29 that agent-run tests come in v0.3.0 with their own sandbox
design). Status: approved by the owner on 2026-11-30, with the
builder check and the adversarial review (coordinator's passes and an
independent reviewer) appended.

## Intent

The implementer and the corrector should be able to run the tests that
bear on their change, inside their sandbox, and see failures before
review. Today they cannot. The editing profile allows each configured
check command only as one exact `Bash(<command>)` rule
(`src/format/claude-settings.ts`), so an agent cannot name one test
file. Tarlatan's own tests fail inside the sandbox with `EPERM` on
temporary directories (dogfood-8). A full suite or Waxwing's verify
outruns the client's ten-minute Bash call. So failures surface only in
the owner's check, which takes about an hour a round on Waxwing.

Evidence (roadmap, "Feedback from the targets"): Waxwing-2 item 2 (an
implement step spent $7.62 working out expected output by hand);
Waxwing-4 item 2 (a correction round spent on two failures only the
owner's run saw); the Waxwing Tasks 3 to 5 summary, items 2 and 4
(agent-run tests named as the largest cost lever); durable-effect items
4 and 5; dogfood-8 (neither the implementer nor the reviewer could run a
test).

## Owner rulings (2026-11-30)

1. **What a run means.** An agent's test run is its own feedback. The
   handoff reports what the agent ran and the result, labeled as the
   agent's claim. Tarlatan does not parse it or vouch for it, and
   neither review nor `session close` relies on it. The owner's check
   stays the gate, and the `tl check` step (check-step proposal of
   2026-11-23, later in v0.3.0) becomes the recorded gate.
2. **Scope.** All three targets (tarlatan, durable-effect, Waxwing) in
   the first release. Tarlatan is general-use software, so it knows no
   particular test runner. Each target's configuration describes its
   runners.
3. **Configuration shape.** Each target's configuration declares test
   commands that take files. With each, it declares the files an agent
   may pass (a pattern) and any extra sandbox grants the runner needs.
   The exact check commands stay as they are.
4. **Network.** None by default. A CLI switch allows it explicitly.
5. **Who passes the switch.** The coordinator may pass it. The
   coordinator guidance (the `tl-coordinator` skill and the AGENTS.md
   of each target that uses one) requires the owner's permission the
   first time. The coordinator reads "first time" as the first time a
   given domain, or local binding, is opened for a given target.
6. **Approach B.** A small runner tarlatan provides, `tl-test` (below),
   rather than wildcard permission rules.
7. **`tl-test` may signal what it started.** The rule "tarlatan never
   signals" (owner ruling on L01) is narrowed for `tl-test` alone: it
   may signal the process group it started, and nothing else. It does
   so when the time limit passes and when it is itself interrupted
   (SIGTERM, SIGINT, SIGHUP). The launch raises the client's default
   Bash timeout so the client does not kill `tl-test` first. Tarlatan
   itself still never signals a client or its descendants.
8. **Platform.** v0.3.0 claims agent-run tests on macOS only. `tl-test`
   and its tests run in Linux CI, and the documentation names Linux
   launches (bubblewrap) as unverified. Linux launches are on the
   roadmap for v0.4.0 or later.

## Goals

- An implementer or corrector runs a configured test command on files
  it names, and sees passed, failed, killed or timed out, with the
  tail of the output.
- Every run is bounded in time, including any process it starts.
- A test can make temporary directories, run real git in disposable
  repositories and start child processes.
- One mechanism serves vitest (tarlatan), plain `node` scripts
  (durable-effect) and `node --test` over Waxwing's 744
  `test/*.test.mjs` files. Waxwing's build (`node scripts/build.mjs`)
  and `purs-tidy` take no test files and stay exact check commands
  (builder check, coordinator's call).
- Network access is opened only by a named, logged grant for one
  launch.

## Non-goals

- Trusting the agent's run. It never replaces or shortens the owner's
  check or `tl check`.
- Running the full suite or a long verify inside the agent's step. That
  is `tl check`'s job. A run is bounded by the client's Bash call.
- Linux launches (ruling 8).
- Test runs for the reviewer. Codex reviews read-only; this tranche
  leaves its profile alone.
- Read-only text tools (`sed`, `awk`) in the editing profile
  (durable-effect item 3). That is a separate roadmap item.
- Checking that the agent ran tests, or how often.

## Anti-goals

These would make the work a failure even if it ran:

- A test run can write to the supervisor branch, the git directories,
  a protected path (`AGENTS.md`, `.claude` and the rest) or the state
  directory. These are the boundaries the profile holds today (L3 case
  C4, dogfood-3a).
- A test run reaches the network without a grant, or a grant outlives
  its launch, or a grant exposes the owner's credentials to the
  granted domain without the owner having been told (A3).
- A hanging test stalls the step until the client's own limits fire,
  or outlives its `tl-test` run, except in the stated blind spot
  below.
- A green agent run is presented anywhere as evidence that the change
  works.
- The configuration lets the owner, by a typo, open more than they
  meant: a pattern that matches outside the worktree, or a command
  with shell syntax in it.

## Threat model

The agent writes the test files and then runs them. Once the runner
starts a test, the test is arbitrary code the agent chose. Nothing in
front of the sandbox changes that.

- **The boundary is the client's Bash sandbox** (Seatbelt on macOS,
  bubblewrap on Linux), as today. `tl-test` runs as a Bash command, so
  it and everything it starts inherit the sandbox. The design widens
  the sandbox in three named ways only: write access to a fresh
  temporary directory for the launch; network domains and local
  binding when a grant names them; the configured `writablePaths`;
  and nothing else. Reads are unchanged.
- **`tl-test`'s argument check is not a boundary.** It stops misuse
  and mistakes: a flag passed as a file (`--config x.ts`), a path
  outside the configured pattern, a typo. The agent can still put any
  code in a file the pattern allows. The design and the briefs must
  say so, and no claim may rest on the check.
- **Permission rules limit the command line,** not what runs, as
  `check-command.ts` already states for check commands.
- **What the agent can forge:** anything `tl-test` prints or writes,
  since it runs inside the agent's sandbox. This is why ruling 1 keeps
  every result a claim.

## The design

### Configuration

Each target configuration gains an optional `testCommands` list. Each
entry has:

| Field | Meaning | Rule |
|---|---|---|
| `name` | What the agent types to choose it, such as `unit` | Plain lowercase name, unique in the list |
| `command` | The program and fixed arguments, such as `["bun", "--bun", "vitest", "run"]` | An argv array, never a shell line. Check commands' character rules per element, and no space inside an element. No program whose basename is `git`, `curl` or `env`: a typo guard, not a boundary (A15) |
| `files` | Patterns of files the agent may pass, such as `["test/**/*.test.ts"]` | Relative, no `..`, no leading `/`, no leading `-` or wildcard that could match one, no braces, negation or extended globs; matched by a published glob matcher |
| `env` | Fixed environment additions, such as `{"FREEZE": "1"}` | Plain names and values. Covers durable-effect's prefixed commands. May not set `TMPDIR`, `TMP`, `TEMP`, `HOME`, `PATH` or a proxy variable (A15) |
| `writablePaths` | Extra absolute paths the runner may write, such as a toolchain cache (ruling 3) | Optional. An allowlist (A2): each entry, checked both as configured and as its real path, must lie strictly under a cache root: `~/.cache`, `~/Library/Caches`, or a toolchain cache root the design names (`~/.bun/install/cache`). Any other root needs an owner ruling and a change to this list. Rendered as its real path. The launch grants the union over all test commands |
| `timeLimitSeconds` | The run's wall-clock limit | Required. Positive, at most the cap below |
| `maxFiles` | Files per run | Optional. Default 50 (coordinator's call). A runner that takes one script, such as plain `node`, which runs its first argument and hands the rest to it as arguments (A7), must set 1; the briefs say so |

A configuration with no `testCommands` renders the same profile bytes
as today. The configuration decoder refuses a malformed list as a
whole, naming the entry, the way `checkCommandsRefusal` does. The
profile refuses it again as a second guard.

### The runner, `tl-test`

The profile allows exactly one more command. `tl-test` has a fixed
absolute path outside the worktree, in a place the sandbox cannot
write. The permission rule is that path with arguments:
`Bash(/abs/path/tl-test *)`. The agent calls
`tl-test <name> <file>...`.

`tl-test` reads a launch file that tarlatan writes before the launch,
also outside the worktree and not writable from the sandbox. Its path
is fixed in the allowed command line or in a per-launch script, never
taken from the environment or the agent's arguments (D3). `tl-test`
runs under Node, or as a compiled binary, invoked by absolute path,
never under Bun from the worktree: Bun loads `bunfig.toml` (with its
`preload`) and `.env` from the current directory before the script runs,
which would put the agent's code inside `tl-test` (A5, reproduced by the
coordinator). It loads no configuration from the current directory,
takes the launch path at a fixed argv position, and refuses any later
argument beginning with `-`. A fixture runs it from a directory holding
a hostile `bunfig.toml`, `.env` and `package.json`. It holds
the test commands, the worktree path and the temporary directory.
Then it:

1. Refuses, with a typed reason and a distinct exit code, an unknown
   name, no files, more than `maxFiles`, or a file that:
   - is not a relative path of plain components (no `.` or `..`, no
     doubled slash, plain characters), or begins with `-` (D1);
   - matches none of the command's patterns;
   - is not a regular file in the worktree;
   - has a symbolic link anywhere on its path, or a real path outside
     the worktree's real path.
2. Starts `command ++ files` with `cwd` at the worktree, as a new
   process group, with `TMPDIR`, `TMP` and `TEMP` set to the launch's
   temporary directory, plus `env`. No shell sits between them. The
   files go to the runner unchanged; which tests run is the runner's
   semantics (vitest reads them as path filters), and the design claims
   nothing about it (D2).
3. Opens the output file in the temporary directory and gives it to the
   child as stdout and stderr, with stdin from `/dev/null`, so no pipe
   can hold `tl-test` open; it waits only for the child's exit (F3).
4. Makes the group's leader a small holder process of its own (A1).
   The holder starts the command inside its group and stays alive until
   the group is killed, so the group id cannot be reused while
   `tl-test` may still signal it. The holder also watches a pipe from
   `tl-test`; when that pipe closes, because `tl-test` died by any
   means, SIGKILL included, the holder kills the group. This narrows
   ruling 7's SIGKILL blind spot to the holder itself being killed.
5. When the command's process exits, or `timeLimitSeconds` passes, or
   `tl-test` is itself interrupted, sends SIGTERM to the group, waits a
   grace period of at most 10 seconds (A14), then sends SIGKILL to the
   group. Leftover processes in the group are killed after a normal run
   too: a test that leaves a background process and exits 0 still
   reports PASSED, and the process dies (A1, reproduced by the
   coordinator). Before any `kill`, `tl-test` checks that the group id
   is greater than 1 and equals the holder's pid; `kill(0)` and
   `kill(-1)` can never be sent.
6. Prints the last 60 lines of output, at most 16 KiB, each prefixed
   with `| `, and then the result line last, so a line in the output
   that looks like a verdict cannot be mistaken for one (A9). It exits
   with a code for each outcome:

| Outcome | Printed | Exit |
|---|---|---|
| Passed | `tl-test <name>: PASSED in <s>s` | 0 |
| Failed | `... FAILED (exit <n>) in <s>s` | 1 |
| Killed by a signal it did not send | `... KILLED (signal <SIG>)` | 2 |
| Timed out | `... TIMED OUT after <limit>s` | 3 |
| Refused | `... REFUSED: <reason>` | 4 |
| Could not start | `... DID NOT START: <reason>` | 5 |
| Interrupted | `... INTERRUPTED (signal <SIG>)` | 6, after which `tl-test` re-raises the signal (A6) |

The exit codes are the coordinator's call. KILLED means the command's
own process died by a signal `tl-test` did not send. That separates a
signal death of the runner itself from a failed test, as Waxwing's
waxwing-3 item 5 asked. Runners that report a worker's signal death as
an exit status (vitest, `node --test`, `npm test`) show as FAILED; for an
exit status above 128 the line adds "(exit <n>, possibly <SIG>)" (A11).

The output file is created with `O_CREAT|O_EXCL|O_NOFOLLOW`, under a
unique name in a directory made for that run, and the tail is read
through the descriptor already held (A9). The steps' numbering above
replaces the earlier draft's.

`tl-test` also signals its child group, SIGTERM then SIGKILL, when it
receives SIGTERM, SIGINT or SIGHUP itself (ruling 7).

**Blind spot:** nothing cleans up in two cases. A process that leaves
the group (it calls `setsid`, or daemonizes, as tarlatan's own suite
does) escapes step 5. If the holder itself is killed by SIGKILL, the
group is orphaned. Tarlatan never signals, and group cleanup at the
step's end waits for B14/B15. `status` does not show these processes:
its process evidence lists only the client's recorded group (A4). The
briefs tell agents not to start background services.

**Removing the temporary directory.** Tarlatan removes it outside the
sandbox, while an escaped process may still be alive and could swap a
directory for a link mid-removal (the `remove_dir_all` race,
CVE-2022-21658). Removal therefore renames the directory out of the
sandbox's reach first, then deletes it with directory-relative,
no-follow operations (`O_NOFOLLOW|O_DIRECTORY`, `unlinkat`), and never
follows a link (A8).

### The time cap

The client kills a Bash call at its Bash timeout (`BASH_MAX_TIMEOUT_MS`,
600 seconds by default; the key is present in the pinned 2.1.331). If
the client killed `tl-test` first, the agent would see the client's
timeout and no result line. So `timeLimitSeconds` is capped at 540,
leaving room for the grace period and the output. The launch sets the
client's default Bash timeout to its maximum (ruling 7; the variable's
name in 2.1.331 is the probe's to confirm), and the briefs also tell
the agent to pass the maximum. Raising the maximum itself
(`BASH_MAX_TIMEOUT_MS`) is left out of this tranche. The launch changes
the default timeout only when test commands are configured (A10). A
Bash call run in the background is not bounded by the client's
timeout; `tl-test`'s own limit still bounds it (A6). A longer run belongs to `tl check`.

**Corrected after probe 1** (`research/live/agent-run-tests-probe-2026-11-30.md`):
in 2.1.331 the client does not kill a Bash call at its timeout. It moves
the command to the background, and stops it with SIGTERM after 10
minutes there. `tl-test`'s own limit is therefore the only bound on a
run, and the 540-second cap keeps the result in the foreground rather
than ahead of a kill. The probe also found that the client's sandbox
lets the agent write `/private/tmp/claude-<uid>/` by default. The
launcher, the launch file, the temporary directory and the state
directory must not lie there, and `tl-test` refuses to start if its own
files do.

### The profile

`claudeEditingSettings` gains the test commands and the launch's
grants as inputs. With test commands configured, it adds:

- `Bash(<tl-test path> *)` to `allow`;
- the launch's temporary directory and the configured `writablePaths`
  to the sandbox's write allowances (`allowWrite`, present in 2.1.331;
  the probe confirms its semantics). The temporary directory lies
  outside the state directory, under a tarlatan-owned scratch root,
  made 0700 and fresh per launch, because a deny of the state
  directory would win over an allow inside it (builder check,
  coordinator's call);
- the tl-test path, the launch file and the state directory to
  `denyWrite`, explicitly, even if they already sit outside the
  writable set.

With a network grant it sets `network.allowedDomains` to the granted
domains, and `allowLocalBinding` when local binding is granted. Every
existing denial stays: the git directories, the protected names,
`git commit`, `git push`, `git config`, `curl`, `WebFetch`,
`WebSearch`. The settings stay deterministic: the same inputs give the
same bytes.

### Network grants

`tl implement` and `tl correct` take a repeatable
`--allow-network <domain>` and `--allow-local-bind`. A domain is a
plain hostname, with no wildcard, no scheme and no port. That is
stricter than what the client accepts, and is the coordinator's call
under "take the stricter option". A grant:

- covers one launch. A later step or a `retry` must state it again;
- is recorded in the log with the step's launch event, and shown by
  `status` for the step;
- is refused for `review`, whose profile this tranche leaves alone;
- is refused when the target has no test commands (A10).

**What a grant really opens (A3).** The sandbox's network settings
apply to every Bash command of the launch, not only to `tl-test`. Reads
are unrestricted, so code in the sandbox can read the owner's
credentials and use them against a granted domain: with `github.com` or
`api.github.com` it could push to the target's remote, the supervisor
branch included, as the owner, since the `git push` deny binds only the
agent's own command lines; with `registry.npmjs.org` it could publish.
So when any grant is present, the profile adds `denyRead` for the known
credential stores: `~/.ssh`, `~/.config/gh`, `~/.npmrc`, `~/.netrc`,
`~/.git-credentials`, `~/.config/git/credentials`, `~/.docker`,
`~/.aws`, the Codex homes and `~/.claude`'s credentials. The probe
checks whether sandboxed `git` can still reach the macOS keychain helper.
`status` and the coordinator's first-time permission question both state
this consequence. A denylist of credential stores is incomplete by
nature; the residual is stated.

This changes the project log's events. v0.3.0 is a minor release, so
an older release refuses the newer log, as the store version check
already enforces. The CHANGELOG records it.

**Deferred after probe 3 (owner, 2026-12-01).** Network grants are not
part of v0.3.0. Probe 3 (`research/live/agent-run-tests-probe-2026-11-30.md`)
showed that code in the sandbox can obtain the owner's GitHub credential
from the macOS keychain through `git-credential-osxkeychain`, silently,
whatever `denyRead` lists, since the keychain is a Mach service.
With any grant that credential could leave the machine. v0.3.0's
agent-run tests stay network-free; grants return in a later release once
a design shows keychain access can be shut off for the sandbox. The
residual without network: since v0.1.0 a check command has run the
agent's code, which can read the credential and write it into the
worktree, where only review stands between it and a push. The owner's
mitigation is to remove `git-credential-osxkeychain` from the github.com
item's "Always allow" list, so any read prompts.

### Briefs and the handoff

The implement and correct briefs list each test command's name, its
file patterns and its time limit, with the exact way to call
`tl-test`. They state that:

- runs are the agent's own feedback, not a gate;
- the handoff must list each run (command name, files, result line)
  under a heading that labels them as the agent's report, unverified
  by tarlatan;
- the agent must not start background services from a test.

The review brief tells the reviewer that every statement in the
handoff about tests or their results is the agent's unverified claim,
whatever heading it sits under (A13). Tarlatan adds nothing to it.

### Coordinator guidance

The `tl-coordinator` skill draft (`~/Desktop/skills/skills/tl-coordinator/`)
gains a rule: before passing `--allow-network <domain>` or
`--allow-local-bind` for a target for the first time, ask the owner and
record the permission (ruling 5). After that, the coordinator may pass
the same grant for that target without asking.

### Configuration and the binding

Test commands are not part of the target binding, as check commands
are not (dogfood-3b). The owner may change them between steps. Each
launch keeps the launch file it ran with among the step's records, so
what an agent could run is recorded (builder check, coordinator's call).

### Network reach

The client's sandbox filters network through a local proxy and sets
the proxy variables for commands. `tl-test` passes them through to the
child. A tool that ignores them (Node's built-in `fetch` without
`NODE_USE_ENV_PROXY=1`, for example) cannot reach a granted domain. The
command's `env` can set such a switch. The design claims reach only for
tools that honor the proxy, and the probe checks one (builder check,
coordinator's call).

### Preflight

`session open` already accepts a worktree whose check commands cannot
start (roadmap A2, the lost `node_modules`). For test commands,
`implement` and `correct` refuse to launch when a configured command's
program cannot be found from the worktree. This is a cheap check that
saves a launch. It does not prove the tests run.

## What the probes must settle first

The builder's first task, before code, is a sandbox probe with the
pinned client (the probe script `~/.config/tarlatan/probe.sh`, updated
to render this profile). Each item is a fact, a source that can
establish it, and a counterexample that would show the expected signal
without the fact:

| Fact | Source | Counterexample to rule out |
|---|---|---|
| `allowWrite` grants writes to the temporary directory and nowhere else | A probe that writes there and to a sibling directory | A write that succeeds only because the sibling is already writable (`/tmp`) |
| Child processes of a Bash command inherit the sandbox | A test that spawns `git init` in the temp dir and a write to the worktree's `.git` | A denial that comes from the permission rules, not the sandbox |
| Tarlatan's vitest, git and `bun` honor `TMPDIR` on macOS | Run a tarlatan test file that makes a temp dir | A tool that uses `confstr(_CS_DARWIN_USER_TEMP_DIR)` and ignores `TMPDIR` |
| `tl-test` can make a process group and signal it inside Seatbelt | A test that hangs past its limit, and one that leaves a background process and exits 0 | A child that exits on its own before the limit |
| The holder kills the group when `tl-test` is killed by SIGKILL | Kill `tl-test` with SIGKILL during a hanging test | A group that died of its own limit |
| Which signal the client sends, to which process, on its Bash timeout, on the owner's interrupt and on exit, and how a background Bash call is treated | Runs of `tl-test` under each | A run that ended for another reason |
| Sandboxed `git` cannot reach the keychain credential helper, and `denyRead` blocks the credential stores | A probe read of each store and a `git credential fill` | A read that fails because the file is absent |
| Unix sockets (Docker's, the SSH agent's) stay unreachable | A connect from a test | A socket that is absent |
| `allowLocalBinding` allows a localhost listener and nothing else | A test that listens on 127.0.0.1 and one that connects out | A connection refused for an unrelated reason |
| A granted domain is reachable from `tl-test`'s child through the proxy, and an ungranted one is not | A test that fetches both | A failure from DNS or the remote, not the sandbox |
| The permission rule for `tl-test` refuses a compound or substituted command (`tl-test unit a.ts; rm x`, `$(...)`) | The probe's denial text | A command that fails for another reason |

A fact the probe contradicts comes back to the owner before the plan
proceeds.

## Approaches

The owner chose B on 2026-11-30.

- **A. Wildcard permission rules,** such as `Bash(bun run test *)`.
  Smallest change, one more rule shape. Tarlatan cannot check the
  arguments. A hang is bounded only by the client's Bash timeout, which
  may not kill the process tree. A signal death looks like a failure.
- **B. A runner tarlatan provides (`tl-test`).** One allowed command.
  It checks the arguments, runs the configured argv in its own process
  group under a time limit, and reports four outcomes distinctly.
  Medium-sized. It is the only option that bounds a hang reliably and
  separates a kill from a failure, and both have cost the targets
  rounds.
- Dropped: an MCP tool (it would run the tests outside the client's
  sandbox, and the L03 ruling keeps MCP servers out of the editing
  profile); tarlatan running the tests between turns (that is
  `tl check`).

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Containment | Claude Code's Bash sandbox (Seatbelt, bubblewrap), vendor settings | Faithful: configured, not reimplemented |
| Glob matching of files | picomatch with `dot: false`, no braces or extended globs; the oracle uses the same dot rule (A12: `Bun.Glob` matches dot-directories, picomatch's default does not) | Faithful |
| Bounding a run with a holder process as the group leader | The subreaper or holder pattern (tini, dumb-init), with POSIX `kill(-pgid)` | Adapted: a holder that also watches a pipe from its parent |
| Removing a directory others may still write | `unlinkat` with `O_NOFOLLOW`, after the `remove_dir_all` fix (CVE-2022-21658) | Faithful |
| Path checks (plain components, no links, real path inside the worktree) | `realpath(3)` and `lstat(2)`; the containment check is the standard prefix test on canonical paths | Adapted: the plain-component rule is tarlatan's own (as `plainAbsolutePath` is today) |
| Bounding a run | POSIX process groups, `setpgid` and `kill(-pgid)`, SIGTERM then SIGKILL (Stevens and Rago, APUE, chapters 9 and 10) | Faithful |
| Running without a shell | `execve` of an argv array | Faithful |
| Grants per launch, logged with the launch | Tarlatan's existing waiver handling | Adapted: a waiver expires the same way |
| The outcome table and exit codes | None | Invented. A small closed vocabulary, reviewed as such |

## Left to the builder

- The executable's form: a script tarlatan writes per launch, or a
  fixed file in the release worktree. It must meet the path rules
  above.
- Where the launch file (in the state directory) and the scratch root
  for temporary directories live. Both must be fresh per launch, and
  the temporary directory is removed at the step's end.
- The grace period between SIGTERM and SIGKILL, at most 10 seconds.
- How the closed vocabularies (outcomes, refusal reasons) enter
  `closedNames` (AGENTS.md, "Closed vocabularies").
- Splitting the work into dogfood slices. The coordinator suggests two:
  (1) configuration, `tl-test`, profile, briefs; (2) network grants,
  the log change and `status`.

## Open items for the owner

These are coordinator's calls, listed so the owner can check them:

- The 540-second cap on `timeLimitSeconds`.
- `maxFiles` defaulting to 50.
- 60 lines of output tail.
- Domains without wildcards.
- No test commands, and no network grants, for the reviewer in this
  tranche.

## Builder check

One fresh Opus agent, read-only, 84,233 tokens, seven questions.
Answered in this note: per-command grants (`writablePaths`), the
temporary directory's place, Waxwing's test command, the binding and
network reach. Taken to the owner: questions 1 (what cleans up a run's
processes, given that tarlatan never signals; ruling 7) and 7 (whether Linux is
a launch platform; ruling 8).

## Adversarial review

The coordinator's own passes (2026-11-30), before the independent
reviewer. No code exists yet, so every check named below is one the
plan must build; "argument" marks a claim backed by reasoning only.

### Claims ledger

| # | Claim | Backing |
|---|---|---|
| C1 | `tl-test` accepts a file only when it is a relative path of plain components, matches a configured pattern, is a regular file in the worktree, has no symbolic link on its path and has a real path inside the worktree's real path | To build: the path oracle (below) over small trees, and fixtures per refusal |
| C2 | `tl-test` accepts every file meeting C1's conditions (completeness) | To build: the same oracle, run in the accepting direction |
| C3 | `tl-test` never passes a flag to the runner as a file | Argument, refuted in the soundness pass (F1); fixed by D1 |
| C4 | The runner runs the files named | Argument, refuted (F2); replaced by D2 |
| C5 | Every run ends within `timeLimitSeconds` plus the grace period, and every process still in its group dies at the end of every run, normal or not | To build: a hanging fixture, a fixture ignoring SIGTERM, a fixture whose grandchild holds stdout; probe row for Seatbelt |
| C6 | Processes that leave the group, and the group of a `tl-test` killed by SIGKILL, are not cleaned up | Stated blind spot (ruling 7) |
| C7 | The outcome reported is one of six, chosen from the exit status and whether `tl-test` sent the signal | To build: one fixture per outcome, and the race fixture (child exits as the limit passes) |
| C8 | The launch file `tl-test` reads cannot be chosen by the agent | Argument; requires D3 |
| C9 | The sandbox widens only by the temporary directory, the configured `writablePaths` and the launch's network grants | To build: a settings-bytes test per input; probe rows |
| C10 | With no test commands and no grants, the settings bytes and the launch's argv and environment are as today | To build: equality test against today's fixtures |
| C14 | Only `tl-test`'s module sends signals in tarlatan's code, and only to its own holder's group | To build: a syntax-tree gate allowing `kill` only there, beside `test/runtime/git-process-gate.test.ts` |
| C11 | A `writablePaths` entry that would break one of tarlatan's boundaries is refused | Argument, weakened in the soundness pass (F4); D4 |
| C12 | A network grant covers one launch and is logged with it | To build: log and `status` tests; a `retry` without the switch launches without the grant |
| C13 | A grant names exact hostnames; local binding is separate | To build: decoder fixtures; probe rows |

### Restrictions table

| Restriction | Why believed harmless | Challenge example |
|---|---|---|
| Plain ASCII characters only in file arguments | Test files have plain names | A test file with a space or non-ASCII name cannot be named (completeness loss, accepted) |
| Glob matching is case-sensitive; APFS by default is not | Agents copy paths from listings | `Test/a.test.ts` names an existing file and is refused (accepted; the refusal names the pattern) |
| No zero-file runs | A full run belongs to the check commands and `tl check` | A runner whose useful mode takes no files (Waxwing's build) is a check command instead |
| No symbolic links on the path, even inside the worktree | Targets do not link test directories | A target that links `test/` to a shared tree cannot use `tl-test` (stated) |
| One time limit per command, not per file | A run of a few files fits | Fifty slow files time out together; the agent names fewer |
| Domains without wildcards | Grants are few and named | A registry behind a CDN with many hostnames needs each named |

### Soundness pass (try to accept what should be refused)

- **F1.** A pattern at the top level, such as `*.test.mjs`, matches a
  file named `--import=x.test.mjs`, which is plain characters and can
  exist. `node --test` reads it as a flag. Fix D1: refuse an argument
  whose first character is `-`, and refuse a configured pattern that
  could match one.
- **F2.** vitest reads positional arguments as filters on the path, not
  as paths: `test/a.test.ts` also runs `othertest/a.test.ts`. C4 is
  false for vitest. Fix D2: the design claims only that `tl-test`
  checks its arguments and passes them on unchanged; what the runner
  does with them is the runner's semantics. The brief tells the agent
  to read the result line, not to assume which files ran.
- **F3.** A child writing to an inherited pipe keeps the pipe open after
  the group is killed, if a grandchild left the group; `tl-test` would
  wait for end of file forever. This is the problem tarlatan already
  documents for its clients (`src/program/README.md`). Fix: the child's
  stdout and stderr are the output file itself, not a pipe, and stdin
  is `/dev/null`; `tl-test` waits only for the child's exit, then reads
  the file's tail. Tarlatan's own suite starts detached children
  (`test/program/inherited-pipe.test.ts`), so this case is ordinary.
- **F4.** C11's refusal list is a denylist. A `writablePaths` entry of
  `~/.config` contains `~/.config/tarlatan`, its wrappers and the
  owner's check; `~/.zshrc` and `~/.gitconfig` run code or change git
  outside the sandbox later. Fix D4: refuse any entry that equals or
  contains the home directory, the tarlatan configuration directory,
  `~/.claude`, `~/.codex`, the state directory, the release worktree,
  the worktree or any git directory, and any entry that is a dotfile
  or dot-directory directly under the home directory. State the
  residual: a writable cache that a later unsandboxed process executes
  is a way out, and effects there are invisible to review. (The owner's
  check already runs the agent's code outside the sandbox, so this
  widens an existing exposure rather than opening a new class.)
- **F5.** macOS links `/var` to `/private/var` and `/tmp` to
  `/private/tmp`. A temporary directory or `writablePaths` entry
  rendered by its unresolved path may not match what Seatbelt checks.
  Fix: the profile renders real paths, and the probe writes through
  both forms.
- **F6.** If `tl-test` finds its launch file by an environment variable
  or an argument, the agent can point it at a file it wrote, with any
  command and any patterns. Nothing leaves the sandbox, but C1 and C3
  become void. Fix D3: the launch file's path is fixed in the allowed
  command line or in a per-launch script outside the worktree, never
  read from the environment or the agent's arguments.
- **F7.** `allowLocalBinding` may also let a test connect to services
  already listening on the machine (a database, Docker's socket). Fix:
  a probe row; if it does, the design says so and the grant's
  description in `status` names it.

### Completeness pass (try to refuse what should be accepted)

- A valid file deep in the tree (`test/a/b/c/d.test.ts`) under
  `test/**/*.test.ts`: accepted, provided the matcher's `**` matches
  zero or more directories; the oracle checks both depths.
- A file whose name has dots (`a.b.test.ts`) and a hyphen
  (`d-e.test.ts`): accepted by the character rule.
- The worktree reached through a linked parent (`~/Desktop` a link):
  C1's real-path test must canonicalize the worktree too, or every file
  is refused. Fix: compare real paths on both sides; a fixture builds
  the worktree under a link.
- The child exits normally a moment after the limit: reported as timed
  out only if `tl-test` sent the signal before it saw the exit (C7's
  race fixture).

### Distinguishing examples

| Claim | Nearby variant | Separating example |
|---|---|---|
| C1 | "matches the pattern" alone | `test/link/a.test.ts` where `link` points outside: matches, refused |
| C1 | "real path inside the worktree" alone | `test/l.test.ts` linking to `test/m.test.ts` inside: real path inside, refused for the link |
| C3 | "no `-` after a slash" | `--import=x.test.mjs` at the top level (F1) |
| C5 | "the child is killed" | a grandchild in the group sleeping with stdout inherited: must die too |
| C5 | "`tl-test` returns" | a grandchild that left the group holding a pipe (F3) |
| C7 | "exit status above 128 means timed out" | the child killed by a signal `tl-test` did not send: KILLED, not TIMED OUT |
| C11 | "refuse paths inside the home directory" | `~/.cache/bun` must be accepted; `~/.config` must be refused |
| C12 | "grant on the session" | `retry` of the same step without the switch: no network |

### Oracle (to build with the code)

Grammar: worktrees of at most three directory levels with at most two
entries each, each entry a regular file, a directory, a FIFO or a
symbolic link to an entry inside or outside the worktree; arguments
from the alphabet `a`, `.`, `/`, `-`, `t` and the names in the tree, up
to 12 characters; patterns from `*`, `**`, `a`, `/`, `.test` up to
three segments. Semantics, written without the procedure's code:
canonicalize with `realpath`, `lstat` each prefix, match with a
regular expression translated from the restricted glob by hand. The
oracle and `tl-test`'s check must agree on every input, in both
directions. The bound is evidence, not proof.

### Open items

- C5's Seatbelt behavior, C9's `allowWrite` semantics, F5 and F7 rest
  on the probe.
- Every "to build" row is open until the plan's fixtures exist.

### Independent review (2026-11-30)

One fresh Opus agent, 102,276 tokens, with experiments in a scratch
directory (node 26.6.0, bun 1.3.6), no git and no clients. Verdict:
approve with fixes. Fifteen findings, A1 to A15. The coordinator
reproduced A1, A5, A7 and A12 by experiment and checked the rest
against the text and the code. Every one is accepted, and the fixes
are written into the design above:

| # | Finding | Disposition |
|---|---|---|
| A1 | A process left in the group outlives a normal run; the group id can be reused before SIGKILL; `kill(0)` unguarded | Holder process as leader, group killed after every run, pgid guard, claim C14 |
| A2 | `writablePaths` denylist misses direct ways out (`~/.claude/hooks`, the release worktree, PATH directories, LaunchAgents) and may check the unresolved path | Allowlist of cache roots, checked on both paths |
| A3 | A network grant exposes every readable credential to the granted domain, for every Bash command of the launch | `denyRead` of credential stores with any grant, probe row, the consequence stated to the owner |
| A4 | `status` never shows `tl-test`'s processes | Sentence corrected |
| A5 | Bun loads `bunfig.toml` preload and `.env` from the worktree into `tl-test` | Node or a compiled binary by absolute path; hostile-directory fixture |
| A6 | No outcome for an interrupted run; the client's signal unprobed; background Bash unbounded by the client | INTERRUPTED outcome; probe row; `tl-test`'s own limit stated |
| A7 | Plain `node a b` runs only `a` and passes | `maxFiles: 1` for one-script runners |
| A8 | The temporary directory's removal can be raced into deleting outside | Rename, then no-follow directory-relative removal |
| A9 | Output file can be linked, a FIFO, flooded, or forge a verdict line | `O_EXCL|O_NOFOLLOW`, byte cap, prefixed tail, result last |
| A10 | C10 wrong as worded; timeout change unconditional | Conditional on test commands; grants refused without them; C10 reworded |
| A11 | KILLED covers only the leader | Stated; exit above 128 annotated |
| A12 | The two named glob matchers differ on dot-directories | picomatch, `dot: false`, named |
| A13 | Ruling 1's label rests on the brief | The review brief covers every test statement |
| A14 | Grace period unbounded | At most 10 seconds |
| A15 | Typo guards by text; spaces in elements; `env` can override `TMPDIR` | Basename check, no spaces, reserved names |

Claims the reviewer tried to break and could not: D1, F3, C1's path
checks, D2, C12, C13, and the absence of network without a grant.
