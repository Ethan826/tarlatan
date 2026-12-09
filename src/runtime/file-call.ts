// A synchronous file call run as an Effect, its throw turned into
// `TestLaunchFilesFailed` naming the path; shared by test-launch-files.ts
// and temporary-directory.ts.
import { Effect, Predicate } from "effect"
import { TestLaunchFilesFailed } from "../domain/test-commands.ts"

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/**
 * Runs a file call, turning what it throws into {@link TestLaunchFilesFailed}
 * for `path`.
 */
export const fileCall = <A>(
  path: string,
  call: () => A,
): Effect.Effect<A, TestLaunchFilesFailed> =>
  Effect.try({
    try: call,
    catch: (cause) =>
      new TestLaunchFilesFailed({ path, reason: reasonOf(cause) }),
  })

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
