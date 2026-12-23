// The parser of `await [<opId>] [--timeout <seconds>]` (dogfood-21 owner
// ruling 5). At most one word that is no flag and no flag's value is the
// op id; `--timeout` is given at most once, with a count read as
// `rounds grant` reads one (decimal digits, no sign, no leading zero, no
// fraction) from 1 to 604,800 seconds, seven days. A second op id, an
// unknown flag (`--follow` included), a repeated flag, a missing value or a
// value out of range is a usage error.
import { Array as Arr, Option, Record, Result, Schema, String } from "effect"
import { maxAwaitTimeoutSeconds } from "../domain/await.ts"
import { OpId } from "../domain/ids.ts"
import { AwaitOperation, type CliCommand } from "./cli-commands.ts"
import {
  type CommandParser,
  decoded,
  failed,
  flagPrefix,
  flagsOf,
  type UsageError,
} from "./cli-flags.ts"

/** The words of `await` split: the op ids and the flags with their values. */
interface AwaitWords {
  readonly opIds: ReadonlyArray<string>
  readonly flagWords: ReadonlyArray<string>
  readonly expectsValue: boolean
}

/** The parser of `await`, by its leading word. */
export const awaitParsers: ReadonlyArray<CommandParser> = [
  [["await"], (rest) => awaitOf(rest)],
]

/** The flag that bounds the wait, in seconds. */
const timeoutFlag = "--timeout"

/** Decimal digits with no sign, no leading zero and no fraction. */
const timeoutDigits = Schema.String.check(Schema.isPattern(/^[1-9][0-9]*$/))

/** A timeout's range: from 1 to {@link maxAwaitTimeoutSeconds}. */
const TimeoutRange = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(1),
  Schema.isLessThanOrEqualTo(maxAwaitTimeoutSeconds),
)

/**
 * A timeout as the owner writes it: {@link timeoutDigits} read as an
 * integer in {@link TimeoutRange}.
 */
const TimeoutWord = timeoutDigits.pipe(
  Schema.decodeTo(Schema.NumberFromString),
  Schema.decodeTo(TimeoutRange),
)

/** No word read yet. */
const noWords: AwaitWords = {
  opIds: Arr.empty(),
  flagWords: Arr.empty(),
  expectsValue: false,
}

/** `await`'s words as a command, or the usage error that refuses them. */
const awaitOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> => {
  const words = Arr.reduce(rest, noWords, withWord)
  if (Arr.length(words.opIds) > 1)
    return failed("await takes at most one op id")
  return Result.flatMap(
    flagsOf(words.flagWords, { valued: [timeoutFlag], switches: Arr.empty() }),
    (flags) =>
      commandOf(Arr.head(words.opIds), Record.get(flags.values, timeoutFlag)),
  )
}

/** The command for the op id and the timeout words, each decoded if given. */
const commandOf = (
  opId: Option.Option<string>,
  timeout: Option.Option<string>,
): Result.Result<CliCommand, UsageError> =>
  Result.map(
    Result.all({
      opId: optionalDecoded(OpId, opId),
      timeoutSeconds: optionalDecoded(TimeoutWord, timeout),
    }),
    (parsed) => new AwaitOperation(parsed),
  )

/** One more word: the value of the flag before it, a flag, or an op id. */
const withWord = (words: AwaitWords, word: string): AwaitWords => {
  if (words.expectsValue)
    return {
      ...words,
      flagWords: Arr.append(words.flagWords, word),
      expectsValue: false,
    }
  if (String.startsWith(flagPrefix)(word))
    return {
      ...words,
      flagWords: Arr.append(words.flagWords, word),
      expectsValue: word === timeoutFlag,
    }
  return { ...words, opIds: Arr.append(words.opIds, word) }
}

/** A word decoded by `schema` when given, none when not. */
const optionalDecoded = <A>(
  schema: Schema.Decoder<A>,
  word: Option.Option<string>,
): Result.Result<Option.Option<A>, UsageError> =>
  Option.match(word, {
    onNone: () => Result.succeed(Option.none()),
    onSome: (value) => Result.map(decoded(schema, value), Option.some),
  })
