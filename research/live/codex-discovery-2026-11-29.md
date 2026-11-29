# What Codex 0.170.0 loads when tarlatan launches the reviewer (2026-11-29)

Source: Codex's own answer to the owner's question, verified by it
against the 0.170.0 binary in a scratch repository with an unreachable
model endpoint (no live model call), citing the tagged source
(`codex-rs/ext/skills/src/host_roots.rs`, `config/src/loader/mod.rs`,
`exec/src/lib.rs`, `exec/src/exec_events.rs`, `cli/src/main.rs`). The
coordinator checked the owner's machine against it. Not yet rerun by
tarlatan itself.

## What it loads

tarlatan launches `codex exec --sandbox read-only -c
approval_policy="never" --json --output-last-message <file> <brief>`
(`src/domain/profiles.ts:77`). The sandbox and the approval policy govern
tool execution only. Codex still reads:

- `$CODEX_HOME/config.toml` (default `~/.codex/config.toml`): the model,
  the reasoning effort, MCP servers and `developer_instructions`.
  Project-local TOML is gated by trust.
- `$CODEX_HOME/AGENTS.override.md` or `AGENTS.md`, then one instruction
  file per directory from the repository root down to the working
  directory.
- Skills from `$HOME/.agents/skills`, `$CODEX_HOME/skills`, the
  repository's `.agents/skills` (from the working directory up to the
  root) and `.codex/skills`, and skills an administrator, the binary or
  a plugin supplies. The repository's `.claude/skills` is not read. A catalog of names, descriptions and
  paths goes into every turn; a skill's body when it is invoked.
- `--json` has no manifest of instructions or skills. The rollout
  under `$CODEX_HOME/sessions/`, found by `thread.started.thread_id`,
  holds the assembled instructions, the skill catalog and any injected
  skill body (unless `--ephemeral`).

On the owner's machine (2026-11-29): `~/.codex/config.toml` sets
`model = "gpt-6.2-sol"` and `model_reasoning_effort = "medium"` and
configures the MCP servers `node_repl` and `computer-use`;
`~/.agents/skills` holds the owner's 37 user skills; `~/.codex` has no
`AGENTS.md`. Every tarlatan review so far ran with that model, effort,
skill catalog and those MCP servers available, none of it recorded by
tarlatan.

## Isolation, per Codex

A fresh `HOME` and a fresh `CODEX_HOME` together, with
`--ignore-user-config --ignore-rules -c 'skills.bundled.enabled=false'
--disable plugins --disable apps --disable hooks`, isolate ordinary user
discovery; `--ignore-user-config` alone still loads the global
`AGENTS.md` and both user skill locations, and `CODEX_HOME` alone leaves
`$HOME/.agents/skills`. `-c 'mcp_servers={}'` does not clear inherited
servers. Host-managed instructions still arrived with empty homes, so a
strict guarantee needs a controlled environment. Authentication must be
supplied to the fresh home (the owner's subscription login lives in
`~/.codex/auth.json`). `codex debug prompt-input` previews the initial
prompt with the same homes and overrides.

## Consequences for tarlatan

- The reviewer's model and effort are the owner's user defaults.
  Tarlatan pins the Codex version only.
- The reviewer's environment differs from the implementer's by design
  (Claude runs with `--setting-sources project,local
  --strict-mcp-config`, owner ruling L03); the reviewer's runs with
  user configuration and MCP servers that act outside its sandbox.
- The skills vendored in `.claude/skills/` reach Claude but not Codex,
  which reads `.agents/skills`.
- A review's instructions and skills can be audited only from the
  rollout, which tarlatan does not record.
