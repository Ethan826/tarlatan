// The two owner-approved entrypoint exceptions to the effect-runner ban,
// and the rules that narrow the CLI entry's await.
import { message } from "./eslint.rules.message.js"

/**
 * The test entrypoint exception (owner decision, 2026-11-17): the
 * lock-child fixture is a child process's entrypoint, and it runs the
 * production `tryLock` so the cross-process lock test exercises the real
 * acquisition and release rather than a copy of its pragmas. It may call
 * `Effect.runSync` and nothing else from the runner ban; every other test
 * rule holds. Exact path, no glob: another fixture or test that runs an
 * Effect still fails (lint-fixtures/test/run-sync.ts and
 * lint-fixtures/test/runtime/fixtures/other-child.ts), and so does
 * runPromise at this path
 * (lint-fixtures/test/runtime/fixtures/hold-lock.ts).
 */
export const lockChildEntrypoint = {
  file: "test/runtime/fixtures/hold-lock.ts",
  permitted: ["runSync"],
}

/**
 * The entrypoint exception (owner ruling on A1, 2026-11-19; extended to
 * `tl-test`'s entry by owner ruling, 2026-11-30, dogfood-10):
 * `src/facade/main.ts` reads the owner's words, runs `main` and exits
 * with its status, and `src/facade/tl-test.ts` likewise runs one test
 * command for an agent, so each may run one Effect, as
 * `const status = await Effect.runPromise(...)` at the top level. It
 * may call `Effect.runPromise` and nothing else from the runner ban, and
 * `await` only in that one statement (`entryRunRules`); every other
 * src/ rule holds. Exact paths, no glob: the same statement in any other
 * file still fails (lint-fixtures/src/facade/other-entry.ts), and so do
 * a second run, another runner, an await of anything else and
 * runPromise taken as a value at either path
 * (lint-fixtures/src/facade/main.ts, lint-fixtures/src/facade/tl-test.ts).
 * Blind spots: `Effect` imported under another name, and a member read by
 * index (`Effect["runFork"]`), escape here as they do the runner ban
 * everywhere.
 */
export const cliEntrypoint = {
  files: ["src/facade/main.ts", "src/facade/tl-test.ts"],
  permitted: ["runPromise"],
}

/**
 * The one awaited run the CLI's entry may hold: `await Effect.runPromise(...)`
 * as the whole initializer of the only declarator of a top-level `const`.
 */
const entryRun =
  "Program > VariableDeclaration[kind='const'][declarations.length=1] > " +
  "VariableDeclarator > " +
  "AwaitExpression.init[argument.callee.object.name='Effect']" +
  "[argument.callee.property.name='runPromise']"

/** What narrows the entry's exception to {@link entryRun}, once. */
export const entryRunRules = [
  message(
    `AwaitExpression:not(${entryRun})`,
    "No await in core code. The CLI's entry awaits only Effect.runPromise, " +
      "as the whole initializer of one top-level const.",
  ),
  message(
    `MemberExpression[object.name='Effect'][property.name='runPromise']` +
      `:not(${entryRun} > CallExpression.argument > MemberExpression.callee)`,
    "The CLI's entry may call Effect.runPromise only as the awaited callee " +
      "of its one top-level const.",
  ),
  message(
    "Program > VariableDeclaration:has(AwaitExpression) ~ " +
      "VariableDeclaration:has(AwaitExpression)",
    "The CLI's entry runs one Effect: one top-level await of " +
      "Effect.runPromise.",
  ),
]
