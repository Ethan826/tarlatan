// The parsers of the task commands: `task review`, `task status` and
// `task ruling add`. They read file words and repeated flags the session
// commands do not, so they stand apart.
import { Array as Arr, Option, Record, Result, String } from "effect"
import { TaskRulingId } from "../domain/ids.ts"
import {
  type SettledFinding,
  settledFindingOf,
} from "../domain/task-rulings.ts"
import {
  type CliCommand,
  RecordTaskRuling,
  RunTaskReview,
  ShowTaskStatus,
} from "./cli-commands.ts"
import {
  type CommandParser,
  type Flags,
  decoded,
  failed,
  flagPrefix,
  flagsOf,
  required,
  requiredText,
  valueGiven,
  UsageError,
} from "./cli-flags.ts"

/**
 * `task ruling add`'s flags found so far: the single-valued ones and every
 * `--settles` value, in order.
 */
interface TaskRulingFlags {
  readonly flags: Flags
  readonly settles: ReadonlyArray<string>
}

/** The parsers of `task review`, `task status` and `task ruling add`. */
export const taskParsers: ReadonlyArray<CommandParser> = [
  [["task", "review"], (rest) => taskReviewOf(rest)],
  [["task", "status"], (rest) => taskStatusOf(rest)],
  [["task", "ruling", "add"], (rest) => taskRulingOf(rest)],
]

/** The flag `task review` repeats, once per include file. */
const includeFlag = "--include"

/** How many words one `--include <file>` takes. */
const includeWords = 2

/** The flags of `task ruling add` that take one value, each at most once. */
const taskRulingSingles = ["--task", "--text", "--supersedes"]

/** The flag of `task ruling add` that may repeat, once per settled finding. */
const settlesFlag = "--settles"

/** How many words one flag of `task ruling add` takes with its value. */
const flagWords = 2

/** No flag of `task ruling add` found yet. */
const noTaskRulingFlags: Result.Result<TaskRulingFlags, UsageError> =
  Result.succeed({
    flags: { values: {}, switches: [], pending: Option.none() },
    settles: [],
  })

/**
 * `task review <task file> [--include <file>]...` (dogfood-17, review I5):
 * the first word is the task file, any word not starting with `--`; then
 * any number of `--include <file>` pairs, in order. Any other word, or
 * `--include` with no file after it, is a usage error.
 */
const taskReviewOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Option.match(
    Option.filter(
      Arr.head(rest),
      (word) => !String.startsWith(flagPrefix)(word),
    ),
    {
      onNone: () => failed("task review needs a task file"),
      onSome: (taskFile) =>
        Result.map(
          Result.all(
            Arr.map(Arr.chunksOf(Arr.drop(rest, 1), includeWords), includeOf),
          ),
          (includes) => new RunTaskReview({ taskFile, includes }),
        ),
    },
  )

/**
 * One `--include <file>` pair: the file, or a usage error for anything else.
 */
const includeOf = (
  pair: ReadonlyArray<string>,
): Result.Result<string, UsageError> =>
  Option.match(
    Option.filter(Arr.get(pair, 1), () =>
      Option.contains(Arr.head(pair), includeFlag),
    ),
    {
      onNone: () =>
        Option.contains(Arr.head(pair), includeFlag)
          ? failed(`${includeFlag} needs a value`)
          : failed(`unknown argument: ${Arr.join(pair, " ")}`),
      onSome: (file) => Result.succeed(file),
    },
  )

/**
 * `task status <task file> [--json]` (dogfood-17 owner ruling 5): the
 * first word is the task file, any word not starting with `--`; then
 * `--json` or nothing.
 */
const taskStatusOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Option.match(
    Option.filter(
      Arr.head(rest),
      (word) => !String.startsWith(flagPrefix)(word),
    ),
    {
      onNone: () => failed("task status needs a task file"),
      onSome: (taskFile) =>
        Result.map(
          flagsOf(Arr.drop(rest, 1), { valued: [], switches: ["--json"] }),
          (flags) =>
            new ShowTaskStatus({
              taskFile,
              json: Arr.contains(flags.switches, "--json"),
            }),
        ),
    },
  )

/**
 * `task ruling add --task <task file> --text <text> [--supersedes <id>]
 * [--settles <opId>:<findingId>]...` (dogfood-18 owner ruling 1): flags
 * with their values, in any order; `--task` is required, `--text` is
 * required and not blank, `--supersedes` is a task ruling id, and each of
 * these is given at most once; `--settles` may repeat, each value read by
 * `settledFindingOf`. Anything else is a usage error.
 */
const taskRulingOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Result.flatMap(
    Result.flatMap(
      Result.all(Arr.map(Arr.chunksOf(rest, flagWords), taskRulingPair)),
      (pairs) => Arr.reduce(pairs, noTaskRulingFlags, withTaskRulingPair),
    ),
    taskRulingFrom,
  )

/**
 * One flag of `task ruling add` with its value, or a usage error for an unknown
 * flag or a missing value.
 */
const taskRulingPair = (
  pair: ReadonlyArray<string>,
): Result.Result<readonly [string, string], UsageError> =>
  Option.match(Arr.head(pair), {
    onNone: () => failed("task ruling add needs --task and --text"),
    onSome: (flag) =>
      Arr.contains([...taskRulingSingles, settlesFlag], flag)
        ? Option.match(Arr.get(pair, 1), {
            onNone: () => failed(`${flag} needs a value`),
            onSome: (value) => Result.succeed([flag, value] as const),
          })
        : failed(`unknown argument: ${flag}`),
  })

/**
 * The flags after one more pair: `--settles` appended, a single-valued flag
 * refused when given twice.
 */
const withTaskRulingPair = (
  found: Result.Result<TaskRulingFlags, UsageError>,
  [flag, value]: readonly [string, string],
): Result.Result<TaskRulingFlags, UsageError> =>
  Result.flatMap(found, (current) =>
    flag === settlesFlag
      ? Result.succeed({
          ...current,
          settles: Arr.append(current.settles, value),
        })
      : Record.has(current.flags.values, flag)
        ? failed(`${flag} is given twice`)
        : Result.succeed({
            ...current,
            flags: valueGiven(current.flags, flag, value),
          }),
  )

/** `task ruling add`'s command once its flags are read. */
const taskRulingFrom = (
  found: TaskRulingFlags,
): Result.Result<CliCommand, UsageError> =>
  Result.map(
    Result.all({
      taskFile: required(found.flags, "--task"),
      text: requiredText(found.flags, "--text"),
      supersedes: taskSupersedesOf(found.flags),
      settles: Result.all(Arr.map(found.settles, settledOf)),
    }),
    (fields) => new RecordTaskRuling(fields),
  )

/**
 * The task ruling `--supersedes` names, decoded, or none when it is not given.
 */
const taskSupersedesOf = (
  flags: Flags,
): Result.Result<Option.Option<TaskRulingId>, UsageError> =>
  Option.match(Record.get(flags.values, "--supersedes"), {
    onNone: () => Result.succeed(Option.none()),
    onSome: (value) => Result.map(decoded(TaskRulingId, value), Option.some),
  })

/**
 * One `--settles` value read as `<opId>:<findingId>`, or a usage error naming
 * it.
 */
const settledOf = (word: string): Result.Result<SettledFinding, UsageError> =>
  Option.match(settledFindingOf(word), {
    onNone: () =>
      failed(`${settlesFlag} needs <opId>:<findingId>, not ${word}`),
    onSome: (settled) => Result.succeed(settled),
  })
