// The CLI's arguments (plans "Slice A1" and "Slice A2", facade):
// `--version` can stand alone. Other commands require `--config <path>`
// first, then one command. Parsing converts words into
// a command (cli-commands.ts) and decides nothing else; each command
// maps to one Program call in cli.ts.
//
//   worktree create
//   session open --tranche <id> --task <path>
//     [--implementer claude|codex] [--corrector claude|codex]
//     [--reviewer claude|codex]
//     [--first-reviewer claude|codex] [--between-reviewer claude|codex]
//     [--gate-reviewer claude|codex] [--between-scope whole|since-last]
//   implement [--client claude|codex] [--reason <text>] [--waive]
//     [--follow]
//   review [--client claude|codex] [--scope whole|since-last]
//     [--reason <text>] [--waive] --attest [--follow]
//   correct --findings <file> [--client claude|codex] [--reason <text>]
//     [--waive] --attest [--follow]
//   reject [--note <text>]
//   status
//   next [--json]
//   step-ended <opId> --grant <grantId>
//   session close --abandoned|--interrupted|--unconverged [--note <text>]
//   session close --finished --attest [--without-gate] [--note <text>]
//   ruling add --text <text> [--supersedes <rulingId>]
//   overrule [<reviewOpId>:]<findingId> --note <reason>
//   rounds grant <n> --note <reason>
//   retry --note <reason> --attest
//   back-up open|<opId> [--keep-count] --note <reason> --attest
//   task review [--client claude|codex] <task file>
//     [--include <file>]... [--follow]
//   task status <task file> [--json]
//   task ruling add --task <task file> --text <text> [--supersedes <id>]
//     [--settles <opId>:<findingId>]...
//   await [<opId>] [--timeout <seconds>]
//   change --by owner|coordinator --note <reason>
//     [--settles <reviewOpId>:<findingId>]... [--evidence <text>]
//   check [--again] [--follow]
//   check waive --note <reason>
//   account [--session <id>] [--to <commit id>] [--json]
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
// kept as given and may not be blank. `--follow` goes only with the four
// launches and `check` (dogfood-26), at most once and in any position;
// `check waive`'s `--note` decodes as a change's note; for `task review`
// the task file is still the first word that is no flag and no flag's value
// (dogfood-19 owner ruling 2). `review`'s `--client`, `--scope` and
// `--reason` decode as a client, a review scope and a change's note, and
// `--without-gate` goes only with `--finished`, with a `--note` that is a
// change's note (dogfood-23 owner rulings 4 and 7). `session open`'s policy
// flags decode as clients and a scope, Codex in an editing role and
// `--reviewer` with a reviewer flag of its own are usage errors, and
// `implement` and `correct` take `--client` and `--reason`; for these a
// flag followed by another flag word lacks its value (dogfood-24 owner
// rulings 4, 7 and 19).
import { Array as Arr, Option, Result, String } from "effect"
import { accountParsers } from "./cli-account-arguments.ts"
import { awaitParsers } from "./cli-await-arguments.ts"
import { changeParsers } from "./cli-change-arguments.ts"
import { checkParsers } from "./cli-check-arguments.ts"
import { type CliCommand } from "./cli-commands.ts"
import { type CommandParser, type UsageError, failed } from "./cli-flags.ts"
import { stepParsers } from "./cli-launch-arguments.ts"
import { rulingParsers } from "./cli-owner-arguments.ts"
import { lifecycleParsers, outcomeParsers } from "./cli-step-arguments.ts"
import { taskParsers } from "./cli-task-arguments.ts"

export {
  AwaitOperation,
  type CliCommand,
  CloseSession,
  CreateWorktree,
  EndStep,
  FinishSession,
  GrantRoundsCommand,
  OpenSession,
  OverruleFinding,
  RecordChange,
  RecordRuling,
  RecordTaskRuling,
  RejectHandoff,
  RunBackUp,
  RunCheckCommand,
  WaiveCheckCommand,
  RunCorrect,
  RunImplement,
  RunReview,
  RunRetry,
  RunTaskReview,
  ShowAccount,
  ShowNext,
  ShowStatus,
  ShowTaskStatus,
} from "./cli-commands.ts"

/** A parsed invocation: the configuration file and the command. */
export interface Invocation {
  readonly configPath: string
  readonly command: CliCommand
}

/** The `--config` flag, which must come first. */
const configFlag = "--config"
/** How many words `--config <path>` takes. */
const configWords = 2
const versionFlag = "--version"

/** The parsers of the commands, by their leading words. */
const commands: ReadonlyArray<CommandParser> = [
  ...awaitParsers,
  ...lifecycleParsers,
  ...stepParsers,
  ...outcomeParsers,
  ...rulingParsers,
  ...taskParsers,
  ...changeParsers,
  ...checkParsers,
  ...accountParsers,
]

/**
 * The owner's rule for a launch, which the usage text ends with (owner
 * ruling on L01, 2026-11-20).
 */
const launchRule = String.ReducerConcat.combineAll([
  "\nA launch ",
  "prints its result alone on stdout, and once its intent is recorded one ",
  "Launching line naming its operation on stderr; --follow also shows the ",
  "client's output on stderr as it arrives.\nA launch waits until its ",
  "client's output closes, and tarlatan never signals a client. If a launch ",
  "does not return after its client exited, a process the client started ",
  "still holds its output: interrupt tarlatan, then run status, step-ended ",
  "<opId> --grant <grantId>, then session close --interrupted.",
])

/**
 * The usage text printed with every usage error: the commands, then the
 * owner's rule for a launch that does not return after its client
 * exited (owner ruling on L01, 2026-11-20).
 */
export const usage = String.ReducerConcat.combineAll([
  "usage: tarlatan --config <path> (worktree create | session open --tranche ",
  "<id> --task <path> [--implementer claude|codex] ",
  "[--corrector claude|codex] ",
  "[--reviewer claude|codex] [--first-reviewer claude|codex] ",
  "[--between-reviewer claude|codex] [--gate-reviewer claude|codex] ",
  "[--between-scope whole|since-last] | implement [--client claude|codex] ",
  "[--reason <text>] [--waive] [--follow] | review ",
  "[--client claude|codex] [--scope whole|since-last] [--reason <text>] ",
  "[--waive] --attest [--follow] | correct --findings <file> ",
  "[--client claude|codex] [--reason <text>] [--waive] ",
  "--attest [--follow] | reject [--note <text>] | status | next [--json] | ",
  "step-ended <opId> --grant <grantId> | session close ",
  "--abandoned|--interrupted|--unconverged [--note <text>] | session close ",
  "--finished --attest [--without-gate] [--note <text>] | ruling add --text ",
  "<text> ",
  "[--supersedes <rulingId>] | overrule [<reviewOpId>:]<findingId> --note ",
  "<reason> | rounds grant <n> --note <reason> | retry --note <reason> ",
  "--attest | back-up open|<opId> [--keep-count] --note <reason> --attest | ",
  "task review [--client claude|codex] <task file> ",
  "[--include <file>]... [--follow] | task status ",
  "<task file> [--json] | task ruling add --task <task file> --text <text> ",
  "[--supersedes <rulingId>] [--settles <opId>:<findingId>]... | await ",
  "[<opId>] [--timeout <seconds>] | change --by owner|coordinator --note ",
  "<reason> [--settles <reviewOpId>:<findingId>]... [--evidence <text>] | ",
  "check [--again] [--follow] | check waive --note <reason> | ",
  "account [--session <id>] [--to <commit id>] [--json])\n",
  "       tarlatan [--config <path>] --version",
  launchRule,
])

/** The standalone version request may follow an unused config path. */
export const isVersionInvocation = (words: ReadonlyArray<string>): boolean =>
  (Arr.length(words) === 1 && Option.contains(Arr.head(words), versionFlag)) ||
  (Arr.length(words) === configWords + 1 &&
    Option.contains(Arr.head(words), configFlag) &&
    Option.contains(Arr.get(words, configWords), versionFlag))

/**
 * Reads `argv` (the words after the program) as an invocation, or says why not.
 */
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
