// The parser of `task review`, with its client, include and follow flags.
// (dogfood-17, review I5; dogfood-19 owner ruling 2). The task file is the
// one word that is neither a flag nor a flag's value, wherever it stands;
// `--follow` and `--client` may stand among the other free words once.
// One pass marks each valued flag's value, so the words are read in linear
// time (review mxaktamk-op9wq8, findings F4 and F7). It stands apart from
// the other task commands so each command module stays short.
import { Array as Arr, Option, Result, String } from "effect"
import { Client } from "../domain/clients.ts"
import { type CliCommand, RunTaskReview } from "./cli-commands.ts"
import { decodedFlag, flagPrefix, followFlag, UsageError } from "./cli-flags.ts"

/** One word of `task review` and the flag whose value it is, if any. */
interface ReadWord {
  readonly word: string
  readonly valueOf: string
}

/** The flag `task review` repeats, once per include file. */
const includeFlag = "--include"
const clientFlag = "--client"

/**
 * `task review` takes a task file, includes, follow and client. Each word
 * after an `--include` is that include's file, whatever it says, so
 * `--include --follow` names a file called `--follow`, as before. Of the
 * other words, `--follow` and `--client` may appear once each. Exactly one
 * operand must remain, the task file, which cannot begin with `--`.
 * Missing flag values, unknown clients, repeated single-use flags,
 * missing or extra operands and unknown flags are usage errors.
 */
export const taskReviewOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> => {
  const [valueMissing, read] = Arr.mapAccum(rest, String.empty, readWord)
  const complete = Result.liftPredicate(
    valueMissing,
    String.isEmpty,
    (flag) => new UsageError({ message: `${flag} needs a value` }),
  )
  return Result.flatMap(complete, () => reviewOf(read))
}

/**
 * One step of the single pass: a valued flag awaiting its value marks the
 * next word, even if that word spells a flag itself.
 */
const readWord = (
  valueNext: string,
  word: string,
): readonly [string, ReadWord] => [
  String.isEmpty(valueNext) && (word === includeFlag || word === clientFlag)
    ? word
    : String.empty,
  { word, valueOf: valueNext },
]

/**
 * The command for the words read: the include values in order, `follow`
 * when `--follow` stands once among the other words, and the task file.
 */
const reviewOf = (
  read: ReadonlyArray<ReadWord>,
): Result.Result<CliCommand, UsageError> =>
  Result.gen(function* () {
    const free = Arr.map(Arr.filter(read, isFreeWord), wordOf)
    const includes = Arr.map(Arr.filter(read, isIncludeValue), wordOf)
    const follows = yield* once(Arr.filter(free, isFollowFlag), followFlag)
    const clients = yield* once(
      Arr.map(Arr.filter(read, isClientValue), wordOf),
      clientFlag,
    )
    const client = yield* clientFrom(clients)
    return yield* commandOf(
      Arr.filter(free, isOperand),
      includes,
      follows,
      client,
    )
  })

/** A flag that may occur at most once, with its duplicate usage error. */
const once = (words: ReadonlyArray<string>, flag: string) =>
  Result.liftPredicate(
    words,
    atMostOne,
    () => new UsageError({ message: `${flag} is given twice` }),
  )

const atMostOne = (words: ReadonlyArray<string>) =>
  Option.isNone(Arr.get(words, 1))

/** The optional client, decoded using the same vocabulary as session review. */
const clientFrom = (clients: ReadonlyArray<string>) =>
  Option.match(Arr.head(clients), {
    onNone: () => Result.succeed({}),
    onSome: (word) =>
      Result.map(decodedFlag(clientFlag, Client, word), (client) => ({
        client,
      })),
  })

/** The command once the task file is found among `operands`. */
const commandOf = (
  operands: ReadonlyArray<string>,
  includes: ReadonlyArray<string>,
  follows: ReadonlyArray<string>,
  client: { readonly client?: Client },
): Result.Result<CliCommand, UsageError> =>
  Result.map(
    taskFileAmong(operands),
    (taskFile) =>
      new RunTaskReview({
        taskFile,
        ...client,
        includes,
        follow: Arr.isReadonlyArrayNonEmpty(follows),
      }),
  )

/**
 * The task file: the only operand, which must not start with `--`. No
 * operand is a missing task file; anything else is an unknown argument.
 */
const taskFileAmong = (
  operands: ReadonlyArray<string>,
): Result.Result<string, UsageError> =>
  Result.filterOrFail(
    Result.fromOption(
      Arr.head(operands),
      () => new UsageError({ message: "task review needs a task file" }),
    ),
    (taskFile) => isNotFlag(taskFile) && atMostOne(operands),
    () => unknownArguments(operands),
  )

/** A usage error naming `words`. */
const unknownArguments = (words: ReadonlyArray<string>) =>
  new UsageError({ message: `unknown argument: ${Arr.join(words, " ")}` })

/** The word as given. */
const wordOf = (read: ReadWord) => read.word

/** Whether the word is an include's value. */
const isIncludeValue = (read: ReadWord) => read.valueOf === includeFlag

/** Whether the word is a client's value. */
const isClientValue = (read: ReadWord) => read.valueOf === clientFlag

/** Whether the word is a free flag or operand. */
const isFreeWord = (read: ReadWord) => String.isEmpty(read.valueOf)

/** Whether the word is `--follow`. */
const isFollowFlag = (word: string) => word === followFlag

/** Whether the free word is an operand rather than a recognized flag. */
const isOperand = (word: string) =>
  word !== followFlag && word !== includeFlag && word !== clientFlag

/** Whether the word does not start with `--`. */
const isNotFlag = (word: string) => !String.startsWith(flagPrefix)(word)
