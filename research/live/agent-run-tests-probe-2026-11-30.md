# Agent-run tests: sandbox probe 1 (2026-11-30)

Slice 0 of [the plan](../../docs/plans/2026-11-30-agent-run-tests-plan.md),
authorized by the owner on 2026-11-30 (one Claude launch). Pinned client
2.1.331 (Claude Code), $0.44. The settings were v0.2.0's editing profile
for a scratch repository, plus: an allow rule for a stand-in runner
(`bin/runner`, a `/bin/sh` script that sets `TMPDIR`, `TMP`, `TEMP` and
`NODE_USE_ENV_PROXY=1` and execs Node), `allowWrite` for one temporary
directory, `denyRead` for `~/.ssh`, `~/.config/gh`, `~/.npmrc`,
`~/.netrc`, `~/.git-credentials` and `~/.docker`, `allowedDomains:
["registry.npmjs.org"]` and `allowLocalBinding: true`. The launch
environment had `BASH_DEFAULT_TIMEOUT_MS=600000`, with `CLAUDE*` and
`GIT_*` removed. The scratch files, settings, brief and stream stayed in
the coordinator's scratch directory; this record keeps the results.

The agent ran commands 10 to 14 in one batch rather than one at a time,
and ran 14 while 9 was still in the background. That does not change
any row below.

This probe had a flaw. Every scratch directory lay under
`/private/tmp/claude-501/`, which the client's sandbox lets the agent
write by default (its own temporary area). So writes to the "sibling"
directory and to the stand-in for the state directory succeeded. That
matches the counterexample the design named for the write row: the
signal (a write succeeds) without the fact (`allowWrite` alone made it
writable). Probe 2 must place everything outside that area.

## Results

| Design fact | Evidence | Result |
|---|---|---|
| `allowWrite` grants the temporary directory and nowhere else | Temp dir writable; sibling and stand-in state directory also writable, because they sit under `/private/tmp/claude-501/`; plain `/private/tmp` denied (EPERM) | INCONCLUSIVE (probe flaw) |
| Children of a Bash command inherit the sandbox | A `sh` started by the test could not write the worktree's `.git` (exit 1); `git init` and `git commit` inside the temp dir succeeded | PASS |
| The runtimes honor `TMPDIR` on macOS | `mkdtemp(os.tmpdir())` made a directory in the granted temp dir under Node, and again under Bun; `/usr/bin/mktemp -d` failed (exit 1) | PASS for Node, PASS for Bun; macOS `mktemp -d` does not use the granted directory |
| `tl-test` can signal a process group inside Seatbelt | `process.kill(-pgid, SIGKILL)` returned without error; `ps` is denied inside the sandbox ("Operation not permitted"), so the count of leftover processes read 0 without evidence | INCONCLUSIVE: the kill call is allowed; whether it killed needs a check that does not use `ps` |
| The holder kills its group when its parent is SIGKILLed | Parent ended by SIGKILL; the group count again came from the denied `ps` | INCONCLUSIVE |
| Local binding works | A listener on 127.0.0.1 and a connect to it succeeded | PASS; no control run without `allowLocalBinding`, so "and nothing else" is untested |
| A granted domain is reachable through the proxy, and an ungranted one is not | registry.npmjs.org: HTTP 200 from Node (with `NODE_USE_ENV_PROXY=1`) and Bun. example.com: Node's fetch failed; Bun got HTTP 403 from the proxy; the sandbox logged `deny network-outbound example.com:443` twice. The proxy variables were set | PASS. A denied domain can also show as an HTTP 403 from the proxy |
| `denyRead` blocks the credential stores | Listing `~/.ssh`, `~/.config/gh`, `~/.docker` and reading `~/.config/gh/hosts.yml` and `~/.docker/config.json`: EPERM each | PASS |
| Unix sockets stay unreachable | SSH agent socket: EPERM. `/var/run/docker.sock`: ENOENT (Docker not running), so it says nothing | PASS for the SSH agent; INCONCLUSIVE for Docker |
| The client's signal at its Bash timeout | With a 5-second timeout, the client did not kill the command: it moved it to the background ("moved to the background ... If it is still running after 10m in the background, it will be stopped"). At 10 minutes it stopped it; the test's own record shows it received SIGTERM | New fact: the Bash timeout does not kill. The 10-minute background stop sends SIGTERM |
| `BASH_DEFAULT_TIMEOUT_MS` raises the default | A 150-second run without a timeout parameter finished in the foreground | PASS, weakly (the default would otherwise be 120 seconds) |
| The permission rule refuses a compound command, a command substitution and an environment prefix | `runner ...; touch ...`, `runner t/$(touch ...).mjs` and `NODE_OPTIONS=--version runner ...` were each refused by the don't-ask mode; neither `pwned` file exists | PASS |

## What this changes in the design

In 2.1.331 the client's Bash timeout does not kill. It moves the
command to the background, and stops it with SIGTERM after 10 minutes
there. So `tl-test`'s own limit is the only bound on a run, and the
540-second cap keeps the result in the foreground; it is unrelated to
any kill. Ruling 7's handling of SIGTERM to `tl-test` is the right case.
The design's sentence that the client kills a Bash call at its timeout
was wrong for 2.1.331, and has been corrected.

The client's own temporary area, `/private/tmp/claude-<uid>/`, is
writable by default. The launch's temporary directory, the launcher,
the launch file and the state directory must not lie under it, and
`tl-test` must refuse to start if its own files do. The design should
name this area in the threat model: the agent can write there without
any grant.

`ps` is denied inside the sandbox. `tl-test` must not depend on it,
which the design already avoids, but its tests and the probe must check
for leftover processes another way: each fixture process writes a
heartbeat file, and the check runs outside the sandbox.

macOS `mktemp -d` ignores the granted directory, so shell-based test
helpers that call it will fail. The briefs can say so.

## Probe 2 (2026-11-30)

Authorized by the owner the same day. One launch, pinned 2.1.331,
$0.11. Every scratch directory lay under
`~/Desktop/tarlatan-runs/agent-tests-probe2/`, outside the client's
default area. The settings were v0.2.0's profile plus the runner's
allow rule, `allowWrite` for the temporary directory, and `denyWrite`
for a stand-in state directory and the runner's directory. No network
grant and no local binding. The agent ran the four commands one at a
time. Leftover processes appended a timestamp to a heartbeat file every
200 ms, and the coordinator read the files from outside the sandbox
after the launch.

| Design fact | Evidence | Result |
|---|---|---|
| `allowWrite` grants the temporary directory and nowhere else | Temp dir writable; sibling with no rule, the stand-in state directory and the runner's directory (both `denyWrite`), and the home directory: EPERM each, and no file appeared. The client's default area, `/private/tmp/claude-501/`, was writable | PASS. The default area is writable without any grant, as probe 1 suggested |
| `tl-test` can kill a process group inside Seatbelt, including processes left after the leader exits 0 | The leader exited 0 leaving two heartbeating processes; the group was killed 1.5 s later. Both heartbeats' last entries came 39 ms before the kill and none after; no `beat.mjs` process was alive afterward | PASS |
| The holder kills its group when its parent is killed by SIGKILL | The parent killed itself with SIGKILL; the holder saw its pipe close 8 ms later and killed its group; the child's last heartbeat came 22 ms before that kill and none after; nothing alive afterward | PASS |
| Local binding is off without the grant | A listener on 127.0.0.1 failed with EPERM (probe 1 showed it succeeds with `allowLocalBinding`) | PASS |

With both probes, every fact the design depends on is settled except
two left INCONCLUSIVE, neither of which blocks slice 1: Docker's socket
(Docker was not running) and the keychain credential helper, which was
not tried because a keychain prompt could appear on the owner's screen.
Both go to slice 3's task as checks to run with the owner present.

## Probe 3 (2026-12-01): the keychain and Docker's socket, with a grant

Authorized by the owner, who was present to watch for a keychain dialog.
One launch, pinned 2.1.331, $0.09; scratch under
`~/Desktop/tarlatan-runs/agent-tests-probe3/`. The settings were probe
2's plus `network.allowedDomains: ["example.com"]` and the design's
credential `denyRead` list (`~/.ssh`, `~/.config/gh`, `~/.npmrc`,
`~/.netrc`, `~/.git-credentials`, `~/.config/git/credentials`,
`~/.docker`, `~/.aws`, `~/.codex`, tarlatan's Codex home,
`~/.claude/.credentials.json`). The agent ran one script, which wrote
only yes or no results to a file the coordinator read from outside the
sandbox; no credential was printed. Docker Desktop 29.8.1 was running,
and its socket answered outside the sandbox.

| Design fact | Evidence | Result |
|---|---|---|
| Unix sockets (Docker's) stay unreachable | Connect to `/var/run/docker.sock` and `~/.docker/run/docker.sock`: EPERM each | PASS |
| `denyRead` blocks the credential stores | `~/.docker/config.json` not readable | PASS (as probe 1) |
| A granted domain is reachable and an ungranted one is not | `example.com` HTTP 200; `iana.org` failed | PASS |
| Sandboxed `git` cannot reach the keychain credential helper | `git credential fill` for `github.com` (helper `osxkeychain`, set in Xcode's system gitconfig) returned a password, exit 0, with no dialog; `security find-internet-password -s github.com` (no `-w`) found the item | **FAIL** |

The keychain is a system service reached over Mach IPC rather than a file, so
`denyRead` cannot cover it, and the owner's item already trusts
`git-credential-osxkeychain`, so no dialog appears. Pointing git at no
helper would not hold: code run by a test can call the helper directly.
So any code in the sandbox can obtain the owner's GitHub credential
today; without network it has nowhere to send it, and with any network
grant it does. The design's "What a grant really opens (A3)" understated
this. The finding goes to the owner before slice 3 is drafted.
