# Diagnosing `tl check`'s holder deaths (GitHub #5)

## What was reported

On the owner's work machine (v0.3.0, a Go repository), `tl check` first
failed under Node 20: the holder could not load
`src/runtime/test-holder.ts` (`ERR_UNKNOWN_FILE_EXTENSION`). With Node 26
first on `PATH`, the holder started, `./build.sh` printed its opening
timestamp, and about five seconds later the run ended
`NotRun(CommandLost)`; lint was skipped. `./build.sh` run directly exited
0. The owner waived the gate. #7 follows from this: with no check result,
the Codex reviewer tried to rerun the checks and could not.

## What the code says

The holder (`src/runtime/test-holder.ts`) runs the command inside its
own process group, as a new session with an empty environment, stdin
from `/dev/null` and the output file as stdout and stderr. `tl-test`
records `RunHolderDied` when fd 3 closes with no end report
(`src/domain/test-holder.ts:93`: "the holder died first, as when the
command kills its own group"), and `tl check` turns any such entry into
`NotRun(CommandLost)` (`src/features/check-outcome.ts:57`). The holder
ignores SIGTERM and the other catchable signals, so only SIGKILL or a
fault signal ends it.

## Hypotheses, most likely first

1. **The build signals its own process group.** A script with
   `trap 'kill 0' EXIT` (or `kill -- -$$`, `pkill -g`, `kill -9 0`) in a
   step, or a tool that does the same, sends the signal to every process
   in the group. Under `tl check` that group holds the holder; run
   directly, the script leads its own group and nothing else is in it.
   SIGTERM would be ignored by the holder, so this needs SIGKILL or a
   group kill the holder cannot ignore. Fits: dies part way, direct run
   passes, only the opening timestamp in the output (if the step that
   kills is early).
2. **The empty environment.** `go` with no `HOME` or `GOCACHE` fails
   fast with a message, which would end `RunEnded` with a non-zero exit,
   not a holder death, so this alone does not fit; but a wrapper that
   reacts to a failure by killing its group would turn it into (1).
3. **The holder is killed from outside**: memory pressure (macOS
   jetsam) or a security agent on a managed machine. Fits a managed work
   machine; the unified log would show it.
4. **Node 26 and the holder**: a fault in Node itself, or a behavior
   change in `child_process` or `net.Socket` on fd 3 in Node 26 (the
   holder is tested under Bun's Node compatibility and Node 22 here).

## What to collect on the work machine

Nothing from that machine reaches this one; the owner runs these there
and pastes or files the results.

1. `grep -nE "kill( -[0-9A-Z]+)? (0|-- *-)|pkill|killall|trap" build.sh`
   and the same over any script it calls. A hit is hypothesis 1.
2. Reproduce outside tarlatan, as the holder runs it: a new session, an
   empty environment and stdin from `/dev/null`, in the repository:
   `env -i PATH="$PATH" perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' ./build.sh < /dev/null > /tmp/build.out 2>&1; echo "exit=$?"`.
   Then the same with `HOME="$HOME"` added to `env -i`. An exit status
   above 128 is a signal (137 is SIGKILL). Compare `/tmp/build.out` with
   a direct run's output.
3. The failed run's own output file and record: `tl status` names the
   check run; its output file in the state directory holds what the
   command printed before it died.
4. `node --version`, and whether the machine is managed (MDM, endpoint
   security).
5. Around the failure's time, the unified log:
   `log show --start "<time - 1m>" --end "<time + 1m>" --predicate 'eventMessage CONTAINS[c] "kill" OR eventMessage CONTAINS[c] "jetsam" OR process == "node"'`.

## What tarlatan should change whatever the cause (the issue's asks)

- Report the holder's own exit status or signal, and the first lines of
  its stderr, with `RunHolderDied`, and through `tl check`, so the owner
  can tell a command that killed its group from a runner that failed.
  `tl-test` starts the holder, so it can wait for it.
- Check before `tl check` starts that `node` is a version that can run
  the holder (type stripping: Node 22.6 or later, unflagged from 23.6),
  and refuse with a typed reason naming the version found.
- If hypothesis 1 holds: document that a check command must not signal
  its own process group, and consider running the command in a group of
  its own under the holder (a design change: the holder's group kill on
  `tl-test`'s death then needs the command's group id), which goes to a
  design note first.

## Order

Collect 1 to 5 first; no code until the cause is observed (skill
`root-cause-debugging`). The two reporting changes above do not depend on
the cause and can be drafted as a slice meanwhile.
