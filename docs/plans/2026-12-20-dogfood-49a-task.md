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

The full suite was not run on the new pins. Under `CI=true` the same
13 lint errors appear, and no others.

Base evidence on the old pins, for comparison (task ruling 6):

- Full suite, macOS, on cea5c25 (dogfood-47's final check; 0de9515
  adds only documentation): 884 test files passed; 7307 tests passed,
  1 skipped (`test/facade/tl-test-refusals.test.ts:37`, which runs only
  on Linux), 7308 in all.
- `bun pm ls --all`: 195 entries on the old pins, 192 on the new.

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

1. (Coordinator; owner OK for the `tl change`, 2026-12-21.) The editor has no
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
   it. Update the pinned versions named in those entries, the claim
   at lines 127-128 that eslint and @eslint/js share one version (10.16.0
   and 10.0.1 do not), and the other places that name TypeScript 5.9.3
   as installed (lines 263 and 414-416).
5. (Coordinator.) The vendored skills in `.claude/skills/` and their
   manifest stay as they are; dogfood-49b moves them.
6. (Coordinator, from task review F1 and F5.) The base evidence above
   is what the handoff compares against; the implementer need not
   reinstall the old pins. Before implement, the coordinator also
   confirms the installed versions equal the five pins and that
   `bun install --frozen-lockfile` passes on the new lockfile, and
   records both with `tl ruling add`. Test counts are compared on
   macOS, where the Linux-only test is skipped.
7. (Coordinator, from task review F2.) The coordinator runs the lint
   once under `CI=true` on the final tree, as GitHub CI does, and
   records the result with `tl ruling add`. The configured checks are
   not changed.

## Tests

No new behavior, so no new test. The facts a reviewer checks:

| # | Fact | Counterexample |
|---|---|---|
| 1 | `bun run lint` passes with `eslint.rules.js`, `eslint.limits.*` and every other lint config byte-identical to the base | a limit raised, a rule turned off or overridden for tests |
| 2 | each test changed for lint has the same `it`/`test` names, inputs and expectations as on the base; a shared fixture changed for lint (such as `traced` in `test/runtime/sqlite-durability-fixtures.ts:112-163`) keeps the same connection, records the same operations in the same order, returns the same injected answers and closes the same way | an assertion dropped, weakened or moved out of a test; a fixture that runs a callback at another time or skips a recorded step |
| 3 | the full suite passes on the new pins with 884 files and 7307 passed, 1 skipped, on macOS, as the base | a test skipped, deleted or filtered |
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

## Task review

Codex task review `mxxflu7g-zc85o1` (2026-12-21), five findings, each
checked against the tree and answered here:

- F1 (major): base evidence. Added the base counts and the entry
  counts above, and ruling 6.
- F2 (major): `CI=true`. Checked on the scratch copy (same 13
  errors); ruling 7 has the coordinator lint under `CI=true` once.
- F3 (minor): stale version claims in `docs/dependency-intake.md`.
  Added to ruling 4.
- F4 (major): the SQLite fixture's behavior. Added to test fact 2.
- F5 (minor): pins, frozen install and counts on one platform. Ruling
  6 and test fact 3.

### Session record (mxxfqun2-vv4fht, 2026-12-21)

Enrolled in wave w2, the wave's first draws. Implementer draw 49348d4e
(p 1/2): Codex (`gpt-6.2-sol`) implemented and Claude (Opus 5.5) ran
every review. Corrector draw b037b86b: Claude. Both first attempts
scored success. Opened on `6202617` with task ruling T1 (settling the
task review's F1 to F5). Claude cost $1.00 (reviews $0.39 and $0.34,
correction $0.27); Codex used its plan.

- Before implement, the coordinator's logged change `mxxfr67g-x2bj0j`
  moved the five pins and the lockfile (task ruling 1, owner OK).
- Implement (Codex): fixed the 13 lint findings and wrote the upgrade
  review. `tl check` `mxxfxb64-r8nb6k` passed: 884 files, 7307 passed,
  1 skipped, the base's counts; lint under `CI=true` passed.
- Review 1 (Claude, whole): 2 minor. A paragraph joined the nested list
  in `docs/dependency-intake.md`, and the SQLite fixture's new `Proxy`
  forwarded members the base fixture never had. Correction 1 (Claude)
  fixed both; both witnesses passed and `tl check` `mxxgdnvy-dwgy1s`
  passed with the same counts.
- Review 2 (Claude, whole): clean, the gate. Closed finished by the
  owner: 1 of 2 built-in rounds, no grants.

A coordinator error: the task review, the session open, the rulings
before implement, the change and the implement ran through the
`tl-d33` wrapper (tarlatan from the supervisor worktree's source, with
the dogfood-33 probe configuration) instead of `tl`. The state
directory, pins and check commands are the same, the worktree's source
equalled the main checkout's at each of those steps, and the implement
brief lists only the check commands, so no launch differed; session
ruling R4 records it.
