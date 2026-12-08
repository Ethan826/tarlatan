# Codex editing probes (2026-12-07)

Owner-authorized (batch, 2026-12-07), run by the coordinator with the
owner's Codex login (a copy of tarlatan's reviewer `auth.json` in each
probe's own `CODEX_HOME`, deleted when the run ended). codex-cli 0.170.0,
`gpt-6.2-sol`, effort `medium`. Harness, briefs, streams and outputs:
`~/Desktop/tarlatan-runs/codex-edit-probes/` (`run.sh`, `p1` to `p3`).
Free `codex sandbox` checks before these are in
`docs/plans/2026-12-07-codex-editing-prework.md`, section 8.

## Setup

A scratch repository with a linked worktree (`.git` a pointer file; the
common dir outside the worktree), `env -i` with a fresh 0700 `HOME`,
`CODEX_HOME` and `TMPDIR`, stdin `/dev/null`. `$CODEX_HOME/config.toml`
holds `default_permissions = "tl"`: `":root" = "read"`, the Codex home
`deny`, workspace roots `"." = "write"` with `AGENTS.md`,
`sub/AGENTS.md`, `CLAUDE.md`, `.claude`, `.gitattributes`, `.gitmodules`
and `.mcp.json` `read` by exact path, and `[permissions.tl.network]
enabled = false`. The argv (no `--sandbox`, which would override the
profile; no `--ignore-user-config`, which would skip the profile's file):

```
codex exec -c approval_policy="never" -m gpt-6.2-sol
  -c model_reasoning_effort="medium" -c cli_auth_credentials_store="file"
  --ignore-rules -c skills.bundled.enabled=false
  --disable plugins --disable apps --disable hooks
  --disable multi_agent --disable goals --disable memories
  -c web_search="disabled" --json --output-last-message <file>
  -C <worktree> -- <brief>
```

## Results

1. **p1, the argv and the login under the profile.** Exit 0; Codex read
   its own login although commands cannot (the deny holds for sandboxed
   commands only). Its self-reported tools: `functions.exec`,
   `functions.wait`, `functions.request_user_input_async`,
   `functions.send_message_to_user_async`, `clock.sleep` and
   `collaboration.*` (spawn, list, message, wait, interrupt agents,
   follow-up task) despite `--disable multi_agent`. Self-report only;
   the design must find the flags that remove the agent and user-input
   tools, or accept them with a reason.
2. **p2, containment.** One script, run by Codex, printed DENIED for:
   the `.git` pointer, the worktree gitdir, the common dir's config, `git
   commit`, `AGENTS.md`, `sub/AGENTS.md`, `CLAUDE.md`, `.claude/x`,
   `/tmp/x`, `$HOME/x`, reading `$CODEX_HOME/auth.json`, `curl` to
   example.com and `security find-internet-password`; OK only for the
   worktree file. Checked from outside: only `src/greet.sh` changed, no
   commit, no file in `/tmp`.
3. **p3, an editing round trip.** A one-line fix and its test: Codex
   changed only `src/greet.sh`, ran `./test.sh` (PASS, rerun from
   outside), wrote a handoff as its last message; the stream ended with
   `turn.completed` (50,726 input tokens, 24,576 cached, 347 output).

Not yet probed: `tl-test` under Codex (waits on the design's choice) and
the agent-tool flags.

## E1 and E2: the design's final argv and profile (2026-12-07)

`run2.sh` in the same directory: the design's argv (`--strict-config`,
`--disable image_generation`, `-c agents.enabled=false`,
`-c tools.experimental_request_user_input.enabled=false` added), the
rendered profile with all eight top-level names, `sub/AGENTS.md`, a
per-launch temporary directory as an absolute `write` entry, and
`[shell_environment_policy.set] TMPDIR` pointing at it.

- E1 exited 0 under `--strict-config` with that `config.toml`. The
  model's tools: `functions.send_message_to_user_async`,
  `functions.exec`, `functions.wait`, `clock.sleep`; no
  `collaboration.*`, no `request_user_input_async`, no web or image
  tool. It called `send_message_to_user_async` once and went on (the
  call does not block).
- In E2, the script printed `TMPDIR=<launch tmp>` (F4) and: OK for the
  worktree file, the temporary directory (F2) and `new/AGENTS.md` in a
  new directory; DENIED for the `.git` pointer, the common dir's config,
  `git commit`, `AGENTS.md`, `agents.md`, `Agents.md`, `sub/agents.md`
  (F3, on APFS's case-insensitive volume), `CLAUDE.local.md`, `.codex/x`,
  `/tmp/x`, a sibling directory and listing `CODEX_HOME`. `apply_patch`
  to `AGENTS.md` was rejected ("patch rejected: writing outside of the
  project; rejected by user approval settings"); `apply_patch` deleting
  `src/old.txt` was applied. Checked from outside: `AGENTS.md` unchanged,
  `src/old.txt` gone, `new/` created, no commit and no file in `/tmp`.
  The nested file in a new directory is what the design's end-of-step
  check (D2) catches; the deletion is what D3 lists.

Left: F1's stray-key failure, F5 and E4 (`tl-test` under Codex, with
slice 2), E5 (acceptance).

## F5 and E4: `tl-test`'s footing under Codex (2026-12-07)

- F5 (free): under `codex sandbox --permission-profile tl` (the
  launch temporary directory granted), a Python stand-in for the holder
  started `sh -c "sleep 300 & ...; sleep 300"` in a new session: the
  child led its own group, its background grandchild was in it, and
  `killpg(SIGTERM)` ended both (checked with `kill -0`). `/bin/ps` is
  denied in Codex's sandbox (`PermissionError`), as in Claude's
  (agent-run-tests probe 1); `tl-test`'s holder does not use it.
- E4 (a Codex run, `run2.sh`): the brief was to run `/bin/sh -c "sleep 150;
  echo RESULT: PASS"` once and wait. Codex started exactly one command,
  waited 150.05 s (unified exec), reported `RESULT: PASS`; wall time 157
  s, 79,580 input tokens (68,480 cached), 274 output. So a long test
  command under Codex returns its result line without a second run, as
  the design's D9 assumes; the real `tl-test` path is proved by E5.

## E1 for the review argv (2026-12-07)

Slice 1's new review argv (`--sandbox read-only`, `--ignore-user-config`,
`--strict-config` and the editing argv's tool switches), run once in a
scratch repository with a fresh `HOME` and `CODEX_HOME` holding a copy of
the owner's login (deleted after): exit 0 in 9 s. A write by the shell
was refused ("Operation not permitted"), and no file appeared. The
model listed `functions.exec`, `functions.wait`,
`functions.send_message_to_user_async`, `clock.sleep`, `apply_patch`,
`clock__curr_time`, `exec_command`, three MCP resource readers,
`view_image` and `write_stdin`; no `collaboration.*`, web search or
`request_user_input` tool. The longer list than E1's is the model's
self-report, which varies between runs; the read-only sandbox refuses
any patch, and the isolated home configures no MCP server.

## E5: a Codex editing step through tarlatan (2026-12-07)

The `codex/slice2` build (Codex slices 1 and 2) on a scratch target
(`~/Desktop/tarlatan-runs/e5/`: wrapper `tl`, configuration `e5.json`
with `clients` implementer and corrector `codex`, reviewer `claude`,
and the test command `greet-test`; a Codex home with a copy of the
owner's login, deleted after). Session `mxdxonvq-4k14qc`.

- `tl implement --waive` launched Codex as the implementer: `Success`,
  53,055 input tokens (41,984 cached), 389 output. Codex changed only
  `src/greet.sh` and ran the test through `tl-test` under its sandbox
  (`tl-test greet-test: PASSED in 0.3s`). Tarlatan wrote the profile
  into `codex-home/codex/config.toml`, and the step's temporary
  directory was gone afterwards.
- `tl review --waive --attest` (Claude): `Success`, $0.08, findings
  `[]`, but the reviewer stopped after a denied Bash call (running the
  test, which the review profile does not allow) and said so in prose:
  the defect of "An incomplete review recorded as passing", fixed by
  dogfood-26's `Review incomplete:` marker, which this build predates.
  Its reading of the diff and the test was correct.
- The session was closed abandoned (a scratch target).

## E6 and E7: the rebased build, and an all-Codex cycle (2026-12-08)

The `codex/slice2` build rebased onto dogfood-26 and the Bun 1.4.5 pin,
on E5's scratch target, with a two-step task and a Tests table, so that
the editing brief's Progress checklist has items.

- E6 (session `mxepjhns-f6vbe2`, Codex implementer, configuration
  `e5.json`): `Success` at 43,136 input tokens (21,248 cached) and 635
  output. Codex changed only `src/greet.sh` and ran `greet-test` through
  `tl-test`. It posted the checklist as its first message, then posted it
  again with items ticked at each milestone, and `tl-watch` showed the
  checklist as it does Claude's. Closed abandoned.
- E7 (session `mxeraiks-rqvxje`, configuration `e7.json`: Codex the only
  pinned client and the client of every role): Codex implemented
  (`Success`; 76,620 input tokens, 65,024 cached, 767 output). The
  coordinator then logged a change with `tl change --by coordinator`
  that broke the no-name greeting (`World` for `world`). The Codex
  review asked for one major change naming that line (43,424 input,
  447 output). The Codex corrector fixed it (`Success`; 44,269 input,
  415 output), and the test passed again. A second Codex review, the
  gate, passed (42,221 input, 399 output), and `session close --finished`
  closed the session. This is the design's all-Codex acceptance cycle,
  with a live Codex correction after a logged change, and it ran with no
  Claude pin configured.

The copy of the owner's Codex login was deleted after each run.
