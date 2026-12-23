// The configuration's optional `checks` block (shared session record design,
// section 4; dogfood-26 ruling 1): `setup?: { argv, timeoutSeconds }` and
// `commands: [{ name, argv, timeoutSeconds, stopOnFailure? }]`, at least one
// command. It is strict, as the rest of the file is: an unknown key at any
// level, a missing or malformed value, a name that breaks the test commands'
// name rule, a duplicate name, the reserved name `setup`, an empty argv, an
// empty word or a word holding a NUL each refuse the whole file, with a
// reason that names the path. Unlike `tl-test`'s commands, no program is
// refused: the owner configures checks, which run unsandboxed by design.
// Decoded apart from tarlatan-config.ts, as `clients` is (dogfood-24); the
// field readers are in config-fields.ts.
import { Array as Arr, Option, Predicate, Record, Result, Schema } from "effect"
import {
  type CheckSetup,
  type ChecksSetting,
  CheckTimeout,
  type ConfiguredCheck,
  setupEntryName,
} from "../domain/check-endings.ts"
import {
  argvAt,
  type Fields,
  indexedPath,
  knownFields,
  listAt,
  stringAt,
} from "./config-fields.ts"
import { nameFlaw } from "./test-command-words.ts"

/** The commands decoded so far, or the first reason one was refused. */
type CommandsFound = Result.Result<ReadonlyArray<ConfiguredCheck>, string>

/** The path the reasons name the block by. */
const checksPath = "checks"

/** The keys the block may hold. */
const checksKeys: ReadonlyArray<string> = ["setup", "commands"]

/** The keys `setup` may hold. */
const setupKeys: ReadonlyArray<string> = ["argv", "timeoutSeconds"]

/** The keys a command may hold. */
const commandKeys: ReadonlyArray<string> = [
  "name",
  "argv",
  "timeoutSeconds",
  "stopOnFailure",
]

/** What a command's name must be, as the reasons say it. */
const nameExpected =
  "expected a lowercase letter then lowercase letters, digits and -"

/** Decodes a time limit: a positive integer. */
const decodeTimeout = Schema.decodeUnknownResult(CheckTimeout)

/**
 * Decodes the configuration's `checks` value, `undefined` when the key is
 * absent, into the setting, none when absent (dogfood-26 ruling 1). Fails
 * with the reason, which names the path: `checks: unknown key <k>`,
 * `checks.commands: expected at least one command`,
 * `checks.commands[1].name: duplicate "test"`, and so on.
 */
export const decodeChecksSetting = (
  value: unknown,
): Result.Result<Option.Option<ChecksSetting>, string> =>
  Predicate.isUndefined(value)
    ? Result.succeed(Option.none())
    : Result.map(settingOf(value), Option.some)

/** The block's setup and commands, refused as the module comment says. */
const settingOf = (value: unknown): Result.Result<ChecksSetting, string> =>
  Result.flatMap(knownFields(checksPath, value, checksKeys), (fields) =>
    Result.all({ setup: setupOf(fields), commands: commandsOf(fields) }),
  )

/** The optional `setup`, decoded. */
const setupOf = (
  fields: Fields,
): Result.Result<Option.Option<CheckSetup>, string> =>
  Option.match(Record.get(fields, "setup"), {
    onNone: () => Result.succeed(Option.none()),
    onSome: (value) => Result.map(setupEntry(value), Option.some),
  })

/** `setup`'s argv and limit, under `checks.setup`. */
const setupEntry = (value: unknown): Result.Result<CheckSetup, string> => {
  const path = `${checksPath}.setup`
  return Result.flatMap(knownFields(path, value, setupKeys), (fields) =>
    Result.all({
      argv: argvAt(path, fields),
      timeoutSeconds: timeoutAt(path, fields),
    }),
  )
}

/**
 * The commands in the file's order, at least one, each name unique; a
 * later duplicate is the one refused.
 */
const commandsOf = (
  fields: Fields,
): Result.Result<ChecksSetting["commands"], string> => {
  const path = `${checksPath}.commands`
  const atLeastOne = `${path}: expected at least one command`
  return Result.flatMap(
    Result.mapError(listAt(fields, "commands"), () => atLeastOne),
    (entries) =>
      Result.flatMap(
        Arr.reduce(entries, noCommands(), commandAdded(path)),
        (commands) =>
          Arr.match(commands, {
            onEmpty: () => Result.fail(atLeastOne),
            onNonEmpty: (some) => Result.succeed(some),
          }),
      ),
  )
}

/** No command decoded yet. */
const noCommands = (): CommandsFound => Result.succeed(Arr.empty())

/** The commands so far with the entry at `index` decoded and added. */
const commandAdded =
  (path: string) =>
  (found: CommandsFound, entry: unknown, index: number): CommandsFound => {
    const at = indexedPath(path, index)
    return Result.flatMap(found, (commands) =>
      Result.flatMap(commandEntry(at, entry), (added) =>
        uniquelyAdded(at, commands, added),
      ),
    )
  }

/** `added` after `commands`, refused when its name is already taken. */
const uniquelyAdded = (
  path: string,
  commands: ReadonlyArray<ConfiguredCheck>,
  added: ConfiguredCheck,
): CommandsFound =>
  Arr.some(commands, (command) => command.name === added.name)
    ? Result.fail(`${path}.name: duplicate "${added.name}"`)
    : Result.succeed(Arr.append(commands, added))

/** One command's fields, each decoded in the order the keys are listed. */
const commandEntry = (
  path: string,
  value: unknown,
): Result.Result<ConfiguredCheck, string> =>
  Result.flatMap(knownFields(path, value, commandKeys), (fields) =>
    Result.all({
      name: nameAt(path, fields),
      argv: argvAt(path, fields),
      timeoutSeconds: timeoutAt(path, fields),
      stopOnFailure: stopAt(path, fields),
    }),
  )

/**
 * A command's name: a string following the test commands' name rule, and
 * never `setup`, which the setup entry's records take.
 */
const nameAt = (path: string, fields: Fields): Result.Result<string, string> =>
  Result.flatMap(stringAt(`${path}.name`, fields, "name"), (name) =>
    Option.match(nameReason(name), {
      onNone: () => Result.succeed(name),
      onSome: (reason) => Result.fail(`${path}.name: ${reason}`),
    }),
  )

/** Why a name is refused: it breaks the name rule, or it is `setup`. */
const nameReason = (name: string): Option.Option<string> =>
  Option.isSome(nameFlaw(name))
    ? Option.some(nameExpected)
    : name === setupEntryName
      ? Option.some(`"${name}" is reserved for the setup entry`)
      : Option.none()

/** A time limit in whole seconds, at least 1, which may not be left out. */
const timeoutAt = (
  path: string,
  fields: Fields,
): Result.Result<number, string> =>
  Result.mapError(
    decodeTimeout(Option.getOrUndefined(Record.get(fields, "timeoutSeconds"))),
    () => `${path}.timeoutSeconds: expected a positive integer`,
  )

/** `stopOnFailure`: false when left out, else a boolean. */
const stopAt = (path: string, fields: Fields): Result.Result<boolean, string> =>
  Option.match(Record.get(fields, "stopOnFailure"), {
    onNone: () => Result.succeed(false),
    onSome: (given) =>
      Predicate.isBoolean(given)
        ? Result.succeed(given)
        : Result.fail(`${path}.stopOnFailure: expected a boolean`),
  })
