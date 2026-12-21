# dogfood-49a: the lint toolchain the effect-v4 v4 bundle was verified on

Owner approval (2026-12-20): move tarlatan to skills v4.0.0, split in
two ("Split: upgrade, then lint"). This slice moves the lint toolchain
to the versions the skills repository verified its v4 lint bundle on;
dogfood-49b then vendors v4.0.0 and adopts its recursion rule.

## The problem, as the code stands (01aecef)

- The effect-v4 lint README at skills v4.0.0
  (`skills/effect-v4/lint/README.md`, "It was checked with") names
  eslint 10.16.0, @eslint/js 10.0.1, typescript-eslint 8.74.0,
  eslint-plugin-functional 10.0.1, TypeScript 6.0.3 and effect 4.2.1,
  and says: "Pin the same versions, or rerun that check after moving
  them." Its check, `checks/effect-v4-lint` in the skills repository,
  refuses any other pin.
- Tarlatan pins eslint 9.39.2, @eslint/js 9.39.2, typescript-eslint
  8.54.0, eslint-plugin-functional 9.0.4 and TypeScript 5.9.3
  (`package.json:25-37`); effect is already 4.2.1.
- `docs/dependency-intake.md:131-132` says "ESLint 10 is out of scope
  until typescript-eslint supports it"; typescript-eslint 8.74.0 does.

The coordinator's scratch run on 01aecef with the five new pins
(2026-12-20): `tsc --noEmit` clean; `bun run limits`, `format:check`
and `docs` pass (typedoc 0.28.20 accepts TypeScript 6.0.x); the lint
fixture tests (`test/lint`) pass. `bun run lint` reports 13 errors,
all in test files:

- `max-nested-callbacks` (limit 3, `eslint.rules.js:140-143`), 11:
  `test/facade/account-read-only.test.ts:90`,
  `test/facade/tl-test-stdout.test.ts:104`,
  `test/features/attribute-sources-info-and-config.test.ts:181`,
  `test/features/periods.test.ts:205`,
  `test/format/codex-review-permissions.test.ts:163`, `:180`, `:190`,
  `:209`, `test/format/next-escapes.test.ts:127`,
  `test/program/test-run-print.test.ts:104`,
  `test/runtime/test-output.test.ts:110`.
- `@typescript-eslint/no-unnecessary-template-expression`, 1:
  `test/program/task-review-head-digest.test.ts:84`.
- `@typescript-eslint/no-unsafe-class-instance-assignment`, 1:
  `test/runtime/sqlite-durability-fixtures.ts:121`.

The full suite was not run on the new pins.

## The task

Move the five pins, make `bun run check`, `bun run docs` and the full
suite pass on them, and record the upgrade in
`docs/dependency-intake.md`. Nothing in `src/` should need to change;
if something does, the handoff says what and why.

## Input domain

- The repository at the session's base, with the new `package.json`,
  `bun.lock` and `node_modules` already in the worktree (ruling 1).
- Lint, type and test failures that the new versions cause. Failures
  that also occur on the base with the old pins are out of scope: name
  them in the handoff and leave them.

## Rulings (settled)

1. (Coordinator; the `tl change` needs the owner's OK.) The editor has no
   network, so it cannot install packages. Before implement, the
   coordinator sets the five pins in `package.json`, runs
   `bun install` to write `bun.lock`, copies the new `node_modules`
   into the worktree, and logs that edit with
   `tl change --by coordinator`. The implementer does not edit
   `package.json` or `bun.lock`.
2. (Coordinator.) Fix each new lint error in the code; never raise a
   limit, turn off a rule, add an override for tests, or add an
   inline directive. For `max-nested-callbacks`, name the innermost
   callback as a `const` at module scope or in the enclosing test's
   setup, as readable-functional-code asks for named lambdas.
3. (Coordinator.) A fix changes only how a test is written, never what
   it asserts. Each changed test keeps its name, its inputs and its
   expectations.
4. (Coordinator.) `docs/dependency-intake.md` gets an "Upgrade review
   (2026-12-20)" under the TypeScript entry and under the lint stack,
   in the shape of the effect 4.2.1 entry's: the versions moved, the
   change in `bun pm ls --all` entries, each new lint finding class and
   how it was fixed, and why (the skills v4 lint bundle's verified
   versions). Replace the sentence "ESLint 10 is out of scope until
   typescript-eslint supports it" with the fact that 8.74.0 supports
   it. Update the pinned versions named in those entries.
5. (Coordinator.) The vendored skills in `.claude/skills/` and their
   manifest stay as they are; dogfood-49b moves them.

## Tests

No new behavior, so no new test. The facts a reviewer checks:

| # | Fact | Counterexample |
|---|---|---|
| 1 | `bun run lint` passes with `eslint.rules.js`, `eslint.limits.*` and every other lint config byte-identical to the base | a limit raised, a rule turned off or overridden for tests |
| 2 | each test changed for lint has the same `it`/`test` names, inputs and expectations as on the base | an assertion dropped, weakened or moved out of a test |
| 3 | the full suite passes on the new pins, with the same test count as the base | a test skipped, deleted or filtered |
| 4 | `tsc --noEmit` and `bun run docs` pass | |

## Rules

- Do not loosen, delete or skip an existing test.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments, no ternaries or ifs that build an Option,
  Result or Effect.
- Do not edit `AGENTS.md`, anything under `.claude/skills/` or
  `tools/prose/`, `package.json`, `bun.lock`, or any lint config
  (`eslint*.js`).

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes;
  where the implementer cannot run the suite, the handoff says so and
  lists the tests it changed.
- The handoff lists every file changed and why, and which lint error
  each test change fixes.
