// The parser of `tl change --by owner|coordinator --note <reason>`
// (dogfood-22 owner ruling 9). Each flag exactly once; a missing, repeated
// or unknown flag (`--follow` included), another `--by` value or a
// positional word is a usage error. The note is decoded as Domain's
// `ChangeNote` and kept as given, surrounding spaces included.
import { Array as Arr, Option, Result, pipe } from "effect"
import { ChangeAuthor, ChangeNote } from "../domain/change-events.ts"
import { type CliCommand, RecordChange } from "./cli-commands.ts"
import {
  type CommandParser,
  type Flags,
  decoded,
  failed,
  flagsOf,
  followFlag,
  required,
  type UsageError,
} from "./cli-flags.ts"

/** The flags `change` takes, each with a value. */
const changeFlags: ReadonlyArray<string> = ["--by", "--note"]

/** The parser of `change`, by its leading word. */
export const changeParsers: ReadonlyArray<CommandParser> = [
  [
    ["change"],
    (rest) =>
      pipe(
        noFlagAsValue(rest),
        Result.flatMap(() =>
          flagsOf(rest, { valued: changeFlags, switches: Arr.empty() }),
        ),
        Result.flatMap(changeOf),
      ),
  ],
]

/**
 * Refuses a flag word where `--by` or `--note` expects its value (F1 of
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

/** A word that is a flag `change` would read: `--by`, `--note`, `--follow`. */
const isFlagWord = (word: string) => Arr.contains(flagWords, word)

/** `change`: `--by` one of the authors, `--note` a change's note. */
const changeOf = (flags: Flags): Result.Result<CliCommand, UsageError> =>
  Result.flatMap(byOf(flags), (by) =>
    Result.map(noteOf(flags), (note) => new RecordChange({ by, note })),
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
