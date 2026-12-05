// The parser of `task review <task file> [--include <file>]... [--follow]`
// (dogfood-17, review I5; dogfood-19 owner ruling 2). The task file is the
// one word that is neither a flag nor a flag's value, wherever it stands;
// `--follow` may stand anywhere but as an include's value, at most once.
// One pass marks each include's value, so the words are read in linear
// time (review mxaktamk-op9wq8, findings F4 and F7). It stands apart from
// the other task commands so each command module stays short.
import { Array as Arr, Option, Result, String } from "effect"
import { type CliCommand, RunTaskReview } from "./cli-commands.ts"
import { failed, flagPrefix, followFlag, UsageError } from "./cli-flags.ts"

/** One word of `task review`, and whether it is an `--include`'s value. */
interface ReadWord {
  readonly word: string
  readonly isIncludeValue: boolean
}

/** The flag `task review` repeats, once per include file. */
const includeFlag = "--include"

/**
 * `task review <task file> [--include <file>]... [--follow]`: each word
 * after an `--include` is that include's file, whatever it says, so
 * `--include --follow` names a file called `--follow`, as before. Of the
 * other words, `--follow` may appear once; exactly one other word must be
 * left, and it must not start with `--`: the task file. An `--include` with
 * no word after it, a second `--follow`, a missing task file, a second
 * one and an unknown flag are usage errors.
 */
export const taskReviewOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> => {
  const [valueMissing, read] = Arr.mapAccum(rest, false, readWord)
  return valueMissing ? failed(`${includeFlag} needs a value`) : reviewOf(read)
}

/**
 * One step of the single pass: `word` is an include's value when the word
 * before it was an `--include` that was not itself a value; the state is
 * whether the next word is a value.
 */
const readWord = (
  valueNext: boolean,
  word: string,
): readonly [boolean, ReadWord] => [
  !valueNext && word === includeFlag,
  { word, isIncludeValue: valueNext },
]

/**
 * The command for the words read: the include values in order, `follow`
 * when `--follow` stands once among the other words, and the task file.
 */
const reviewOf = (
  read: ReadonlyArray<ReadWord>,
): Result.Result<CliCommand, UsageError> => {
  const free = Arr.map(Arr.filter(read, isFreeWord), wordOf)
  const includes = Arr.map(Arr.filter(read, isIncludeValue), wordOf)
  const follows = Arr.filter(free, isFollowFlag)
  return Option.isSome(Arr.get(follows, 1))
    ? failed(`${followFlag} is given twice`)
    : commandOf(Arr.filter(free, isOperand), includes, follows)
}

/** The command once the task file is found among `operands`. */
const commandOf = (
  operands: ReadonlyArray<string>,
  includes: ReadonlyArray<string>,
  follows: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Result.map(
    taskFileAmong(operands),
    (taskFile) =>
      new RunTaskReview({
        taskFile,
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
  Option.match(Option.filter(Arr.head(operands), isNotFlag), {
    onNone: () =>
      Arr.isReadonlyArrayEmpty(operands)
        ? failed("task review needs a task file")
        : unknownArguments(operands),
    onSome: (taskFile) =>
      Arr.isReadonlyArrayEmpty(Arr.drop(operands, 1))
        ? Result.succeed(taskFile)
        : unknownArguments(operands),
  })

/** A usage error naming `words`. */
const unknownArguments = (words: ReadonlyArray<string>) =>
  failed<string>(`unknown argument: ${Arr.join(words, " ")}`)

/** The word as given. */
const wordOf = (read: ReadWord) => read.word

/** Whether the word is an include's value. */
const isIncludeValue = (read: ReadWord) => read.isIncludeValue

/** Whether the word is a flag or an operand, not an include's value. */
const isFreeWord = (read: ReadWord) => !read.isIncludeValue

/** Whether the word is `--follow`. */
const isFollowFlag = (word: string) => word === followFlag

/** Whether the word is neither `--follow` nor `--include`. */
const isOperand = (word: string) => word !== followFlag && word !== includeFlag

/** Whether the word does not start with `--`. */
const isNotFlag = (word: string) => !String.startsWith(flagPrefix)(word)
