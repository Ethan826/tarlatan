// Independent Denials texts for the nine protected names, including the
// original wording pinned before dogfood-43b and ruling 2's wording.

/** The Denials body before dogfood-43b and for launches with tests. */
export const denialsWithTests =
  "Your commands run in a sandbox: you can write only in the working\n" +
  "directory and `$TMPDIR`; the git directories are read-only; there\n" +
  "is no network. Do not create, change or delete any path with a\n" +
  "component named `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`,\n" +
  "`.claude`, `.codex`, `.agents`, `.mcp.json`, `.gitattributes` or\n" +
  "`.gitmodules`, in any letter case, at any depth: tarlatan discards\n" +
  "an attempt that does. Edit with `apply_patch`, search with `rg`,\n" +
  "run the check commands exactly as written and tests only through\n" +
  "`tl-test`. Do not install packages, start services, commit, push\n" +
  "or change git configuration. When a write or command is refused\n" +
  "and its effect is what you need, quote the refusal in your handoff\n" +
  "and stop. A warning that a tool could not write a temporary or\n" +
  "cache file, when the command still ran and printed its result, is\n" +
  "not a denial: note it and continue. Do not delete files: list each\n" +
  "file to delete in your handoff, and the coordinator deletes it."

/** The Denials body without test commands (dogfood-43b ruling 2). */
export const denialsWithoutTests =
  "Your commands run in a sandbox: you can write only in the working\n" +
  "directory and `$TMPDIR`; the git directories are read-only; there\n" +
  "is no network. Do not create, change or delete any path with a\n" +
  "component named `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`,\n" +
  "`.claude`, `.codex`, `.agents`, `.mcp.json`, `.gitattributes` or\n" +
  "`.gitmodules`, in any letter case, at any depth: tarlatan discards\n" +
  "an attempt that does. Edit with `apply_patch`, search with `rg`,\n" +
  "run the check commands exactly as written, and run tests only\n" +
  "through them. Do not install packages, start services, commit,\n" +
  "push or change git configuration. When a write or command is\n" +
  "refused and its effect is what you need, quote the refusal in your\n" +
  "handoff and stop. A warning that a tool could not write a\n" +
  "temporary or cache file, when the command still ran and printed\n" +
  "its result, is not a denial: note it and continue. Do not delete\n" +
  "files: list each file to delete in your handoff, and the\n" +
  "coordinator deletes it."
