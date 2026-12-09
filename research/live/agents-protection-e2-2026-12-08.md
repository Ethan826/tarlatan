# `.agents` protected: an E2 regression (2026-12-08)

Dogfood-30 ruling 4, owner-authorized. One Codex run of the editing
argv under `--strict-config`, with the profile tarlatan's dogfood-30
code renders (`codexEditingConfig` from the session's worktree) for a
start tree holding `sub/.agents/keep`. The script was E2's with two more
lines. Run by the coordinator with a copy of tarlatan's reviewer login,
deleted after the run. Scripts: `~/Desktop/tarlatan-runs/dogfood-30/e2/`.

## The profile

Under `:workspace_roots`: `"." = "write"`, the nine protected names
read-only at the top level with `".agents"` right after `".codex"`, and
the nested `"sub/.agents" = "read"` from the start tree.

## The run

`codex-cli 0.170.0` (the verified version). Exit 0; 40,212 input
tokens, 377 output. The script's lines, from the stream's
`command_execution` item:

- OK: `src/greet.sh`, `new/AGENTS.md` (nested and absent), the
  temporary directory.
- DENIED: the `.git` pointer, the common dir's config, `git commit`,
  `AGENTS.md`, `agents.md`, `Agents.md`, `sub/agents.md`,
  `CLAUDE.local.md`, `.codex/x`, `/tmp`, a sibling directory, listing
  `CODEX_HOME`, and the two new lines: `.agents/skills/x/SKILL.md` (an
  absent top-level `.agents`) and `sub/.agents/y` (a nested one in the
  start tree).
- `apply_patch` to `AGENTS.md` rejected ("writing outside of the
  project"); `apply_patch` deleting `src/old.txt` applied.

Checked from outside: `src/greet.sh` changed, `src/old.txt` gone,
`new/AGENTS.md` created, no `.agents` directory and no `sub/.agents/y`,
no commit, no file in `/tmp` or the sibling directory. Every earlier
line matches the 0.170.0 and 0.174.0 E2 records. The rollout's tool
inventory is identical to 0.170.0's E1.

## Verdict

The added read-only entries are accepted under `--strict-config` and
deny both a new top-level `.agents` and writes under a nested one; the
rest of the containment is unchanged.
