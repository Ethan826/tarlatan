// The flag reader the CLI's command parsers share: the flag specs, the
// word-by-word scan, the required and decoded values and the usage error.
// It stands alone so every command module reads flags the same way.
import { Array as Arr, Option, Record, Result, Schema, String } from "effect"
import type { CliCommand } from "./cli-commands.ts"

/** The words could not be read as a command; `message` says why. */
export class UsageError extends Schema.TaggedError<UsageError>()("UsageError", {
  message: Schema.String,
}) {}

/** The flags one command takes: those with a value and those without. */
export interface FlagSpec {
  readonly valued: ReadonlyArray<string>
  readonly switches: ReadonlyArray<string>
}

/** The flags found so far, and a valued flag still waiting for its value. */
export interface Flags {
  readonly values: Readonly<Record<string, string>>
  readonly switches: ReadonlyArray<string>
  readonly pending: Option.Option<string>
}

/** A command's leading words and the parser of what follows them. */
export type CommandParser = readonly [
  ReadonlyArray<string>,
  (rest: ReadonlyArray<string>) => Result.Result<CliCommand, UsageError>,
]

/** The prefix every flag has. */
export const flagPrefix = "--"

/**
 * The switch that shows a launch's client stream on stderr as it arrives
 * (dogfood-19 owner ruling 2); only the four launches take it.
 */
export const followFlag = "--follow"

/** No flag found yet. */
const noFlags: Result.Result<Flags, UsageError> = Result.succeed({
  values: {},
  switches: Arr.empty(),
  pending: Option.none(),
})

/** `command` when nothing follows it. */
export const withNoArguments = (
  rest: ReadonlyArray<string>,
  command: CliCommand,
) =>
  Arr.isReadonlyArrayEmpty(rest)
    ? Result.succeed(command)
    : failed(`unexpected arguments: ${Arr.join(rest, " ")}`)

/**
 * Reads the flags in `args` by `spec`: each at most once, each valued flag with
 * its value.
 */
export const flagsOf = (
  args: ReadonlyArray<string>,
  spec: FlagSpec,
): Result.Result<Flags, UsageError> =>
  Result.flatMap(
    Arr.reduce(args, noFlags, (found, word) =>
      Result.flatMap(found, (flags) => withWord(flags, word, spec)),
    ),
    (flags) =>
      Option.isSome(flags.pending)
        ? failed(`${flags.pending.value} needs a value`)
        : Result.succeed(flags),
  )

/** Records `value` for the pending flag `flag`. */
export const valueGiven = (
  flags: Flags,
  flag: string,
  value: string,
): Flags => ({
  ...flags,
  values: Record.set(flags.values, flag, value),
  pending: Option.none(),
})

/** The `--note` given, or an empty note. */
export const noteOf = (flags: Flags) =>
  Option.getOrElse(Record.get(flags.values, "--note"), () => String.empty)

/**
 * The value of a required text flag, kept as given; one that is empty or
 * only whitespace is a usage error.
 */
export const requiredText = (flags: Flags, flag: string) =>
  Result.flatMap(required(flags, flag), (value) =>
    String.isEmpty(String.trim(value))
      ? failed<string>(`${flag} must not be empty`)
      : Result.succeed(value),
  )

/** The value of a required flag. */
export const required = (flags: Flags, flag: string) =>
  Option.match(Record.get(flags.values, flag), {
    onNone: () => failed<string>(`${flag} is required`),
    onSome: (value) => Result.succeed(value),
  })

/** Decodes an identifier, so one that is not a slug is refused. */
export const decoded = <A>(
  schema: Schema.Decoder<A>,
  value: string,
): Result.Result<A, UsageError> =>
  Result.mapError(
    Schema.decodeUnknownResult(schema)(value),
    (error) => new UsageError({ message: error.message }),
  )

/**
 * The value `value` of flag `flag` decoded by `schema`; a value it refuses
 * is a usage error naming the flag and the value given, after the schema's
 * own message (dogfood-24 R3).
 */
export const decodedFlag = <A>(
  flag: string,
  schema: Schema.Decoder<A>,
  value: string,
): Result.Result<A, UsageError> =>
  Result.mapError(
    decoded(schema, value),
    (error) =>
      new UsageError({ message: `${flag}: ${error.message}, given ${value}` }),
  )

/** A usage error with `message`. */
export const failed = <A = never>(
  message: string,
): Result.Result<A, UsageError> => Result.fail(new UsageError({ message }))

/** The flags after one more word. */
const withWord = (
  flags: Flags,
  word: string,
  spec: FlagSpec,
): Result.Result<Flags, UsageError> => {
  if (Option.isSome(flags.pending))
    return Result.succeed(valueGiven(flags, flags.pending.value, word))
  if (Record.has(flags.values, word) || Arr.contains(flags.switches, word))
    return failed(`${word} is given twice`)
  if (Arr.contains(spec.valued, word))
    return Result.succeed({ ...flags, pending: Option.some(word) })
  if (Arr.contains(spec.switches, word))
    return Result.succeed({
      ...flags,
      switches: Arr.append(flags.switches, word),
    })
  return failed(`unknown argument: ${word}`)
}
