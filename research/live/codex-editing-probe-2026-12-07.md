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

    codex exec -c approval_policy="never" -m gpt-6.2-sol
      -c model_reasoning_effort="medium" -c cli_auth_credentials_store="file"
      --ignore-rules -c skills.bundled.enabled=false
      --disable plugins --disable apps --disable hooks
      --disable multi_agent --disable goals --disable memories
      -c web_search="disabled" --json --output-last-message <file>
      -C <worktree> -- <brief>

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
