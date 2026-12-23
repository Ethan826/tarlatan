// The rules for a test command's env, limits and writable paths, apart from
// test-commands.ts because they check settings, not names or patterns.
import {
  Array as Arr,
  Formatter,
  Option,
  Record,
  Schema,
  String,
  pipe,
} from "effect"
import { isPlainAbsolutePath } from "../domain/path-containment.ts"
import { TestCommandSpec, testLimits } from "../domain/test-runs.ts"

/**
 * A variable's name: a letter or underscore, then letters, digits and
 * underscores.
 */
const plainVariable = /^[A-Za-z_][A-Za-z0-9_]*$/

/** A variable's value: the check commands' characters without the space. */
const plainValue = /^[A-Za-z0-9._/:=@+-]*$/

/** Variables `env` may not set, in any case (A15; design "Network reach"). */
const reservedVariables: ReadonlyArray<string> = [
  "TMPDIR",
  "TMP",
  "TEMP",
  "HOME",
  "PATH",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
]

/**
 * Prefixes of Node's and Bun's own switches, which `env` may not set, in any
 * case.
 */
const runtimeSwitchPrefixes: ReadonlyArray<string> = ["NODE_", "BUN_"]

/**
 * The one runtime switch `env` may set: Node's use of the sandbox's proxy
 * (design "Network reach").
 */
const proxySwitch = "NODE_USE_ENV_PROXY"

/** The first `env` entry with a refused name or value. */
export const envFlaw = (
  env: Record.ReadonlyRecord<string, string>,
): Option.Option<string> =>
  Arr.head(Arr.getSomes(Arr.map(Record.toEntries(env), variableFlaw)))

/** A time limit that is not a whole number of seconds from 1 to 540. */
export const limitFlaw = (seconds: number): Option.Option<string> =>
  Schema.is(TestCommandSpec.fields.timeLimitSeconds)(seconds)
    ? Option.none()
    : Option.some(
        String.ReducerConcat.combineAll([
          `has timeLimitSeconds ${globalThis.String(seconds)}, `,
          "not a whole number from 1 to ",
          globalThis.String(testLimits.maxTimeLimitSeconds),
        ]),
      )

/** A file count that is not a whole number from 1. */
export const maxFilesFlaw = (count: number): Option.Option<string> =>
  Schema.is(TestCommandSpec.fields.maxFiles)(count)
    ? Option.none()
    : Option.some(
        `has maxFiles ${globalThis.String(count)}, not a whole number from 1`,
      )

/** The first `writablePaths` entry that is not a plain absolute path. */
export const writablePathsFlaw = (
  paths: ReadonlyArray<string>,
): Option.Option<string> =>
  Option.map(
    Arr.findFirst(paths, (path) => !isPlainAbsolutePath(path)),
    (path) =>
      String.ReducerConcat.combineAll([
        `has the writable path ${Formatter.formatJson(path)}, `,
        "which is not a plain absolute path",
      ]),
  )

/** Why one variable may not be set, if it may not. */
const variableFlaw = ([name, value]: readonly [
  string,
  string,
]): Option.Option<string> =>
  !plainVariable.test(name)
    ? Option.some(
        String.ReducerConcat.combineAll([
          `sets the variable ${Formatter.formatJson(name)}, `,
          "which is not a plain name",
        ]),
      )
    : isReserved(name)
      ? Option.some(`sets ${name}, which tl-test or the sandbox sets`)
      : plainValue.test(value)
        ? Option.none()
        : Option.some(
            String.ReducerConcat.combineAll([
              `sets ${name} to a value holding a character other than `,
              "letters, digits and ._/:=@+-",
            ]),
          )

/**
 * Whether a name, in any case, is reserved or a Node or Bun switch other than
 * {@link proxySwitch}.
 */
const isReserved = (name: string): boolean => {
  const upper = String.toUpperCase(name)
  return (
    Arr.contains(reservedVariables, upper) ||
    (name !== proxySwitch && Arr.some(runtimeSwitchPrefixes, startsOf(upper)))
  )
}

/** Whether `name` starts with a prefix. */
const startsOf = (name: string) => (prefix: string) =>
  pipe(name, String.startsWith(prefix))
