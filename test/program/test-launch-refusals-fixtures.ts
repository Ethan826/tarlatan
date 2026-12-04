// Shared steps of the test-launch refusal tests: an `implement` over a
// configuration, its failure and the refusal it gives.
// Split from test-launch-refusals.test.ts; its full header is in
// test-launch-preflight.test.ts.
import { expect } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { implement } from "../../src/program/implement.ts"
import { isRefusal } from "../../src/program/waiver-expiry.ts"
import { type AttemptStop } from "../../src/program/attempt-stops.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { testContext, type TestOptions } from "./test-launch-fixtures.ts"

/**
 * Runs `implement` over the harness with test commands, and returns how it
 * ended.
 */
export const implementWith = (harness: Harness, options: TestOptions) =>
  Effect.gen(function* () {
    yield* opened(harness)
    return yield* Effect.exit(
      implement(testContext(harness, options), { waive: false }),
    )
  })

/** The typed failure an exit holds, if any. */
export const failureOf = (
  exit: Exit.Exit<unknown, unknown>,
): Option.Option<unknown> =>
  Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none()

/**
 * Requires that `exit` failed with exactly `expected`, that it is a refusal,
 * and that no client was launched.
 */
export const refusedWith = (
  harness: Harness,
  exit: Exit.Exit<unknown, unknown>,
  expected: AttemptStop,
) => {
  expect(failureOf(exit)).toEqual(Option.some(expected))
  expect(isRefusal(expected)).toBe(true)
  expect(harness.client.launches).toEqual([])
}
