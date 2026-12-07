// The flags no profile may hold (AGENTS.md: no bypass permission flags for
// either client; every step starts in a fresh context): those that bypass
// permissions, approvals, hook trust or project trust, and those that
// reuse a prior session. `--approve-for-me`, `--dangerously-bypass-hook-
// trust` and `--trust` are Codex 0.170.0's (design 2026-12-07-codex-
// editing-design.md, "The review profile's gaps"; SOURCE
// `utils/cli/src/shared_options.rs:45, 63`, `exec/src/cli.rs:40-43`).

/** Flags that bypass permissions, approvals or trust, or reuse a session. */
export const forbiddenFlags: ReadonlyArray<string> = [
  "--dangerously-skip-permissions",
  "--allow-dangerously-skip-permissions",
  "bypassPermissions",
  "--dangerously-bypass-approvals-and-sandbox",
  "--full-auto",
  "--yolo",
  "danger-full-access",
  "--approve-for-me",
  "--dangerously-bypass-hook-trust",
  "--trust",
  "--resume",
  "--continue",
  "resume",
]
