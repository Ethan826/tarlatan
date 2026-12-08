# Dogfood-30: `.agents` is a protected name

## Task

Codex loads a repository's skills from `.agents/skills` (Codex editing
design, "Provenance": "Codex loads `AGENTS.md` files and the target's
`.agents/skills`"). The names no editing agent may write
(`protectedNames`, `src/domain/protected-names.ts:16`) hold `.claude`
and `.codex` but not `.agents`, so in v0.3.0 an editing agent can write a
skill that the next Codex agent loads. That is the hole the design's D2
exists to close. The owner's work machine reported it (GitHub #4,
2026-12-08), and the coordinator confirmed it in the source. The owner
folded the fix into v0.3.1 (2026-12-08). This slice starts from the
commit that lands dogfood-29.

After this task, `.agents` is a protected name everywhere the list
reaches, at any depth and ignoring letter case:

- Claude's editing settings deny writes to it
  (`src/format/claude-settings.ts:199`, `:232`);
- Codex's named profile marks it read-only under `:workspace_roots`
  (`src/format/codex-editing-config.ts:137`);
- the end-of-step check (`src/features/protected-paths.ts`) ends an
  editing attempt that changed a path with an `.agents` component
  `ProtectedPathChanged`, as for every other name;
- the ignored-entries read (`src/runtime/ignored-entries.ts:44`) lists
  ignored untracked files under it;
- the denials a brief prints (`src/format/denials.ts:74`) name it in the
  list's order.

`codexUserForbidden` (`src/domain/codex-home.ts:158`), which already
forbids `.agents` in the reviewer's Codex home, is a different list and
does not change.

Prior art: none beyond the design. The change adds one name to a list the
design already defines.

### Input domain

Paths `.agents`, `.agents/skills/x/SKILL.md`, `sub/.agents/y`,
`.AGENTS/z` and `.Agents` (case-insensitive volume), and the near misses
`.agentsx`, `x.agents`, `agents` and `.agent`. A worktree with `.agents`
absent, a directory, or a link (tarlatan's own `.agents/skills` is a link
to `../.claude/skills`); an attempt that leaves it unchanged, adds a
file, changes a file, deletes it, or replaces the link. An ignored
untracked file under `.agents`. Both editors (Claude, Codex).

Out of scope (do not build): an owner route for installing a reviewed
skill under `.agents` (#4's second half; it overlaps #6, a review after a
logged owner change, and is backlog); any other name; `codexUserForbidden`;
the Codex model (#1) or managed approval policy (#2).

### Rulings for this task (do not reopen)

1. **The name (owner).** `.agents` joins `protectedNames`, after
   `.codex` (the two Codex directories together). Every consumer takes it
   from the list; no file retypes it.
2. **Whole components, any case.** As every protected name (dogfood-11
   owner ruling R1): `x/.agents/y` and `.AGENTS` are protected;
   `.agentsx`, `x.agents` and `agents` are not.
3. **The link.** A worktree whose `.agents` is a link the attempt left
   unchanged passes, as an unchanged `.claude` does. An attempt that
   replaces or retargets the link ends `ProtectedPathChanged`.
4. **A profile change needs a live run (owner, 2026-12-08:
   E1 and E2 accept a profile).** The rendered Codex profile gains one
   read-only entry. The coordinator, with the owner's authorization,
   runs one short Codex run of the editing argv and rendered profile
   under `--strict-config` with an E2-style script that also tries
   `.agents/skills/x/SKILL.md` and `sub/.agents/y`. Expected: Codex
   starts, both writes are DENIED, and every earlier E2 line is as
   before. The run is recorded in `research/live/`.
5. **Who runs what** (as dogfood-29 ruling 8). The implementer writes
   every test and runs only `bun run docs`, `bun run check` and `rg`. The
   coordinator provides `node_modules`, Bun 1.4.5 and writable `src/`,
   `test/`, `docs/`, `README.md`, `CHANGELOG.md` and `site/`, and runs
   the full suite, the base run and the mutation runs. Base: the commit
   that lands dogfood-29. The new tests need no new symbol, so they run
   at the base unchanged and each new-behavior case fails there on its
   assertion.
6. **Existing tests.** New cases go in new files. Surgical updates that
   only add `.agents` where a test spells out the whole list are allowed
   (for example `test/program/production-profile-fixtures.ts:20`,
   `test/format/codex-editing-config.test.ts:64`, and the Claude
   settings and denial goldens). Each is listed in the handoff with the
   line it added.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| `isProtectedName` and `hasProtectedComponent` hold for `.agents`, `.AGENTS`, `.Agents`, `.agents/skills/x/SKILL.md` and `sub/.agents/y`, and not for `.agentsx`, `x.agents`, `agents` or `.agent`. | A prefix match; a case-sensitive match; the top level only. |
| Claude's rendered settings deny writes to `<worktree>/.agents` and to `.agents` at any depth, in the list's order. | `.agents` added to one consumer only. |
| Codex's rendered profile has `".agents" = "read"` under `:workspace_roots`, after `".codex"`, and a nested `.agents` found in the worktree is listed as the other nested names are. | The entry missing from the profile while the check catches it. |
| The end-of-step check: a Claude and a Codex attempt that add `.agents/skills/x/SKILL.md`, change a file under `.agents`, delete `.agents`, or replace tarlatan's `.agents/skills` link each end `ProtectedPathChanged` naming the path; an attempt that leaves the link as it was ends as it would without it. | A link judged by its target's content only; an unchanged link refused. |
| The ignored-entries read lists an ignored untracked file under `.agents`. | Pathspecs built from a separate list. |
| A brief's denials name `.agents` in the list's order. | A hand-written list in the brief. |
| *Guard:* every existing protected-name test keeps its assertions; only ruling 6's additions. | A regression in the other names. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js`,
   `eslint.rules.vocabularies.js`, `.claude/` or `.agents/`.
2. Read `src/domain/protected-names.ts` and every consumer named in Task,
   with their tests.
3. Test-first (rulings 5, 6). Run `bun run docs` and `bun run check`.
4. Documentation: wherever the protected names are listed
   (`src/domain/README.md`, `docs/how-it-works.md`, the Codex-only
   guide if it lists them), and the CHANGELOG under "Unreleased" (a
   containment fix, crediting #4).
5. The coordinator, after implement: the full suite, the base run, the
   mutation runs (the name removed from the list; the name added with
   different case; each consumer reading a copy of the old list), and the
   live run of ruling 4.

### Rules

- Do not delete, skip or loosen any existing test or assertion, and do
  not rewrite an existing test file: add new files, except ruling 6's
  updates.
- TSDoc on every export; no casts, lint-disable comments or non-null
  assertions; no changes to lint configuration, check scripts,
  `package.json`, `bun.lock` or CI.
- Do not commit. Run no `git` other than `git status` and `git diff`,
  except inside a test's temporary repository. Do not start `claude`,
  `codex` or `tl`; do not touch `~/.config/tarlatan/`.
- Bash runs only `bun run docs`, `bun run check` and `rg`.

### Done when

- Every fact has its test, written before its code, marked new behavior
  or regression guard in the handoff.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.
