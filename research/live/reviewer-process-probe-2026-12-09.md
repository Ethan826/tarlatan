# Processes, here-documents and background work under the review profile (2026-12-09)

Owner-authorized (dogfood-33, after Pinnule's third lost Codex gate,
op `mxggrddz-s22ldv`: "zsh:1: operation not permitted: ps", then
"Review incomplete: Process inspection was denied"). One `codex exec`
run (P2's inline profile, Codex 0.170.0, the P2 harness with
`probe4.sh`), then free replays with `codex sandbox -P tlr` and the same
`-c` profile, which matched the exec run line for line. Scripts:
`~/Desktop/tarlatan-runs/reviewer-tmp/` (`run4.sh`, `probe4.sh`,
`probe5.sh`). Each check ran alone, so no exit status is masked.

## Results under the profile (`TMPDIR` writable, `TMPPREFIX` set)

DENIED, whatever the filesystem grants:

- `ps` (`-A`, `-p $$`, `-ax`) and `top`: exit 126, "Operation not
  permitted" on exec;
- `pgrep`, `pkill`: "sysmon request failed with error: sysmond service
  not found", exit 3;
- `sysctl -n kern.ostype`: "Operation not permitted";
- a here-document in `/bin/sh` or `/bin/bash` (bash 3.2.57): "cannot
  create temp file for here document", although `TMPDIR` is writable;
- the network (`curl`, exit 6), as the profile intends.

OK: `kill -0 $$`, a background job with `wait`, `nohup`, `lsof -p $$`,
`timeout 5 sleep 1` and `timeout 1 sleep 5` (exit 124, coreutils from
Homebrew), Perl's `alarm`, a zsh here-document, `mktemp` and
`mktemp -d`, Python's `tempfile.mkstemp`, `node --test` with `mkdtemp`
under `os.tmpdir()`, `bun` with its cache under `XDG_CACHE_HOME`,
`git status` and `xcrun --find git`.

Unsandboxed, every check above passed (baseline).

## What follows

- No profile can give the reviewer a process list; a brief rule must
  keep it from needing one: run checks in the foreground, bounded
  (`timeout`), and read their output, never start a check in the
  background to watch it.
- A here-document in a `sh` or `bash` script still fails; zsh's
  (the reviewer's own commands) works. The brief names the alternative:
  write the input to a file under `$TMPDIR`.
- `codex sandbox` with the same `-c` profile reproduced `codex exec`'s
  results for this profile, a free way to test a profile change
  (pre-work D10 asked for this evidence).
