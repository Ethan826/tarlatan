import { Boolean, Console, Effect } from "effect"
import { productionVersion } from "../program/production-version.ts"
import { isVersionInvocation } from "./cli-arguments.ts"

/** Dispatches `--version` before the configured command reads any files. */
export const withVersion =
  (
    runConfigured: (
      argv: ReadonlyArray<string>,
      environment: Readonly<Record<string, string | undefined>>,
    ) => Effect.Effect<number>,
  ) =>
  (
    argv: ReadonlyArray<string>,
    environment: Readonly<Record<string, string | undefined>>,
  ): Effect.Effect<number> =>
    Boolean.match(isVersionInvocation(argv), {
      onTrue: printVersion,
      onFalse: () => runConfigured(argv, environment),
    })

/** Version prints the identity line and exits 0, even when unverified. */
const printVersion = () =>
  Effect.as(
    Effect.flatMap(productionVersion(), ({ identity }) =>
      Console.log(identity),
    ),
    0,
  )
