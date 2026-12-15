// The CLI (plans "Slice A1" and "Slice A2", facade; decision P3). `main` parses
// the arguments (cli-arguments.ts), builds the production context in Program,
// calls the one Program function the command names, prints the result as JSON
// on stdout or the failure on stderr, and returns the exit status: 0 on
// success, 1 when the command failed, 2 on a usage error, 3 for an account
// printed in full that is incomplete (cli-print.ts). `next` prints text by
// default, rendered by Format, and JSON with `--json` (dogfood-14).
// `--version` prints the running release on one line without reading config.
// A launch's client output and its `Launching` line go to stderr through
// Program's `show` and `announce`, never to stdout (dogfood-19); a line
// Program holds for after the result follows it (dogfood-31). It decides
// nothing.
//
// The entry statement that runs `main` with `process.argv` and
// `process.env` and exits with its status is in main.ts (owner ruling on
// A1, 2026-11-19): run `bun src/facade/main.ts --config <path> <command>`.
import { Console, Effect, Match, Result } from "effect"
import {
  SessionClosed,
  StepEndedByOwner,
  TaskReviewRecorded,
  TaskRulingAdded,
} from "../domain/events.ts"
import { productionAwait } from "../program/await.ts"
import { AwaitedResult } from "../program/await-reads.ts"
import { productionTaskReview } from "../program/task-review.ts"
import { productionAddTaskRuling } from "../program/task-ruling.ts"
import { ChangeLogged } from "../program/change.ts"
import { productionAccount } from "../program/production-account.ts"
import { productionChange } from "../program/production-change.ts"
import { production } from "../program/production.ts"
import {
  type ExitProduction,
  exitProduction,
  type StepEndedProduction,
  stepEndedProduction,
} from "../program/production-exits.ts"
import { closeSession, stepEnded } from "../program/session.ts"
import {
  productionNext,
  productionStatus,
  productionTaskStatus,
} from "../program/production-status.ts"
import { StatusOutcome } from "../program/production-status-report.ts"
import {
  type AwaitOperation,
  type CliCommand,
  type CloseSession,
  type EndStep,
  type Invocation,
  parseArguments,
  type RecordChange,
  type RecordTaskRuling,
  type RunTaskReview,
  type ShowAccount,
  type ShowNext,
  type ShowStatus,
  type ShowTaskStatus,
  usage,
} from "./cli-arguments.ts"
import {
  accountPrinted,
  nextPrinted,
  printed,
  printedWithStatus,
  taskStatusPrinted,
} from "./cli-print.ts"
import { followOf, run } from "./cli-run.ts"
import { type CheckCommand, checkPrinted } from "./cli-check-run.ts"
import { withVersion } from "./cli-version.ts"

/** The commands that only show: `status`, `next`, `task status`, `account`. */
type ShowCommand = ShowStatus | ShowNext | ShowTaskStatus | ShowAccount

/** The commands past those and `await` ({@link executedWithFiles}). */
type FileCommand = Exclude<CliCommand, ShowCommand | AwaitOperation>

/** The commands past the task commands and `change` ({@link executedExit}). */
type ExitCommand = Exclude<
  FileCommand,
  RunTaskReview | RecordTaskRuling | RecordChange | CheckCommand
>

/** The exit status of a usage error. */
const usageStatus = 2

/**
 * Runs the command `argv` names with tarlatan's own `environment`, and
 * returns the exit status. Configured commands take `--config` first.
 * A command failure is printed and becomes status 1.
 */
export const main = withVersion((argv, environment) =>
  Result.match(parseArguments(argv), {
    onFailure: (error) =>
      Effect.as(Console.error(`${error.message}\n${usage}`), usageStatus),
    onSuccess: (invocation) =>
      printedWithStatus(Effect.scoped(executed(invocation, environment))),
  }),
)

/**
 * The command run and printed. `status` has its own construction, which
 * opens nothing for writing, takes no lock and stays reachable under a
 * configuration naming another target (review items B11 and B04). The
 * owner's exits run over their own constructions, which run on the
 * recorded target whatever the configured layout says and never prepare
 * git's HOME (batch review B04, re-review R02, focused review finding 2):
 * `step-ended` over `stepEndedProduction`, which opens only the log and
 * the lock, and `session close --abandoned | --interrupted | --unconverged`
 * over `exitProduction`, which also opens the ledger. `task status` reads
 * only the configuration, the log and the files (correction 1, F7), as
 * `await` reads only the configuration and the log (dogfood-21), and
 * `task review` runs through `productionTaskReview`, which refuses a path
 * that is not a regular file before it builds `production` (F1).
 * `task ruling add` runs through `productionAddTaskRuling`, which opens the
 * log and the lock and never the ledger or git's HOME (dogfood-18 owner
 * ruling 1), on the recorded target as `step-ended` runs (dogfood-19 owner
 * ruling 5); `change` (dogfood-22 F18) and `check` (dogfood-26) never open
 * the ledger. `session open` prints its `SessionOpened` alone on stdout;
 * its task-review check's lines go to stderr through Program's `warn`.
 * Every other command runs over `production`, which refuses a
 * configuration naming another target. A launch's `--follow` is passed to
 * the builder it runs over, which chooses `show` by it; a launch's stdout
 * is its result alone (dogfood-19 owner rulings 1 and 2).
 */
const executed = (
  invocation: Invocation,
  environment: Readonly<Record<string, string | undefined>>,
) =>
  Match.value(invocation.command).pipe(
    Match.tag("ShowStatus", () =>
      printed(
        StatusOutcome,
        productionStatus(invocation.configPath, environment),
      ),
    ),
    Match.tag("ShowNext", (shown) =>
      nextPrinted(shown, productionNext(invocation.configPath, environment)),
    ),
    Match.tag("ShowTaskStatus", (shown) =>
      taskStatusPrinted(
        shown,
        productionTaskStatus(invocation.configPath, shown.taskFile),
      ),
    ),
    Match.tag("ShowAccount", (shown) =>
      accountPrinted(
        shown,
        productionAccount(invocation.configPath, shown.session, shown.to),
      ),
    ),
    Match.orElse((command) => executedAwait(invocation, environment, command)),
  )

/**
 * `await` over its own construction (dogfood-21 owner rulings 5 and 6),
 * which reads the configuration and the log read-only, takes no lock and
 * creates nothing; it prints the result with the printer a launch's and a
 * task review's results use. The other commands are in
 * {@link executedWithFiles}.
 */
const executedAwait = (
  invocation: Invocation,
  environment: Readonly<Record<string, string | undefined>>,
  command: Exclude<CliCommand, ShowCommand>,
) =>
  Match.value(command).pipe(
    Match.tag("AwaitOperation", (awaited) =>
      printed(AwaitedResult, productionAwait(invocation.configPath, awaited)),
    ),
    Match.orElse((rest) => executedWithFiles(invocation, environment, rest)),
  )

/**
 * The task commands, each over its own construction (see {@link executed});
 * the other commands are in {@link executedExit}.
 */
const executedWithFiles = (
  invocation: Invocation,
  environment: Readonly<Record<string, string | undefined>>,
  command: FileCommand,
) =>
  Match.value(command).pipe(
    Match.tag("RunTaskReview", (options) =>
      printed(
        TaskReviewRecorded,
        productionTaskReview(invocation.configPath, environment, options),
      ),
    ),
    Match.tag("RecordTaskRuling", (options) =>
      printed(
        TaskRulingAdded,
        productionAddTaskRuling(invocation.configPath, environment, options),
      ),
    ),
    Match.tag("RecordChange", (options) =>
      printed(
        ChangeLogged,
        productionChange(invocation.configPath, environment, options),
      ),
    ),
    Match.tag("RunCheckCommand", "WaiveCheckCommand", (check) =>
      checkPrinted(invocation.configPath, environment, check),
    ),
    Match.orElse((rest) => executedExit(invocation, environment, rest)),
  )

/**
 * `step-ended` and the owner's closes over their own constructions, which
 * open only what they need (see {@link executed}); every other command
 * runs over `production`.
 */
const executedExit = (
  invocation: Invocation,
  environment: Readonly<Record<string, string | undefined>>,
  command: ExitCommand,
) =>
  Match.value(command).pipe(
    Match.tag("EndStep", (ended) =>
      Effect.flatMap(
        stepEndedProduction(invocation.configPath, environment),
        runStepEnded(ended),
      ),
    ),
    Match.tag("CloseSession", (close) =>
      Effect.flatMap(
        exitProduction(invocation.configPath, environment),
        runClose(close),
      ),
    ),
    Match.orElse((rest) =>
      Effect.flatMap(
        production(invocation.configPath, environment, followOf(rest)),
        run(rest),
      ),
    ),
  )

/** `step-ended` over its log and lock, its result printed as JSON. */
const runStepEnded = (ended: EndStep) => (env: StepEndedProduction) =>
  printed(StepEndedByOwner, stepEnded(env.context, ended))

/**
 * `session close --abandoned | --interrupted | --unconverged` over its context,
 * its result printed as JSON.
 */
const runClose = (close: CloseSession) => (env: ExitProduction) =>
  printed(SessionClosed, closeSession(env.context, close))
