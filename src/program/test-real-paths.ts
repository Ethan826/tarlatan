// A path's real path in a named role, and the refusals a launch with test
// commands gives for one that has none or for an unset HOME.
import { Effect, Option, String } from "effect"
import { TestLaunchPathRefused } from "../domain/test-commands.ts"
import { realPathIfAny } from "../runtime/launch-path-resolution.ts"

/** The real path of `path` in the role `role`, or its refusal. */
export const realOf = (role: string, path: string) =>
  Effect.flatMap(realPathIfAny(path), (real) =>
    Effect.fromOption(
      real,
      () =>
        new TestLaunchPathRefused({ role, path, reason: "has no real path" }),
    ),
  )

/** The refusal of a launch with test commands while `HOME` is unset. */
export const homeUnset = (role: string) =>
  new TestLaunchPathRefused({
    role,
    path: String.empty,
    reason: "HOME is unset",
  })

/** Fails with the refusal an option holds, if it holds one. */
export const failWhenSome = <E>(
  refusal: Option.Option<E>,
): Effect.Effect<void, E> =>
  Option.match(refusal, { onNone: () => Effect.void, onSome: Effect.fail })
