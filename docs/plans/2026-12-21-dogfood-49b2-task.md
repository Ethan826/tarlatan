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
2. (Coordinator.) ESLint imports the rule from the vendored copy,
   `.claude/skills/effect-v4/lint/recursion.rule.js`, after calling the
   bundle's `verifyBundle` from `bundle.verify.js` on that directory, so
   a changed vendored file fails the lint before the rule loads. The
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
5. (Coordinator.) Port the recursion must-fail cases into
   `lint-fixtures/` under tarlatan's own names, in the existing fixture
   format (`test/lint/fixtures.test.ts`): at least a direct self call, a
   mutual pair, a self tail call, a call through a callback passed to an
   array method, and a recursive `Effect.flatMap` loop; and a clean
   control with the same shapes written as combinators. Each must-fail
   fixture expects `rigor/no-unbounded-recursion` by rule id.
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
   on each checked tree and records the result with `tl ruling add`.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | each ported must-fail fixture produces `rigor/no-unbounded-recursion` and the clean control produces none | a fixture that passes because the rule is not loaded, or a control that fails |
| 2 | `bun run lint` fails when a recursive function is added to a file under `src/` (shown by a fixture or a test that lints a temporary copy) | the rule configured for `lint-fixtures/` only |
| 3 | `bun run recursion` with `TARLATAN_RECURSION_APPROVALS` unset exits nonzero and names the variable; with a valid empty manifest outside the worktree it exits 0 on the tree | a default manifest used when the variable is unset |
| 4 | a vendored bundle file changed by one byte makes `bun run lint` fail before linting (`verifyBundle`), and `test/docs/vendored-skills.test.ts` still pins every vendored file | the rule loaded from an unverified copy |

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
