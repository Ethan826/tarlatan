# Dogfood-16: forward-port v0.2.3's fix to `main`

## Task

v0.2.3 (dogfood-15, commit d856ad7 on `release/0.2`, tag `v0.2.3`)
removed every output limit that ends in a signal: no `execFile` in
`src/`, git, `ps` and the version reads started with `spawn` and both
pipes read to their end, and a stricter process gate. Read
[its task](2026-12-01-dogfood-15-task.md) and
[its review](2026-12-01-dogfood-15-task-review.md): their owner rulings
1 to 4 apply here unchanged. `main` does not have the fix yet, and a
plain cherry-pick conflicts in five files, because `main` has three more
process modules (dogfood-10 and 11): `src/runtime/test-group.ts`,
`test-holder.ts` and `remove-tree.ts`, and a generalized
`client-version.ts` (`readVersionWith`, a program rather than only a
client).

The change as released is
[`2026-12-01-dogfood-16-d856ad7.patch`](2026-12-01-dogfood-16-d856ad7.patch)
beside this file (`git show d856ad7`): it holds every new file whole and
a diff of every changed one. Everything you need is inside this
worktree; do not read outside it. Port the change onto this worktree
(`main`) by editing; you may not run git to apply it.

After this task `main` holds the same behaviour and gate as v0.2.3,
with the gate's rules holding for every process module on `main`.

### Owner rulings for this task (do not reopen)

1. **Same rules as v0.2.3.** Dogfood-15's rulings 1 to 4 hold. The
   forbidden forms are exactly those of d856ad7's
   `test/runtime/process-gate-calls.ts`. Keep `main`'s `entryMembers`
   table in `process-gate-scan.ts` (v0.2.3 has `isEntry`); `main`'s
   scanner and scan minimums already list all seven process modules, so
   the only scan-minimum change is git, processes and the version read
   flipping from one `execFile` and no `spawn` to none and one.
2. **`main`'s other process modules** (review answer 1). `test-group.ts`,
   `test-holder.ts` and `remove-tree.ts` already pass every new rule;
   leave them unchanged, `remove-tree.ts` included (reusing
   `child-output.ts` there would change its failures and bounds, review
   I2).
3. **`client-version.ts`** (review I4): `readVersionWithin(maxBytes)(ctx)`
   is the reader; `readVersionWith = readVersionWithin(maxVersionBytes)`;
   `readClientVersionWith = readVersionWith`; `readClientVersionWithin =
   readVersionWithin` (so d856ad7's `output-bound.test.ts` ports as it
   is); the failure's argv stays `[program, "--version"]`. A Node version
   read past the bound reaches the launch as `NodeUnusable`, unchanged.
4. **Declarations.** `src/runtime/node-child-process.d.ts` on `main`
   keeps dogfood-10 and 11's `spawn` overloads, loses `execFile` and
   `ExecFileError`, and makes `detached` optional on the piped
   `ChildProcess` overload only; the holder and group overloads keep
   theirs. Merge the `TextDecoder` doc comment.
5. **The explicit environment, by any key spelling** (review I1). The
   remove-tree rule (`passesNonEmptyEnvironment`, `process-gate-scan.ts`)
   reads option names as `propertyNames` does (an identifier or a string
   literal), with a must-fail case for `"env": parent` in
   `remove-tree.ts`.
6. **Tests.** Every test d856ad7 added comes over, adapted only where
   `main`'s interfaces differ; `spawn-gate.test.ts`'s per-module lists
   cover all seven process modules (review I3). The existing tests
   d856ad7 changed are changed the same way, and these `main`-only cases
   are rewritten with `spawn(python, args, { cwd, env, stdio })` keeping
   each expected finding (review B1): `git-process-gate.test.ts:148-160`
   (the remove-tree must-fail and pass cases, and the version module's
   pass case). List each in the handoff. The CHANGELOG already carries
   the 0.2.2 and 0.2.3 entries (the coordinator added them); do not edit
   it. `package.json` stays at 0.2.1 on `main` until v0.3.0's release.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Every test d856ad7 added passes on `main`, adapted only where interfaces differ. | A test dropped or loosened in the port. |
| The gate fails each forbidden form from ruling 1 in any module, and passes all seven process modules on `main` as ported. | A gate that skips `test-group.ts`, `test-holder.ts` or `remove-tree.ts`. |
| `node --version` through `client-version.ts` still works for dogfood-11's launch, and a version read past its bound fails typed without signalling. | — |
| `tl-test`, the launch and the removal behave as before (their existing tests pass unchanged). | — |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the patch, dogfood-15's task and review, and on this worktree
   `src/runtime/git.ts`, `processes.ts`, `client-version.ts`,
   `test-group.ts`, `test-holder.ts`, `remove-tree.ts`,
   `node-child-process.d.ts`, `test/runtime/git-process-gate.test.ts`,
   `process-gate-scan.ts`, and their tests.
3. Port, test-first where the port adds behaviour. `bun run docs` and
   `bun run check`.
4. Documentation: the Runtime README, merged with `main`'s text.

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list each existing test you changed and why.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit; no `git` other than `git status` and `git diff` outside
  a test's own repository. Do not start `claude` or `codex`; never signal
  a process your test did not start.

### Done when

`bun run docs` and `bun run check` pass, the owner's `bun run test`
passes, and every fact above has a test. The handoff lists every file
changed, each change to `main`'s other process modules, each existing
test changed and why, and anything you were unsure about.
