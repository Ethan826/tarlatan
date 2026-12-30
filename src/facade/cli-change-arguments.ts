// The parser of `tl change --by owner|coordinator --note <reason>
// [--settles <opId>:<findingId>]... [--evidence <text>]` (dogfood-22 owner
// ruling 9; dogfood-56 ruling 6). `--by`, `--note` and `--evidence` at most
// once each, `--by` and `--note` required; `--settles` may repeat, as it
// does for `task ruling add`. A missing, repeated or unknown flag
// (`--follow` included), another `--by` value or a positional word is a
// usage error; so are `--settles` without `--evidence`, `--evidence`
// without `--settles`, a bare or malformed id, and one id given twice. The
// note and the evidence are decoded as Domain's `ChangeNote` and kept as
// given, surrounding spaces included.
import { Array as Arr, Option, Record, Result, pipe } from "effect"
import { ChangeAuthor, ChangeNote } from "../domain/change-events.ts"
import {
  type SettledFinding,
  settledFindingOf,
} from "../domain/task-rulings.ts"
import { type CliCommand, RecordChange } from "./cli-commands.ts"
import {
  type CommandParser,
  type FlagSpec,
  type Flags,
  decoded,
  failed,
  flagsOf,
  followFlag,
  required,
  type UsageError,
} from "./cli-flags.ts"

/** The flag that may repeat, once per settled finding. */
const settlesFlag = "--settles"

/** The flag of the evidence every settled finding shares. */
const evidenceFlag = "--evidence"

/** The flags `change` takes, each with a value. */
const changeFlags: ReadonlyArray<string> = [
  "--by",
  "--note",
  settlesFlag,
  evidenceFlag,
]

/** The flags read by the flag reader, each at most once. */
const singleFlags: ReadonlyArray<string> = ["--by", "--note", evidenceFlag]

/** How many words one flag of `change` takes with its value. */
const pairWords = 2

/** The words of `change` split into its `--settles` values and the rest. */
interface SplitWords {
  readonly settles: ReadonlyArray<string>
  readonly rest: ReadonlyArray<string>
}

/** The parser of `change`, by its leading word. */
export const changeParsers: ReadonlyArray<CommandParser> = [
  [
    ["change"],
    (rest) =>
      pipe(
        noFlagAsValue(rest),
        Result.flatMap(() => splitWords(rest)),
        Result.flatMap(changeFrom),
      ),
  ],
]

/** The flags the flag reader takes: those but `--settles`, each valued. */
const singleSpec: FlagSpec = { valued: singleFlags, switches: Arr.empty() }

/** `change` from its words once the `--settles` values are split off. */
const changeFrom = (split: SplitWords): Result.Result<CliCommand, UsageError> =>
  Result.flatMap(flagsOf(split.rest, singleSpec), (flags) =>
    changeOf(flags, split.settles),
  )

/**
 * Refuses a flag word where a flag of `change` expects its value (F1 of
 * review mxbo0bws-gnuxa2): `--note --follow` or `--note --note` is a
 * missing value, not a note. A flag word is one of `change`'s own flags or
 * `--follow`, the flag ruling 9 names; any other word is a value, so a
 * note that begins with `--`, such as `--fix` or `--fix the heading`, is a
 * note (F3 of review mxbokj7h-fa2gsv, F2 of review mxbvqw33-4dt0dy).
 */
const noFlagAsValue = (
  rest: ReadonlyArray<string>,
): Result.Result<void, UsageError> =>
  Option.match(Arr.findFirst(Arr.zip(rest, Arr.drop(rest, 1)), flagAsValue), {
    onNone: () => Result.void,
    onSome: ([flag, word]) => failed(`${flag} needs a value, not ${word}`),
  })

/** A valued flag of `change` followed by a word that is itself a flag. */
const flagAsValue = ([flag, word]: readonly [string, string]) =>
  Arr.contains(changeFlags, flag) && isFlagWord(word)

/** The words read as flags, never as a value: `change`'s and `--follow`. */
const flagWords: ReadonlyArray<string> = [...changeFlags, followFlag]

/** A word that is a flag `change` would read, or `--follow`. */
const isFlagWord = (word: string) => Arr.contains(flagWords, word)

/**
 * The words split into each `--settles` value, in order, and the other
 * words as given, for the flag reader. Every flag of `change` takes a
 * value, so the words are read in pairs, as `task ruling add` reads its
 * own; a `--settles` with no value is a usage error, and a pair that is
 * not one is left to the flag reader, which refuses it as before.
 */
const splitWords = (
  rest: ReadonlyArray<string>,
): Result.Result<SplitWords, UsageError> =>
  Arr.reduce(Arr.chunksOf(rest, pairWords), noSplit, (found, pair) =>
    Result.flatMap(found, (split) => withPair(split, pair)),
  )

/** No word read yet. */
const noSplit: Result.Result<SplitWords, UsageError> = Result.succeed({
  settles: Arr.empty(),
  rest: Arr.empty(),
})

/** The split after one more pair of words. */
const withPair = (
  split: SplitWords,
  pair: ReadonlyArray<string>,
): Result.Result<SplitWords, UsageError> =>
  Option.contains(Arr.head(pair), settlesFlag)
    ? Option.match(Arr.get(pair, 1), {
        onNone: () => failed(`${settlesFlag} needs a value`),
        onSome: (value) =>
          Result.succeed({
            ...split,
            settles: Arr.append(split.settles, value),
          }),
      })
    : Result.succeed({ ...split, rest: Arr.appendAll(split.rest, pair) })

/**
 * `change`: `--by` one of the authors, `--note` a change's note, each
 * `--settles` value a qualified id, none twice, and `--evidence` a change's
 * note, given exactly when a finding is.
 */
const changeOf = (
  flags: Flags,
  settles: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Result.map(
    Result.all({
      by: byOf(flags),
      note: noteOf(flags),
      settles: settledOf(settles),
      evidence: evidenceOf(flags, settles),
    }),
    (fields) => new RecordChange(fields),
  )

/** `--by`, required, decoded as a change's author. */
const byOf = (flags: Flags) =>
  Result.flatMap(required(flags, "--by"), (value) =>
    decoded(ChangeAuthor, value),
  )

/** `--note`, required, decoded as a change's note. */
const noteOf = (flags: Flags) =>
  Result.flatMap(required(flags, "--note"), (value) =>
    decoded(ChangeNote, value),
  )

/**
 * Each `--settles` value read as `<opId>:<findingId>`, in order; a bare or
 * malformed id, or one given twice, is a usage error naming it.
 */
const settledOf = (
  words: ReadonlyArray<string>,
): Result.Result<ReadonlyArray<SettledFinding>, UsageError> =>
  Option.match(
    Arr.findFirst(words, (word, index) =>
      Arr.contains(Arr.take(words, index), word),
    ),
    {
      onSome: (word) => failed(`${settlesFlag} names ${word} twice`),
      onNone: () => Result.all(Arr.map(words, settledFinding)),
    },
  )

/** One `--settles` value read as `<opId>:<findingId>`. */
const settledFinding = (
  word: string,
): Result.Result<SettledFinding, UsageError> =>
  Option.match(settledFindingOf(word), {
    onNone: () =>
      failed(`${settlesFlag} needs <opId>:<findingId>, not ${word}`),
    onSome: (settled) => Result.succeed(settled),
  })

/**
 * `--evidence`, decoded as a change's note, required with `--settles` and
 * refused without it.
 */
const evidenceOf = (
  flags: Flags,
  settles: ReadonlyArray<string>,
): Result.Result<Option.Option<ChangeNote>, UsageError> =>
  Option.match(Record.get(flags.values, evidenceFlag), {
    onNone: () =>
      Arr.isReadonlyArrayEmpty(settles)
        ? Result.succeed(Option.none())
        : failed(`${settlesFlag} needs ${evidenceFlag}`),
    onSome: (value) =>
      Arr.isReadonlyArrayEmpty(settles)
        ? failed(`${evidenceFlag} needs ${settlesFlag}`)
        : Result.map(decoded(ChangeNote, value), Option.some),
  })
