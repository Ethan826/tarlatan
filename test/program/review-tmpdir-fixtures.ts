// Test helper (dogfood-33): what a Codex review launch adds to the
// reviewer's environment, written out rather than built from the
// production code, and readers of a captured launch's temporary
// directory and profile arguments.
import { Array as Arr, Option, Record } from "effect"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"

/**
 * The variables a review launch with the temporary directory `tmp` and
 * the configured `cacheVariables` adds (ruling 3; `xcrun_db`, owner
 * ruling R4), written out.
 */
export const scratchVariables = (
  tmp: string,
  cacheVariables: ReadonlyArray<string> = [],
): Readonly<Record<string, string>> => ({
  ...Object.fromEntries(
    cacheVariables.map((name) => [name, `${tmp}/cache/${name}`]),
  ),
  TMPDIR: tmp,
  TMP: tmp,
  TEMP: tmp,
  TMPPREFIX: `${tmp}/zsh`,
  XDG_CACHE_HOME: `${tmp}/cache`,
  xcrun_db: `${tmp}/xcrun_db`,
})

/** The `TMPDIR` a captured launch was given; empty when it had none. */
export const tmpDirOf = (launch: ClientLaunch | undefined): string =>
  Option.getOrElse(
    Option.flatMap(Option.fromNullishOr(launch), (given) =>
      Record.get(given.env, "TMPDIR"),
    ),
    () => "",
  )

/** Where a review argv's profile arguments start: after `-c` approval. */
const permissionsFrom = 4

/** How many profile arguments a review argv holds: three `-c` pairs. */
const permissionsLength = 6

/** The profile arguments a captured review launch's argv holds. */
export const permissionsIn = (
  launch: ClientLaunch | undefined,
): ReadonlyArray<string> =>
  Option.match(Option.fromNullishOr(launch), {
    onNone: () => [],
    onSome: (given) =>
      Arr.take(Arr.drop(given.argv, permissionsFrom), permissionsLength),
  })

/**
 * The review profile's arguments for `codexHome` and `tmp`, written out as
 * ruling 1 gives them.
 */
export const expectedPermissions = (
  codexHome: string,
  tmp: string,
): ReadonlyArray<string> => [
  "-c",
  'default_permissions="tl-review"',
  "-c",
  "permissions.tl-review.filesystem=" +
    `{":root"="read","${codexHome}"="deny","${tmp}"="write"}`,
  "-c",
  "permissions.tl-review.network.enabled=false",
]
