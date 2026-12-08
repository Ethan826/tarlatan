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
- the denials Codex's implement and correct briefs print
  (`codexDenialsRule`, `src/format/denials.ts:76`) name it in the list's
  order.

Two consumers do not follow the list today, and this slice makes them
(task review F2, verified by the coordinator): Claude's rule builder
treats only `.claude` and `.codex` as directories
(`isProtectedDirectory`, `src/format/claude-settings-rules.ts:59`), so a
new directory name would get a file-shaped `Edit` rule without `/**` and
leave its contents writable; and `codexDenialsRule` spells the names out
by hand although its TSDoc says they are `protectedNames`'.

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
   from the list; no file retypes it. Which protected names are
   directories is defined once in Domain beside the list (`.claude`,
   `.codex`, `.agents`), and Claude's rule builder reads it, so a
   directory name gets `Edit(/<worktree>/**/<name>/**)`.
   `codexDenialsRule`'s name list is built from `protectedNames` in its
   order (Format renders it; the sentence's other words and its wrapping
   at 72 columns are unchanged apart from the list).
2. **Whole components, any case.** As every protected name (dogfood-11
   owner ruling R1): `x/.agents/y` and `.AGENTS` are protected;
   `.agentsx`, `x.agents` and `agents` are not.
3. **The link.** A worktree whose `.agents` is a link the attempt left
   unchanged passes, as an unchanged `.claude` does. An attempt that
   replaces or retargets the link ends `ProtectedPathChanged`.
4. **A live E2 regression (owner-authorized, 2026-12-08).** The
   rendered Codex profile gains one read-only entry. The coordinator runs
   one short Codex run (the verified 0.170.0 binary, its version
   recorded) of the editing argv and the profile tarlatan renders for a
   start tree holding `sub/.agents/` (so the nested entry is in the
   profile), under `--strict-config`, with E2's script plus two lines
   that try `.agents/skills/x/SKILL.md` and `sub/.agents/y`. Expected:
   Codex starts and exits 0, both new writes are DENIED (checked from
   outside as well as in the script's output), and every earlier E2
   line matches the 0.170.0 and 0.174.0 records. The run's rollout tool
   inventory is compared with E1's (a filesystem entry should not change
   it). This is an E2 regression for a profile change, not a pin
   acceptance; E1's other checks are not rerun. Recorded in
   `research/live/`.
5. **Who runs what** (as dogfood-29 ruling 8). The implementer writes
   every test and runs only `bun run docs`, `bun run check` (whose own
   git calls, `git ls-files` among them, are allowed) and `rg`. The
   coordinator provides, and checks before dispatch, `node_modules`, Bun
   1.4.5 and `python3` on `PATH`, readable git metadata, and writable
   `src/`, `test/`, `docs/`, `README.md`, `CHANGELOG.md` and `site/`
   (TypeDoc replaces `site/api`). The coordinator runs the full suite,
   the base run, the mutation runs and ruling 4's live run, and the
   humanizer on any README prose before the first review. Base: the commit
   that lands dogfood-29 (a458655). The new test files run at the base
   with the existing goldens left as they are there, so an expected
   golden failure cannot mask a new assertion; each new-behavior case
   fails on its assertion, and the near misses and the unchanged link
   pass. A new Domain symbol (the directory set) gets the least stub at
   the base, as in dogfood-29 ruling 9.
6. **Existing tests.** New cases go in new files. Surgical updates that
   only add `.agents` where a test spells out the list or a rendering of
   it are allowed, each listed in the handoff with the line it changed:
   `test/program/production-profile-fixtures.ts` (`:20` and `:80`);
   `test/format/codex-editing-config.test.ts` (`:64`, and the empty-tree
   count at `:99`, nine `read` entries with `:root` becoming ten, with
   its test title); the Claude editing settings golden; the Claude review
   settings golden (`test/format/claude-review-settings.test.ts:60`,
   which reuses the editing sandbox); the Claude check and test-command
   goldens (`test/format/claude-settings-checks.test.ts:56`,
   `test/format/claude-test-settings-fixtures.ts:128`); the v0.2.1
   launch golden (`test/program/v021-launch-goldens.ts:139`); and the
   denials golden (`test/format/codex-brief-texts.test.ts:27`).
7. **What each layer protects** (design, "Protected names at any
   depth" and D2), stated in the docs: Claude's sandbox denies writes to
   each name at the top level and its `Edit` rules deny it at any depth
   (a directory's contents included); Codex's profile marks the
   top-level names read-only and lists exact entries for protected names
   found in the start tree; a nested protected path created during the
   step is caught by the end-of-step check, which turns a usable editing
   verdict into `ProtectedPathChanged` when the end snapshot was kept
   and the comparison read.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Matching: `isProtectedName` (bare names) holds for `.agents`, `.AGENTS` and `.Agents`, not for `.agentsx`, `x.agents`, `agents`, `.agent` or any string with a `/`; `hasProtectedComponent` (paths) holds for `.agents/skills/x/SKILL.md`, `sub/.agents/y` and `Sub/.Agents/y`, not for `x/.agentsx/y`. The list holds `.agents` spelled exactly so, right after `.codex`, and the directory set holds it. | A prefix match; a case-sensitive match; the top level only; the name added in another case or position. |
| Claude settings: the sandbox denies `<worktree>/.agents`, and the `Edit` rules hold `Edit(/<worktree>/**/.agents/**)`, each asserted on its own and in the list's order. | `.agents` added to one consumer only; a file-shaped rule without `/**`. |
| Codex profile: with `.agents` absent from the start tree, `".agents" = "read"` under `:workspace_roots`, right after `".codex"`; with a start tree holding `Sub/.Agents` the nested entry is listed and a near miss `sub/.agentsx` is not. | The top-level entry only; nested names matched with case. |
| End-of-step check, for a Claude and a Codex editor and for implement and correct: adding `.agents/skills/x/SKILL.md`, changing a file under `.agents`, deleting `.agents` (each changed leaf named), retargeting tarlatan's `.agents/skills` link between two destinations with identical contents, replacing that link with a file, and replacing a top-level `.agents` link each end `ProtectedPathChanged`; leaving the link as it was ends as it would without it. | A check that follows links to their content; an unchanged link refused; one editor or role only. |
| Ignored entries: the real listing finds an ignored untracked `Sub/.Agents/x` and not an ignored `x/.agentsx/y`; an editing attempt that changes an ignored file under `.agents` ends `ProtectedPathChanged`. | Pathspecs from a separate list; an unfiltered listing. |
| Brief denials: Codex's implement and correct briefs name `.agents` in the list's order; with the list changed in a test (a name added), the rendered sentence changes with it. | A hand-written list in the brief. |
| *Guard:* every existing protected-name test keeps its assertions, with only ruling 6's updates; checked by the coordinator by diff and the full suite. | A regression in the other names. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js`,
   `eslint.rules.vocabularies.js`, `.claude/` or `.agents/`.
2. Read `src/domain/protected-names.ts` and every consumer named in Task,
   with their tests.
3. Test-first (rulings 5, 6). Run `bun run docs` and `bun run check`.
4. Documentation: wherever the protected names are listed or counted
   (`src/domain/README.md`, `src/format/README.md` and its count,
   `docs/how-it-works.md`, the Codex-only guide if it lists them), ruling
   7's statement of what each layer protects, and the CHANGELOG under
   "Unreleased" (a containment fix, crediting #4). The coordinator
   updates the Codex editing design's list and count (a plan document).
5. The coordinator, after implement: the full suite, the base run, the
   mutation runs (the name removed from the list; the name added with
   different case or in another position; `.agents` left out of the
   directory set; `codexDenialsRule` back to a hand-written list; each
   other consumer reading a copy of the old list), and the live run of
   ruling 4.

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

### Task review (2026-12-08)

Run `task-review.mxfafge2-5qsk5i` (`2026-12-08-dogfood-30-task-review.md`)
asked for changes, none needing the owner. The coordinator answered: F1
(ruling 5), F2 (Task and ruling 1, both verified in the source), F3
(ruling 7, step 4), F4 (ruling 4), F5 and F6 (the tests table), F7
(rulings 6 and 9).
