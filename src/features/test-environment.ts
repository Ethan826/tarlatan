// The environment a test command runs in: which inherited variables reach
// it, which name the temporary directory, and which scratch role a path has.
// Apart from the argument checks, which only name the command.
import { Array as Arr, Option, Record, String, pipe } from "effect"
import { beginsWithIgnoringCase } from "../domain/path-containment.ts"

/** A process environment: variable names to values. */
export type Environment = Record.ReadonlyRecord<string, string>

/**
 * Prefixes of variables the command never inherits: Node's and Bun's own
 * switches (ruling 11).
 */
export const runtimeSwitchPrefixes: ReadonlyArray<string> = ["NODE_", "BUN_"]

/**
 * The variables that name the temporary directory; each names the run's
 * directory (A9, ruling 12).
 */
export const temporaryDirectoryVariables: ReadonlyArray<string> = [
  "TMPDIR",
  "TMP",
  "TEMP",
]

/**
 * The client's default writable area on macOS (probe 1): the agent can
 * write there without any grant, so none of `tl-test`'s own files may
 * lie under it (dogfood-10 ruling 10). A launch also names the user's own
 * area, this prefix and the uid, to compare by identity (owner's ruling
 * R2).
 */
export const clientScratchPrefix = "/private/tmp/claude-"

/**
 * The command's whole environment (design, "Network reach"; dogfood-10
 * ruling 11): `tl-test`'s own less every `NODE_*` and `BUN_*` variable,
 * then the launch's `env`, then `TMPDIR`, `TMP` and `TEMP` naming the
 * run's directory. `PATH`, `HOME` and the sandbox's proxy variables pass
 * through.
 */
export const commandEnvironment = (
  inherited: Environment,
  added: Environment,
  runDirectory: string,
): Environment => ({
  ...Record.filter(inherited, isInheritable),
  ...added,
  ...Record.fromEntries(
    Arr.map(temporaryDirectoryVariables, namingDirectory(runDirectory)),
  ),
})

/**
 * The role of the first of `realPaths` that lies under the client's
 * default writable area, `/private/tmp/claude-` (probe 1, dogfood-10
 * ruling 10), compared ignoring letter case (owner's ruling R1). The
 * paths are real paths, resolved by the caller; the keys name each one's
 * role, such as "the launch file".
 */
export const clientScratchRole = (
  realPaths: Environment,
): Option.Option<string> =>
  Option.map(
    Arr.findFirst(Record.toEntries(realPaths), inClientScratch),
    roleOf,
  )

/**
 * Whether a variable reaches the command: not a Node or Bun switch (ruling 11).
 */
export const isInheritable = (_value: string, name: string): boolean =>
  !Arr.some(runtimeSwitchPrefixes, beginsWith(name))

/** The entry that sets the variable `name` to the run's directory. */
export const namingDirectory =
  (runDirectory: string) =>
  (name: string): readonly [string, string] => [name, runDirectory]

/**
 * Whether a role's real path lies under the client's scratch area, ignoring
 * letter case, so `/private/TMP/claude-501` is refused too (owner's ruling
 * R1, correction 3, finding F1).
 */
export const inClientScratch = ([, realPath]: readonly [
  string,
  string,
]): boolean => beginsWithIgnoringCase(realPath, clientScratchPrefix)

/** The role of a role and path pair. */
export const roleOf = ([role]: readonly [string, string]): string => role

/** Whether `name` begins with `prefix`. */
export const beginsWith = (name: string) => (prefix: string) =>
  pipe(name, String.startsWith(prefix))
