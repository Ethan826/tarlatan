// The parsers of the owner's commands: `ruling add`, `overrule`,
// `rounds grant`, `retry` and `back-up`. Each reads required, non-blank
// text kept as given, so they stand apart from the step and task commands.
import { Array as Arr, Option, Record, Result, Schema, String } from "effect"
import { type FindingReference, findingReference } from "../domain/findings.ts"
import { OpId, RulingId } from "../domain/ids.ts"
import {
  type BackUpTarget,
  BackUpToAttempt,
  BackUpToOpen,
  RoundCount,
} from "../domain/session-commands.ts"
import { openTargetWord } from "../format/back-up-command.ts"
import {
  type CliCommand,
  GrantRoundsCommand,
  OverruleFinding,
  RecordRuling,
  RunBackUp,
  RunRetry,
} from "./cli-commands.ts"
import {
  type CommandParser,
  type Flags,
  decoded,
  failed,
  flagPrefix,
  flagsOf,
  requiredText,
  UsageError,
} from "./cli-flags.ts"

/** The parsers of the owner's commands, by their leading words. */
export const rulingParsers: ReadonlyArray<CommandParser> = [
  [
    ["ruling", "add"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, {
          valued: ["--text", "--supersedes"],
          switches: Arr.empty(),
        }),
        rulingOf,
      ),
  ],
  [["overrule"], (rest) => overruleOf(rest)],
  [["rounds", "grant"], (rest) => roundsGrantOf(rest)],
  [
    ["retry"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, { valued: ["--note"], switches: ["--attest"] }),
        retryOf,
      ),
  ],
  [["back-up"], (rest) => backUpOf(rest)],
]

/**
 * A count of rounds as the owner writes it: decimal digits with no sign,
 * no leading zero and no fraction, read as a safe integer of at least 1.
 * `02`, `+2`, `2.0` and a number past the safe range are refused.
 */
const RoundCountWord = Schema.String.check(
  Schema.isPattern(/^[1-9][0-9]*$/),
).pipe(Schema.decodeTo(Schema.NumberFromString), Schema.decodeTo(RoundCount))

/**
 * `ruling add`: `--text` is required and non-blank; `--supersedes`, if given,
 * is a ruling id.
 */
const rulingOf = (flags: Flags) =>
  Result.flatMap(requiredText(flags, "--text"), (text) =>
    Result.map(
      supersedesOf(flags),
      (supersedes) => new RecordRuling({ text, supersedes }),
    ),
  )

/** The ruling `--supersedes` names, decoded, or none when it is not given. */
const supersedesOf = (
  flags: Flags,
): Result.Result<Option.Option<RulingId>, UsageError> =>
  Option.match(Record.get(flags.values, "--supersedes"), {
    onNone: () => Result.succeed(Option.none()),
    onSome: (value) => Result.map(decoded(RulingId, value), Option.some),
  })

/**
 * `overrule [<reviewOpId>:]<findingId> --note <reason>`: the first word is
 * always the finding, any non-empty word, even one that starts with `--`
 * (as `Finding.id` allows), read by `findingReference` as qualified or
 * bare (dogfood-14 owner ruling 6); a qualified word with nothing after
 * its colon names no finding. Then the required, non-blank note.
 */
const overruleOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Option.match(
    Option.filter(Option.map(Arr.head(rest), findingReference), namesFinding),
    {
      onNone: () => failed("overrule needs a finding id"),
      onSome: ({ findingId, reviewOpId }) =>
        Result.flatMap(
          flagsOf(Arr.drop(rest, 1), {
            valued: ["--note"],
            switches: Arr.empty(),
          }),
          (flags) =>
            Result.map(
              requiredText(flags, "--note"),
              (note) => new OverruleFinding({ findingId, note, reviewOpId }),
            ),
        ),
    },
  )

/** Whether a finding reference names a finding: its finding id is not empty. */
const namesFinding = (reference: FindingReference) =>
  String.isNonEmpty(reference.findingId)

/**
 * `rounds grant <n> --note <reason>`: the first word is the count (see
 * {@link RoundCountWord}), then the required, non-blank note.
 */
const roundsGrantOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Option.match(Arr.head(rest), {
    onNone: () => failed("rounds grant needs a count"),
    onSome: (word) =>
      Result.flatMap(roundCountOf(word), (count) =>
        Result.flatMap(
          flagsOf(Arr.drop(rest, 1), {
            valued: ["--note"],
            switches: Arr.empty(),
          }),
          (flags) =>
            Result.map(
              requiredText(flags, "--note"),
              (note) => new GrantRoundsCommand({ count, note }),
            ),
        ),
      ),
  })

/**
 * `retry --note <reason> --attest`: the required, non-blank note, and
 * `--attest`, whose absence is a usage error (dogfood-8b owner ruling 7).
 */
const retryOf = (flags: Flags): Result.Result<CliCommand, UsageError> =>
  Result.flatMap(requiredText(flags, "--note"), (note) =>
    Arr.contains(flags.switches, "--attest")
      ? Result.succeed(new RunRetry({ note, attest: true }))
      : failed("retry needs --attest"),
  )

/**
 * `back-up <target> [--keep-count] --note <reason> --attest` (dogfood-8c
 * owner ruling 3): the first word is the target, `open` or an operation
 * id; a missing target, or a first word that starts with `--`, is a usage
 * error, as for `step-ended`. Then, in any order, the required, non-blank
 * note and the switches `--keep-count` and `--attest`.
 */
const backUpOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Option.match(
    Option.filter(
      Arr.head(rest),
      (word) => !String.startsWith(flagPrefix)(word),
    ),
    {
      onNone: () => failed("back-up needs a target: open or an operation id"),
      onSome: (word) =>
        Result.flatMap(backUpTargetOf(word), (target) =>
          Result.flatMap(backUpFlags(Arr.drop(rest, 1)), (flags) =>
            backUpWith(target, flags),
          ),
        ),
    },
  )

/** The flags `back-up` reads after its target. */
const backUpFlags = (args: ReadonlyArray<string>) =>
  flagsOf(args, { valued: ["--note"], switches: ["--keep-count", "--attest"] })

/**
 * The target `word` names: the open for {@link openTargetWord}, otherwise an
 * operation id, decoded.
 */
const backUpTargetOf = (
  word: string,
): Result.Result<BackUpTarget, UsageError> =>
  word === openTargetWord
    ? Result.succeed(new BackUpToOpen())
    : Result.map(decoded(OpId, word), (opId) => new BackUpToAttempt({ opId }))

/**
 * `back-up`'s command once its target decoded: the note is required and
 * `--attest` too.
 */
const backUpWith = (
  target: BackUpTarget,
  flags: Flags,
): Result.Result<CliCommand, UsageError> =>
  Result.flatMap(requiredText(flags, "--note"), (note) =>
    Arr.contains(flags.switches, "--attest")
      ? Result.succeed(
          new RunBackUp({
            target,
            keepCount: Arr.contains(flags.switches, "--keep-count"),
            note,
            attest: true,
          }),
        )
      : failed("back-up needs --attest"),
  )

/** The count `word` gives, or a usage error naming the word. */
const roundCountOf = (word: string): Result.Result<number, UsageError> =>
  Result.mapError(
    Schema.decodeUnknownResult(RoundCountWord)(word),
    () =>
      new UsageError({
        message: `rounds grant needs a whole number of at least 1, not ${word}`,
      }),
  )
