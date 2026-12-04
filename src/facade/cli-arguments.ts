// The CLI's arguments (plans "Slice A1" and "Slice A2", facade):
// `--config <path>` first, then one command. Parsing converts words into
// a command (cli-commands.ts) and decides nothing else; each command
// maps to one Program call in cli.ts.
//
//   worktree create
//   session open --tranche <id> --task <path>
//   implement [--waive]
//   review [--waive] --attest
//   correct --findings <file> [--waive] --attest
//   reject [--note <text>]
//   status
//   next [--json]
//   step-ended <opId> --grant <grantId>
//   session close --abandoned|--interrupted|--unconverged [--note <text>]
//   session close --finished --attest [--note <text>]
//   ruling add --text <text> [--supersedes <rulingId>]
//   overrule [<reviewOpId>:]<findingId> --note <reason>
//   rounds grant <n> --note <reason>
//   retry --note <reason> --attest
//   back-up open|<opId> [--keep-count] --note <reason> --attest
//   task review <task file> [--include <file>]...
//   task status <task file> [--json]
//   task ruling add --task <task file> --text <text> [--supersedes <id>]
//     [--settles <opId>:<findingId>]...
//
// The texts of `ruling add`, `overrule`, `rounds grant`, `retry` and
// `back-up` are required and kept as given, line breaks included; one that
// is empty or only whitespace is a usage error (v0.2.0, dogfood-6b,
// dogfood-7, dogfood-8b, dogfood-8c). The count of `rounds grant` is
// decimal digits with no sign and no leading zero, a safe integer of at
// least 1; among the closes `--attest` goes only with `--finished`, and
// `retry` or `back-up` without it is a usage error. `--json` goes only with
// `next` (dogfood-14 owner ruling 5). `task ruling add` takes `--task` and
// `--text` once each, `--supersedes` at most once, as a task ruling id,
// and `--settles` any number of times, each `<opId>:<findingId>` split at
// its first `:` (dogfood-18 owner ruling 1); its text, like the others, is
// kept as given and may not be blank.
import { Array as Arr, Option, Record, Result, Schema, String } from "effect"
import { type FindingReference, findingReference } from "../domain/findings.ts"
import {
  GrantId,
  OpId,
  RulingId,
  TaskRulingId,
  TrancheId,
} from "../domain/ids.ts"
import {
  type SettledFinding,
  settledFindingOf,
} from "../domain/task-rulings.ts"
import {
  type BackUpTarget,
  BackUpToAttempt,
  BackUpToOpen,
  type CloseKind,
  CloseKinds,
  RoundCount,
} from "../domain/session.ts"
import { openTargetWord } from "../format/back-up-command.ts"
import {
  type CliCommand,
  CloseSession,
  CreateWorktree,
  EndStep,
  FinishSession,
  GrantRoundsCommand,
  OpenSession,
  OverruleFinding,
  RecordRuling,
  RecordTaskRuling,
  RejectHandoff,
  RunBackUp,
  RunCorrect,
  RunImplement,
  RunReview,
  RunRetry,
  RunTaskReview,
  ShowNext,
  ShowStatus,
  ShowTaskStatus,
} from "./cli-commands.ts"

export {
  type CliCommand,
  CloseSession,
  CreateWorktree,
  EndStep,
  FinishSession,
  GrantRoundsCommand,
  OpenSession,
  OverruleFinding,
  RecordRuling,
  RecordTaskRuling,
  RejectHandoff,
  RunBackUp,
  RunCorrect,
  RunImplement,
  RunReview,
  RunRetry,
  RunTaskReview,
  ShowNext,
  ShowStatus,
  ShowTaskStatus,
} from "./cli-commands.ts"

/** The words could not be read as a command; `message` says why. */
export class UsageError extends Schema.TaggedError<UsageError>()("UsageError", {
  message: Schema.String,
}) {}

/** A parsed invocation: the configuration file and the command. */
export interface Invocation {
  readonly configPath: string
  readonly command: CliCommand
}

/** The switches `session close` reads: one kind, and `--attest` for `--finished`. */
const closeSwitches = [
  "--abandoned",
  "--interrupted",
  "--unconverged",
  "--finished",
  "--attest",
]

/** The flags one command takes: those with a value and those without. */
interface FlagSpec {
  readonly valued: ReadonlyArray<string>
  readonly switches: ReadonlyArray<string>
}

/** The flags found so far, and a valued flag still waiting for its value. */
interface Flags {
  readonly values: Readonly<Record<string, string>>
  readonly switches: ReadonlyArray<string>
  readonly pending: Option.Option<string>
}

/** The `--config` flag, which must come first. */
const configFlag = "--config"
/** The prefix every flag has. */
const flagPrefix = "--"
/** How many words `--config <path>` takes. */
const configWords = 2

/**
 * The usage text printed with every usage error: the commands, then the
 * owner's rule for a launch that does not return after its client
 * exited (owner ruling on L01, 2026-11-20).
 */
export const usage =
  "usage: tarlatan --config <path> (worktree create | session open --tranche <id> --task <path> | " +
  "implement [--waive] | review [--waive] --attest | correct --findings <file> [--waive] --attest | " +
  "reject [--note <text>] | status | next [--json] | step-ended <opId> --grant <grantId> | " +
  "session close --abandoned|--interrupted|--unconverged [--note <text>] | " +
  "session close --finished --attest [--note <text>] | " +
  "ruling add --text <text> [--supersedes <rulingId>] | overrule [<reviewOpId>:]<findingId> --note <reason> | " +
  "rounds grant <n> --note <reason> | retry --note <reason> --attest | " +
  "back-up open|<opId> [--keep-count] --note <reason> --attest | " +
  "task review <task file> [--include <file>]... | task status <task file> [--json] | " +
  "task ruling add --task <task file> --text <text> [--supersedes <rulingId>] [--settles <opId>:<findingId>]...)\n" +
  "A launch waits until its client's output closes, and tarlatan never signals a client. If a launch does " +
  "not return after its client exited, a process the client started still holds its output: interrupt " +
  "tarlatan, then run status, step-ended <opId> --grant <grantId>, then session close --interrupted."

/** Reads `argv` (the words after the program) as an invocation, or says why not. */
export const parseArguments = (
  argv: ReadonlyArray<string>,
): Result.Result<Invocation, UsageError> =>
  Option.match(
    Option.filter(Arr.get(argv, 1), () =>
      Option.contains(Arr.head(argv), configFlag),
    ),
    {
      onNone: () => failed(`${configFlag} <path> must come first`),
      onSome: (configPath) =>
        Result.map(commandOf(Arr.drop(argv, configWords)), (command) => ({
          configPath,
          command,
        })),
    },
  )

/** A command's leading words and the parser of what follows them. */
type CommandParser = readonly [
  ReadonlyArray<string>,
  (rest: ReadonlyArray<string>) => Result.Result<CliCommand, UsageError>,
]

/** The parsers of the commands, by their leading words. */
const commands: ReadonlyArray<CommandParser> = [
  [
    ["worktree", "create"],
    (rest) => withNoArguments(rest, new CreateWorktree()),
  ],
  [
    ["session", "open"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, { valued: ["--tranche", "--task"], switches: [] }),
        openOf,
      ),
  ],
  [
    ["session", "close"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, { valued: ["--note"], switches: closeSwitches }),
        closeOf,
      ),
  ],
  [
    ["implement"],
    (rest) =>
      Result.map(
        flagsOf(rest, { valued: [], switches: ["--waive"] }),
        implementOf,
      ),
  ],
  [
    ["review"],
    (rest) =>
      Result.map(
        flagsOf(rest, { valued: [], switches: ["--waive", "--attest"] }),
        reviewOf,
      ),
  ],
  [
    ["correct"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, {
          valued: ["--findings"],
          switches: ["--waive", "--attest"],
        }),
        correctOf,
      ),
  ],
  [
    ["reject"],
    (rest) =>
      Result.map(flagsOf(rest, { valued: ["--note"], switches: [] }), rejectOf),
  ],
  [["status"], (rest) => withNoArguments(rest, new ShowStatus())],
  [
    ["next"],
    (rest) =>
      Result.map(flagsOf(rest, { valued: [], switches: ["--json"] }), nextOf),
  ],
  [["step-ended"], (rest) => stepEndedOf(rest)],
  [
    ["ruling", "add"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, { valued: ["--text", "--supersedes"], switches: [] }),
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
  [["task", "review"], (rest) => taskReviewOf(rest)],
  [["task", "status"], (rest) => taskStatusOf(rest)],
  [["task", "ruling", "add"], (rest) => taskRulingOf(rest)],
]

/** The command the words name, parsed with its own flags. */
const commandOf = (
  words: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Option.match(
    Arr.findFirst(commands, ([leading]: CommandParser) =>
      startsWith(words, leading),
    ),
    {
      onNone: () => failed(`unknown command: ${Arr.join(words, " ")}`),
      onSome: ([leading, parse]) => parse(Arr.drop(words, Arr.length(leading))),
    },
  )

/** Whether `words` begins with `leading`. */
const startsWith = (
  words: ReadonlyArray<string>,
  leading: ReadonlyArray<string>,
) =>
  Arr.every(leading, (word, index) =>
    Option.contains(Arr.get(words, index), word),
  )

/** `command` when nothing follows it. */
const withNoArguments = (rest: ReadonlyArray<string>, command: CliCommand) =>
  Arr.isReadonlyArrayEmpty(rest)
    ? Result.succeed(command)
    : failed(`unexpected arguments: ${Arr.join(rest, " ")}`)

/** No flag found yet. */
const noFlags: Result.Result<Flags, UsageError> = Result.succeed({
  values: {},
  switches: [],
  pending: Option.none(),
})

/** Reads the flags in `args` by `spec`: each at most once, each valued flag with its value. */
const flagsOf = (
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

/** Records `value` for the pending flag `flag`. */
const valueGiven = (flags: Flags, flag: string, value: string): Flags => ({
  ...flags,
  values: Record.set(flags.values, flag, value),
  pending: Option.none(),
})

/** `session open`: both flags are required. */
const openOf = (flags: Flags) =>
  Result.flatMap(required(flags, "--tranche"), (tranche) =>
    Result.flatMap(required(flags, "--task"), (taskFile) =>
      Result.map(
        decoded(TrancheId, tranche),
        (id) => new OpenSession({ tranche: id, taskFile }),
      ),
    ),
  )

/** `session close`: exactly one kind; `--attest` only with `--finished`. */
const closeOf = (flags: Flags) =>
  Arr.match(
    Arr.filter(flags.switches, (word) => word !== "--attest"),
    {
      onEmpty: () =>
        failed(
          "session close needs --abandoned, --interrupted, --unconverged or --finished",
        ),
      onNonEmpty: (kinds) =>
        Arr.length(kinds) > 1
          ? failed(
              "session close takes one of --abandoned, --interrupted, --unconverged and --finished",
            )
          : closeKindOf(
              Arr.headNonEmpty(kinds),
              noteOf(flags),
              Arr.contains(flags.switches, "--attest"),
            ),
    },
  )

/**
 * The owner's exits by their kind flags: the closes that run over
 * `exitProduction` (see cli.ts). `--finished` is not one of them.
 */
const exitKinds: Readonly<Record<string, CloseKind>> = {
  "--abandoned": CloseKinds.Abandoned,
  "--interrupted": CloseKinds.Interrupted,
  "--unconverged": CloseKinds.Unconverged,
}

/** The close command for one kind flag, with the note and whether `--attest` was given. */
const closeKindOf = (
  kind: string,
  note: string,
  attest: boolean,
): Result.Result<CliCommand, UsageError> => {
  if (kind === "--finished")
    return Result.succeed(new FinishSession({ note, attest }))
  if (attest) return failed("--attest goes only with session close --finished")
  return Option.match(Record.get(exitKinds, kind), {
    onNone: () => failed(`unknown argument: ${kind}`),
    onSome: (how) => Result.succeed(new CloseSession({ how, note })),
  })
}

/** The `--note` given, or an empty note. */
const noteOf = (flags: Flags) =>
  Option.getOrElse(Record.get(flags.values, "--note"), () => "")

/** `review`: `--waive` and `--attest`, each optional. */
const reviewOf = (flags: Flags) =>
  new RunReview({
    waive: Arr.contains(flags.switches, "--waive"),
    attest: Arr.contains(flags.switches, "--attest"),
  })

/** `correct`: `--findings` is required; `--waive` and `--attest` are optional. */
const correctOf = (flags: Flags) =>
  Result.map(
    required(flags, "--findings"),
    (findingsFile) =>
      new RunCorrect({
        findingsFile,
        waive: Arr.contains(flags.switches, "--waive"),
        attest: Arr.contains(flags.switches, "--attest"),
      }),
  )

/** `reject`: an optional note. */
const rejectOf = (flags: Flags) => new RejectHandoff({ note: noteOf(flags) })

/** `implement`: `--waive` or nothing. */
const implementOf = (flags: Flags) =>
  new RunImplement({ waive: Arr.contains(flags.switches, "--waive") })

/** `step-ended <opId> --grant <grantId>`: the operation first, then the grant. */
const stepEndedOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Option.match(
    Option.filter(
      Arr.head(rest),
      (word) => !String.startsWith(flagPrefix)(word),
    ),
    {
      onNone: () => failed("step-ended needs an operation id"),
      onSome: (opId) =>
        Result.flatMap(
          flagsOf(Arr.drop(rest, 1), { valued: ["--grant"], switches: [] }),
          (flags) =>
            Result.flatMap(required(flags, "--grant"), (grantId) =>
              endStepOf(opId, grantId),
            ),
        ),
    },
  )

/** `step-ended`'s command once both identifiers decode. */
const endStepOf = (opId: string, grantId: string) =>
  Result.flatMap(decoded(OpId, opId), (op) =>
    Result.map(
      decoded(GrantId, grantId),
      (grant) => new EndStep({ opId: op, grantId: grant }),
    ),
  )

/** `ruling add`: `--text` is required and non-blank; `--supersedes`, if given, is a ruling id. */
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

/** `next`: `--json` or nothing. */
const nextOf = (flags: Flags) =>
  new ShowNext({ json: Arr.contains(flags.switches, "--json") })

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
          flagsOf(Arr.drop(rest, 1), { valued: ["--note"], switches: [] }),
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
 * A count of rounds as the owner writes it: decimal digits with no sign,
 * no leading zero and no fraction, read as a safe integer of at least 1.
 * `02`, `+2`, `2.0` and a number past the safe range are refused.
 */
const RoundCountWord = Schema.String.check(
  Schema.isPattern(/^[1-9][0-9]*$/),
).pipe(Schema.decodeTo(Schema.NumberFromString), Schema.decodeTo(RoundCount))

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
          flagsOf(Arr.drop(rest, 1), { valued: ["--note"], switches: [] }),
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

/** The target `word` names: the open for {@link openTargetWord}, otherwise an operation id, decoded. */
const backUpTargetOf = (
  word: string,
): Result.Result<BackUpTarget, UsageError> =>
  word === openTargetWord
    ? Result.succeed(new BackUpToOpen())
    : Result.map(decoded(OpId, word), (opId) => new BackUpToAttempt({ opId }))

/** `back-up`'s command once its target decoded: the note is required and `--attest` too. */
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

/** The flag `task review` repeats, once per include file. */
const includeFlag = "--include"

/** How many words one `--include <file>` takes. */
const includeWords = 2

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

/** One `--include <file>` pair: the file, or a usage error for anything else. */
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

/** The flags of `task ruling add` that take one value, each at most once. */
const taskRulingSingles = ["--task", "--text", "--supersedes"]

/** The flag of `task ruling add` that may repeat, once per settled finding. */
const settlesFlag = "--settles"

/** How many words one flag of `task ruling add` takes with its value. */
const flagWords = 2

/** `task ruling add`'s flags found so far: the single-valued ones and every `--settles` value, in order. */
interface TaskRulingFlags {
  readonly flags: Flags
  readonly settles: ReadonlyArray<string>
}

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

/** No flag of `task ruling add` found yet. */
const noTaskRulingFlags: Result.Result<TaskRulingFlags, UsageError> =
  Result.succeed({
    flags: { values: {}, switches: [], pending: Option.none() },
    settles: [],
  })

/** One flag of `task ruling add` with its value, or a usage error for an unknown flag or a missing value. */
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

/** The flags after one more pair: `--settles` appended, a single-valued flag refused when given twice. */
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

/** The task ruling `--supersedes` names, decoded, or none when it is not given. */
const taskSupersedesOf = (
  flags: Flags,
): Result.Result<Option.Option<TaskRulingId>, UsageError> =>
  Option.match(Record.get(flags.values, "--supersedes"), {
    onNone: () => Result.succeed(Option.none()),
    onSome: (value) => Result.map(decoded(TaskRulingId, value), Option.some),
  })

/** One `--settles` value read as `<opId>:<findingId>`, or a usage error naming it. */
const settledOf = (word: string): Result.Result<SettledFinding, UsageError> =>
  Option.match(settledFindingOf(word), {
    onNone: () =>
      failed(`${settlesFlag} needs <opId>:<findingId>, not ${word}`),
    onSome: (settled) => Result.succeed(settled),
  })

/** The count `word` gives, or a usage error naming the word. */
const roundCountOf = (word: string): Result.Result<number, UsageError> =>
  Result.mapError(
    Schema.decodeUnknownResult(RoundCountWord)(word),
    () =>
      new UsageError({
        message: `rounds grant needs a whole number of at least 1, not ${word}`,
      }),
  )

/**
 * The value of a required text flag, kept as given; one that is empty or
 * only whitespace is a usage error.
 */
const requiredText = (flags: Flags, flag: string) =>
  Result.flatMap(required(flags, flag), (value) =>
    String.isEmpty(String.trim(value))
      ? failed<string>(`${flag} must not be empty`)
      : Result.succeed(value),
  )

/** The value of a required flag. */
const required = (flags: Flags, flag: string) =>
  Option.match(Record.get(flags.values, flag), {
    onNone: () => failed<string>(`${flag} is required`),
    onSome: (value) => Result.succeed(value),
  })

/** Decodes an identifier, so one that is not a slug is refused. */
const decoded = <A>(
  schema: Schema.Decoder<A>,
  value: string,
): Result.Result<A, UsageError> =>
  Result.mapError(
    Schema.decodeUnknownResult(schema)(value),
    (error) => new UsageError({ message: error.message }),
  )

/** A usage error with `message`. */
const failed = <A = never>(message: string): Result.Result<A, UsageError> =>
  Result.fail(new UsageError({ message }))
