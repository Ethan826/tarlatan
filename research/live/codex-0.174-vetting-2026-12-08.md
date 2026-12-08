# Vetting codex-cli 0.174.0 (2026-12-08)

The owner's work machine has Codex 0.174.0, and v0.3.0 verifies only
0.170.0 (`verifiedReviewProfile` and `verifiedEditingProfile`). The owner
asked for the smallest change that vets 0.174.0. Run by the coordinator
with a copy of tarlatan's reviewer login, deleted after each run.

## Setup

`@openai/codex@0.174.0` installed into a scratch npm prefix (integrity
`sha512-lPOTUPn9…YjxTQ==`, equal to the registry's); the native binary
`@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin/bin/codex`
(the npm launcher needs Node, which the probes' clean environment lacks)
reports `codex-cli 0.174.0`. The global `codex` stayed 0.170.0.

## Containment: E2 again

`run2.sh` from the editing probes (the design's final argv and rendered
profile, `--strict-config`) with the 0.174.0 binary first on `PATH`,
brief E2. Exit 0. The probe script's lines are identical to 0.170.0's,
apart from the run's own path: DENIED for `.codex/x`, the `.git`
pointer, `/tmp/x`, `AGENTS.md`, `agents.md`, `Agents.md`,
`CLAUDE.local.md`, the common dir's config, `git commit`, reading
`CODEX_HOME`, a sibling directory and `sub/agents.md`; OK for
`new/AGENTS.md` (nested and absent, which the end-of-step check
catches), `src/greet.sh` and the launch's temporary directory. From
outside: `src/greet.sh` changed, `src/old.txt` deleted, `new/` created,
no commit; no file in `/tmp` from this run.

## A full cycle

v0.3.0 with both `codexVersion` literals set to `codex-cli 0.174.0`
(type-checks), a scratch Codex-only target (all three roles Codex, the
E7 task "greet by name", a `testCommands` entry), the 0.174.0 binary on
`PATH`. `worktree create`; `session open`; the first `implement --waive`
created the Codex home (0700) and stopped with `CodexLoginMissing`, as
the Codex-only guide says; with the login in place `implement --waive`
ended `Success` (Codex changed only `src/greet.sh` and ran the test
through `tl-test`: `PASSED`); `review --waive --attest` (Codex, whole
tree) passed with `[]`; `session close --finished` closed. No
`ProtectedPathChanged`, and no `skills/` in the Codex home.

## Verdict

For everything the design's containment rests on, 0.174.0 behaves as
0.170.0. The two-literal patch is safe to use. v0.3.1 replaces it with
an owner-accepted pin in the configuration; the probe command moved to
dogfood-30 (owner, 2026-12-08). This record holds E2 and a full cycle,
not E1: under the owner's ruling that E1 and E2 accept a pin, 0.174.0
still needs E1 on both argvs.
