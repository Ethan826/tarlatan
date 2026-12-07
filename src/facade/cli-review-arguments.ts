// The parser of `review [--client claude|codex] [--scope whole|since-last]
// [--reason <text>] [--waive] [--attest] [--follow]` (client selection
// design, "Launch"; dogfood-23 owner ruling 4). Each flag at most once, in
// any order. `--client` decodes as Domain's client, `--scope` as a review
// scope and `--reason` as a `ChangeNote` (one line, not blank, at most 500
// code points), so an unknown client or scope, an empty reason and a
// reason with a line break are usage errors. A flag word where a value is
// expected (`--client --attest`) is a missing value, not a value. Whether
// the flags depart from the schedule is the rules' to decide, not the
// parser's.
import { Array as Arr, Option, Record, Result, type Schema } from "effect"
import { ChangeNote } from "../domain/change-events.ts"
import { Client } from "../domain/clients.ts"
import { ReviewScope } from "../domain/review-scope.ts"
import { Review } from "../domain/session.ts"
import { type CliCommand, RunReview } from "./cli-commands.ts"
import {
  decodedFlag,
  failed,
  type Flags,
  flagsOf,
  followFlag,
  type UsageError,
} from "./cli-flags.ts"

/** The flags `review` takes with a value. */
const reviewValued: ReadonlyArray<string> = ["--client", "--scope", "--reason"]

/** The switches `review` takes. */
const reviewSwitches: ReadonlyArray<string> = [
  "--waive",
  "--attest",
  followFlag,
]

/** Every flag word of `review`, none of which is ever a value. */
const reviewWords = [...reviewValued, ...reviewSwitches]

/** `review`'s words after the command, read as its command. */
export const reviewOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Result.flatMap(
    flagsOf(rest, { valued: reviewValued, switches: reviewSwitches }),
    runReviewOf,
  )

/** The command once the flags are read. */
const runReviewOf = (flags: Flags): Result.Result<CliCommand, UsageError> =>
  Result.flatMap(noFlagAsValue(flags), () =>
    Result.map(
      Result.all({
        client: optionalValue(flags, "--client", Client),
        scope: optionalValue(flags, "--scope", ReviewScope),
        reason: optionalValue(flags, "--reason", ChangeNote),
      }),
      (choice) =>
        new RunReview({
          waive: Arr.contains(flags.switches, "--waive"),
          attest: Arr.contains(flags.switches, "--attest"),
          follow: Arr.contains(flags.switches, followFlag),
          command: new Review(choice),
        }),
    ),
  )

/** Refuses a valued flag whose value is one of `review`'s flag words. */
const noFlagAsValue = (flags: Flags): Result.Result<void, UsageError> =>
  Option.match(
    Arr.findFirst(Record.toEntries(flags.values), ([, value]) =>
      Arr.contains(reviewWords, value),
    ),
    {
      onNone: () => Result.void,
      onSome: ([flag, value]) => failed(`${flag} needs a value, not ${value}`),
    },
  )

/** A valued flag decoded by `schema`, none when it was not given. */
const optionalValue = <A>(
  flags: Flags,
  flag: string,
  schema: Schema.Decoder<A>,
): Result.Result<Option.Option<A>, UsageError> =>
  Option.match(Record.get(flags.values, flag), {
    onNone: () => Result.succeed(Option.none<A>()),
    onSome: (value) =>
      Result.map(decodedFlag(flag, schema, value), Option.some),
  })
