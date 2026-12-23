# dogfood-49b2: vendor skills v5.0.0 and turn on its recursion gate

Owner approvals (2026-12-21): tarlatan vendors skills v5.0.0 ("When
49b1 closes you should vendor 5"), in three slices ("Three slices"):
this one vendors v5.0.0 and turns on the recursion rule and its audit;
dogfood-49c turns on the identity-value rules and fixes their sites;
dogfood-49d turns on the string-concatenation rule and fixes its
sites. The approvals manifest comes from an environment variable and
fails closed ("Env var, fail closed"). The goal is zero approved
recursions; a component that cannot be rewritten is reported, not
approved.

## The problem, as the code stands (47afc12)

- `.claude/skills/` holds effect-v4, readable-functional-code and
  decision-core-architecture from the skills repository at b2de7fb
  (v3.0.0), pinned by `.claude/skills/VENDORED.json` and
  `test/docs/vendored-skills.test.ts`. Skills v5.0.0 is commit
  b04148ee01b07596017ea7a376387199a8fd93ae (tag `v5.0.0`); its three
  directories hold 35 files, among them the lint bundle
  `skills/effect-v4/lint/` with `bundle.json`, `bundle.verify.js`,
  `recursion.*.js`, `concat.rule.js` and `eslint.rules.js`.
- Tarlatan's ESLint configuration is its own (`eslint.config.js` and the
  `eslint.rules*.js` modules), not the bundle's `buildConfig`, and
  `.claude/skills/**` is ignored by ESLint (`eslint.config.js:6`).
- Dogfood-49b1 (af24d7c) removed every recursive component from `src/`:
  the v4.0.0 recursion rule, run alone over `src/` by the coordinator,
  reports 0 components in 673 files.
- The lint README at v5.0.0 (`skills/effect-v4/lint/README.md`,
  "Copying it into a project" and "Local callable cycles") makes the
  rule severity 2 on every `.ts` file under the source root and the
  audit `recursion.audit.js` mandatory and uncached on every project
  check, with an external approvals manifest outside the project; a
  project with no approvals still passes
  `{"schemaVersion":1,"boundedRecursions":[]}`. It also asks that the
  check suite's must-fail fixtures be ported, so the project's copy is
  seen to fail.
- `.claude` is a protected directory (`src/domain/protected-names.ts`),
  so no editor can write the vendored copies.

## The task

Turn on `rigor/no-unbounded-recursion` in tarlatan's own ESLint
configuration for `src/**/*.ts`, add the audit as a check of its own,
port the recursion must-fail fixtures, and run the audit in CI. The
vendored copies are refreshed before implement (ruling 1).

## Input domain

- The tree at the session's base, with `.claude/skills/` already at
  v5.0.0 (ruling 1).
- Recursion the rule supports (same-module callable cycles) must fail
  lint and the audit; what the README lists as limit sites is outside
  this task.
- An unset, empty, unreadable or malformed `TARLATAN_RECURSION_APPROVALS`
  fails the audit check with a message naming the variable; it never
  falls back to a default manifest.

## Rulings (settled)

1. (Coordinator; owner OK needed for the `tl change`.) Before
   implement, the coordinator replaces the three directories under
   `.claude/skills/` with `git archive` of b04148e, rewrites
   `VENDORED.json` to that commit and its 35 digests, and logs the edit
   with `tl change --by coordinator`. The implementer does not edit
   anything under `.claude/`.
2. (Coordinator, sharpened by task review F3.) The ESLint configuration
   first imports only `bundle.verify.js` from
   `.claude/skills/effect-v4/lint/` and calls its `verifyBundle` on that
   directory; only after it returns does it load `recursion.rule.js`,
   with a dynamic `import()` (top-level `await` in the ESM config). A
   vendored runtime file changed in a way that keeps it valid
   JavaScript, such as an added comment line, then fails the lint with
   `verifyBundle`'s error, before any rule loads. The
   rule's `boundedRecursions` option is the literal empty array in the
   configuration: there are no approvals, and an approval later changes
   the configuration, the owner's manifest and CI together.
3. (Coordinator.) The audit is a new `package.json` script, `recursion`,
   which runs `bun .claude/skills/effect-v4/lint/recursion.audit.js`
   with `--root .`, `--source-root src`, `--approvals` from
   `TARLATAN_RECURSION_APPROVALS`, a `--min-files` floor of 600, and
   `--expect-file` for `src/facade/main.ts` and
   `src/domain/protected-names.ts`. An unset or empty variable stops it
   before the audit runs (for example `${TARLATAN_RECURSION_APPROVALS:?}`
   in the script). `bun run check` does not run it, because editors run
   `bun run check` in a sandbox that may not read a file outside the
   worktree; the owner's checks and CI run it.
4. (Coordinator.) `.github/workflows/check.yml` writes
   `{"schemaVersion":1,"boundedRecursions":[]}` to a file in
   `$RUNNER_TEMP`, then runs `bun run recursion` with
   `TARLATAN_RECURSION_APPROVALS` set to it, after `bun run check`.
5. (Coordinator, from task review F1 and F5.) Write recursion must-fail
   fixtures in `lint-fixtures/` under tarlatan's own names, in the
   existing fixture format (`test/lint/fixtures.test.ts`), from the
   shapes listed here; the upstream fixtures are outside the worktree
   and need not be read. At least a direct self call, a
   mutual pair, a self tail call, a call through a callback passed to an
   array method, and a recursive `Effect.flatMap` loop; and a clean
   control with the same shapes written as combinators. Each must-fail
   fixture expects `rigor/no-unbounded-recursion` by rule id at
   severity 2 (error), stated explicitly, since
   `test/lint/fixture-reports.ts:43-47` accepts a warning when severity
   is left out. The fixtures run through tarlatan's production rule
   setup (the same `recursion.rule.js` options as `eslint.config.js`),
   not a fixture-only copy.
6. (Coordinator.) `docs/dependency-intake.md`'s vendored-skills entry
   records the refresh: the new commit, the files added (the lint
   bundle), why (owner, 2026-12-21), and that tarlatan uses only the
   recursion rule and audit from the bundle until dogfood-49c and 49d.
   `src/` stays as it is apart from what the configuration needs.
7. (Coordinator; owner OK needed at landing.) After landing, the
   coordinator adds a `recursion` command to the `checks` block of
   `~/.config/tarlatan/tarlatan.json`, with argv
   `env TARLATAN_RECURSION_APPROVALS=<owner's manifest> bun run recursion`,
   and creates the owner's manifest at
   `~/.config/tarlatan/recursion-approvals.json` with no approvals.
   During the session, the coordinator runs `bun run recursion` itself
   on each checked tree, once plainly and once under `CI=true` (task
   review F4), and records both results with `tl ruling add`.
8. (Coordinator, from task review F2.) Test fact 4's tamper case is the
   coordinator's: an editor may not change a file under `.claude/`. The
   coordinator adds a comment line to one vendored runtime file in a
   disposable copy of the checked tree, runs `bun run lint` there, and
   records that it fails with `verifyBundle`'s error.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | each recursion must-fail fixture (ruling 5) produces `rigor/no-unbounded-recursion` at severity 2, and the clean control produces none | a fixture that passes because the rule is not loaded, a warning accepted as the report, or a control that fails |
| 2 | the production configuration (`eslint.config.js`) reports a recursive function at severity 2 when one is placed in a file under `src/`: a test lints a temporary copy of a `src/` file with a self call added, through the production configuration | the rule configured for `lint-fixtures/` only |
| 3 | `bun run recursion` exits nonzero with a message naming `TARLATAN_RECURSION_APPROVALS` when it is unset or empty; exits nonzero when it names a missing file, an unreadable file or malformed JSON; and exits 0 with a valid empty manifest outside the worktree, including at a path with a space in it | a default manifest used, or a path with a space split |
| 4 | the audit rejects recursion: run on a small temporary project (its own `--root`, `--min-files 1`) with one recursive source file, it exits 1 with an `unapproved-scc` finding; with a `--min-files` above the file count, or an `--expect-file` that does not exist, it exits nonzero | an audit that only checks the variable, or ignores the floor and named files |
| 5 | `test/docs/check-workflow.test.ts` asserts that `check.yml` writes the empty manifest under `$RUNNER_TEMP`, runs `bun run recursion` with `TARLATAN_RECURSION_APPROVALS` set to it, after `bun run check`, and with no `if`, `continue-on-error` or `|| true` | a step that can be skipped or allowed to fail |
| 6 | `test/docs/vendored-skills.test.ts` pins every vendored file at b04148e (the coordinator's tamper run, ruling 8, shows `verifyBundle` failing the lint) | the rule loaded from an unverified copy |

## Rules

- Do not loosen, delete or skip an existing test.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments.
- Do not edit `AGENTS.md`, anything under `.claude/` or `tools/prose/`,
  or `bun.lock`. `package.json` changes only by the `recursion` script.
- Do not turn on the identity-value rules or
  `rigor/no-string-concatenation`; they belong to dogfood-49c and 49d.

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes.
  Where the implementer cannot run the suite or the audit, the handoff
  says so.
- The handoff lists every file changed and why, maps each test fact to
  its test, and gives the exact `bun run recursion` command line for the
  coordinator.
- Before the session closes, the coordinator's `bun run recursion` on
  the final checked tree exits 0 with zero approved components, both
  plainly and under `CI=true`, and the tamper run of ruling 8 fails as
  it should (task review F9).

## Task review

Codex task review `mxy0iig6-cky5ac` (2026-12-21), nine findings, each
checked against the tree and answered here:

- F1 (major): upstream fixtures and the v5 bundle. Ruling 1 supplies the
  bundle; ruling 5 now names the shapes to write instead of porting.
- F2 (major): the tamper test needs a protected path. Ruling 8 makes it
  the coordinator's.
- F3 (major): verification before the rule loads. Ruling 2 now orders
  the static verify and a dynamic import, and names the mutation.
- F4 (minor): `CI=true`. Ruling 7 runs the audit both ways.
- F5 (major): severity and the production configuration. Ruling 5 and
  test facts 1 and 2.
- F6 (major): bad manifests. Test fact 3.
- F7 (major): the audit must reject recursion. Test fact 4.
- F8 (major): the workflow gate. Test fact 5.
- F9 (major): the audit as a completion condition. "Done when".

### Session record (mxy0o7s3-i2in63, 2026-12-21 to 2026-12-22)

Enrolled in wave w2. Implementer draw f0276fb8 (p 1/2): Claude (Opus
5.5) implemented and Codex (`gpt-6.2-sol`) ran every review. Corrector
draw 1258a5df: Codex. Opened on `192a144` with task ruling T1 (settling
the task review's F1 to F9). The coordinator vendored v5.0.0 as change
`mxy0olh8-oh39s` (ruling 1). Claude cost $10.66 (the two implement
attempts, $5.79 and $4.88); Codex used its plan.

- Implement 1 (Claude) ended `Unclassified`. Claude Code had created an
  empty `.claude/.cc-writes/` directory in the shell's working
  directory, inside the vendored lint bundle, and `verifyBundle` refused
  the extra entry. Backed up to the open tree, with a ruling to run
  shell commands from the worktree root only. The implementer outcome is
  recorded literally as a failure; the owner had the cause logged as the
  study's deviation 7.
- Implement 2 (Claude): the whole task. `tl check` `mxy1wkqx-gop42z`
  failed one test, the full audit run from
  `test/lint/recursion-script.test.ts`.
- Review 1 (Codex, whole): 1 major, 1 minor. The major was that failing
  test: the audit prints 3,779,688 bytes and `spawnSync` keeps 1 MiB, so
  it killed the audit with `ENOBUFS`. The coordinator had first put the
  failure down to machine load (R4), and R5 corrects that. The minor:
  the `while` and `do...while` lint messages recommended recursion.
  Correction 1 (Codex) answered both, and its three witnesses passed.
  `tl check` `mxzjilye-xf0rnq` failed one new test of its own, so the
  corrector outcome is recorded literally as a failure, with a note.
- Review 2 (Codex, whole): 1 major, that new test: `stderr` is undefined
  when a child never starts, though the types said it was a string.
  Correction 2 (Codex) fixed the types and the diagnosis. `tl check`
  `mxzk21yo-p8lp41` passed (898 files, 7358 passed, 1 skipped).
- Review 3 (Codex, whole), the gate: no findings. Closed finished with
  the owner's OK: 2 built-in rounds, no grants.

On the final tree `d8b4d5c5`, the coordinator's `bun run recursion`
passed plainly and under `CI=true` with zero findings and zero
approvals (ruling 7), and a comment line added to
`recursion.walk.js` in a disposable copy failed `bun run lint` with
`bundle-digest-mismatch` (ruling 8).

The final check on `assisted` passed: `bun run check`, `bun run docs`,
`bun run recursion` and the suite (898 files, 7358 passed, 1 skipped).
The slice commit's tree is the reviewed tree.

Carried from dogfood-49b2 (coordinator, outside the slice): the first
`spawnSync` overload in `test/lint/child-process.d.ts` and the one in
`test/program/raw-spawn-sync.d.ts` declare stdout and stderr always
present, but both are undefined when the child never starts.
