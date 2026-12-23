// The production wiring of `status` (plan "Commands and their
// prerequisites"; review items B11 and B04 together; re-review R03): it
// creates nothing, writes nothing, takes no lock and no write
// transaction, stays reachable when the configuration names another
// target, and reports what is broken beside whatever it can read.
//
// It decodes the configuration, then settles the target it runs on
// (status-target.ts): a refused configured layout, a configured ledger
// directory it cannot settle (the default with HOME unset), an unreadable
// binding and a refused recorded layout are findings, never refusals, and
// no binding is recorded. It opens the project log in the configured state
// directory read-only and only if it is there; a state directory without
// a log is `StateMissing`, which carries the findings too, and the
// reviewer's pin check, Codex home and login, none of which needs a log
// (dogfood-9). It reads the
// log once, and the ledger of the target in force once, each read-only in
// one deferred transaction, before it builds the status context, so status
// answers while another process holds the ledger's write lock; a missing
// ledger, or no target in force, reads as no rows. The log's liveness
// reread is a fresh read-only transaction of its own, whose version status
// shows when it adopts that read (status-log-reads.ts; correction 6, F1 of
// review mxezsfjl-askovh).
//
// It reports each store's format version as the header read in the
// snapshot its rows came from (`storeVersions`; dogfood-5, owner rulings
// P5 and P6; review finding F6) and stamps nothing, so 0 means a store
// v0.1.0 wrote, and a log at 1 shows 1 until an append raises it to 2,
// 3 or 4. Each store is decided against its own known version (the log 4, the
// ledger 1). A log stamped newer than that, or below 0,
// at the open or in the read's snapshot, fails status, since without the
// log there is nothing to report. The shared ledger can be stamped newer
// by another project's newer release, so a refused ledger, at the open or
// in the snapshot, is a finding instead: status reads none of its rows,
// shows the version found and reads the ledger as having no rows.
//
// Git's private HOME is judged by B02's rule from a reading alone and
// never made; so is the reviewer's Codex home, with whether its login
// file is there, by `lstat` alone (dogfood-9). The git-based worktree check
// runs as production.ts runs it (`checkedHead`, the attribute check included,
// batch review B07) only when a target is in force, no layout is refused and
// the HOME is usable; otherwise status reports why and runs no target git
// command. The read-only listing of kept refs (dogfood-8) runs under the same
// conditions and is reported as skipped, with the reason, otherwise.
import { Array as Arr, Effect, Option, Schema } from "effect"
import type { Scope } from "effect"
import { type LoggedEvent, LogPosition } from "../domain/events.ts"
import { type NextReport, NextStateMissing } from "../domain/next.ts"
import {
  type TaskStatusOutcome,
  TaskStatusStateMissing,
} from "../domain/task-status.ts"
import { judgedLines, missingLogCandidates } from "../features/next.ts"
import { foldSession } from "../features/session.ts"
import { inspectPath, regularFilePresent } from "../runtime/file-presence.ts"
import { type ReadProcesses, readProcesses } from "../runtime/processes.ts"
import { readRegularFile } from "../runtime/regular-file-read.ts"
import { startGit } from "../runtime/git.ts"
import type { StartGit } from "../runtime/git-runners.ts"
import { openLogReader } from "../runtime/state-read.ts"
import { ownerChecks } from "./command-start.ts"
import { nextAdopted } from "./next.ts"
import { digestsOf } from "./recorded-files.ts"
import {
  missingWithIdentity,
  ProductionStatusReport,
  StateMissing,
  type StatusOutcome,
} from "./production-status-report.ts"
import { readConfiguration } from "./production-target.ts"
import { productionVersion } from "./production-version.ts"
import { statusAdoptedWith } from "./status.ts"
import { busyTimeoutMillis } from "./status-ledger.ts"
import { eventsAfter } from "./status-log-reads.ts"
import type { StatusProbes } from "./status-checks.ts"
import type { StatusContext } from "./status-context.ts"
import { statusReads } from "./status-reads.ts"
import { taskStatusOf } from "./task-status.ts"

/**
 * Runs `status` in production for the configuration at `configPath`;
 * `environment` is tarlatan's own, from which a client's version read
 * gets everything but `GIT_*` (decision P2) and the default ledger
 * directory its `HOME`. A broken layout or binding is a finding in the
 * outcome, never a failure, and so is a default ledger directory that
 * cannot be settled because `HOME` is unset: status then runs on the
 * recorded target, or on none, and still reads the log (follow-up review
 * at 3b72efc, finding 4). A ledger stamped newer than this release
 * knows, or below 0, is a finding too, and its rows are not read (owner
 * ruling P6). Fails only when the configuration cannot be read or decoded
 * (`ConfigUndecodable`, among others), a store cannot be read, or the
 * project log is stamped newer (`StoreVersionNewer`) or below 0.
 */
export const productionStatus = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
): Effect.Effect<StatusOutcome, unknown, Scope.Scope> =>
  productionStatusWith(readProcesses)(configPath, environment)

/**
 * {@link productionStatus} with its process listings from `listing`;
 * production passes Runtime's `readProcesses`, and a test one that acts
 * when status lists (correction 6, F1 of review mxezsfjl-askovh). The
 * running release probe and the configured target reads run concurrently.
 */
export const productionStatusWith =
  (listing: ReadProcesses) =>
  (
    configPath: string,
    environment: Readonly<Record<string, string | undefined>>,
  ): Effect.Effect<StatusOutcome, unknown, Scope.Scope> =>
    Effect.gen(function* () {
      const [read, tarlatan] = yield* Effect.all(
        [
          statusReads(configPath, environment, probesOf(listing), statusOver),
          productionVersion(),
        ],
        { concurrency: "unbounded" },
      )
      return Schema.is(StateMissing)(read)
        ? missingWithIdentity(read, tarlatan)
        : new ProductionStatusReport({
            ...read.shown,
            report: read.result,
            tarlatan,
          })
    })

/** Builds the status report over the log snapshot that the reads adopted. */
const statusOver = (context: StatusContext) =>
  Effect.map(statusAdoptedWith(context, digestsOf(context)), (read) => ({
    result: read.result.report,
    logged: read.logged,
  }))

/**
 * Runs `next` in production for the configuration at `configPath`, over
 * the reads `status` makes there (dogfood-14 owner ruling 1) and close's
 * own HEAD read, which `status` wires and does not call (dogfood-28 owner
 * ruling 4): `NextStateMissing` when the state directory has no log, with
 * `task ruling add`, the command that can create the log, judged on the
 * empty state (dogfood-19 owner ruling 6); otherwise the summary. Whether
 * the handoff and the findings draft are there is read by `lstat` alone,
 * and only a regular file counts (`regularFilePresent`; review 2 F3).
 * Fails as {@link productionStatus} fails.
 */
export const productionNext = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
): Effect.Effect<NextReport, unknown, Scope.Scope> =>
  productionNextWith(readProcesses)(configPath, environment)

/**
 * {@link productionNext} with its process listings from `listing`, as
 * {@link productionStatusWith} takes them, and close's HEAD read run
 * through `headGit` (Runtime's `startGit` unless a test counts the reads).
 */
export const productionNextWith =
  (listing: ReadProcesses, headGit: StartGit = startGit) =>
  (
    configPath: string,
    environment: Readonly<Record<string, string | undefined>>,
  ): Effect.Effect<NextReport, unknown, Scope.Scope> =>
    Effect.map(
      statusReads(
        configPath,
        environment,
        { readProcesses: listing, headGit },
        nextOver,
      ),
      (read): NextReport =>
        Schema.is(StateMissing)(read)
          ? new NextStateMissing({
              stateDir: read.stateDir,
              logPath: read.logPath,
              lines: missingLogLines(),
            })
          : read.result,
    )

/**
 * `next` over status's context in the state directory `stateDir`, a file
 * counted as there only when `lstat` finds a regular file.
 */
const nextOver = (context: StatusContext, stateDir: string) =>
  nextAdopted({ status: context, stateDir, present: regularFilePresent })

/** Status's probes in production with the process listing `listing`. */
const probesOf = (listing: ReadProcesses): StatusProbes => ({
  readProcesses: listing,
  headGit: startGit,
})

/**
 * The commands `next` judges with no project log (dogfood-19 owner ruling
 * 6), on the empty log's state, each with the checks its own first check
 * builds there: `task ruling add`'s, `ownerChecks` with no worktree check
 * and no hold (task-ruling.ts).
 */
const missingLogLines = () =>
  judgedLines(missingLogCandidates, foldSession(Arr.empty()).state, () =>
    ownerChecks(false, Arr.empty()),
  )

/**
 * Runs `task status <task file>` in production for the configuration at
 * `configPath` (dogfood-17 owner ruling 5; correction 1, finding F7). It
 * reads only what the report needs: the configuration's state directory,
 * the project log there, opened read-only only if it is there
 * (`openLogReader`), the state files and the path inspection `task
 * review` uses. It reads no ledger, judges no home and runs no git or
 * client, so a busy, corrupt or unreadable ledger cannot hide the
 * history. `TaskStatusStateMissing` when the state directory has no log,
 * holding the report on an empty history, so the path and what is there
 * now are still shown (correction 2, finding F4); otherwise the report.
 * Fails when the configuration or the log cannot be
 * read, the log is stamped newer than this release knows, or the task
 * path cannot be resolved or read.
 */
export const productionTaskStatus = (
  configPath: string,
  taskFile: string,
): Effect.Effect<TaskStatusOutcome, unknown, Scope.Scope> =>
  Effect.gen(function* () {
    const { stateDir } = yield* readConfiguration(configPath)
    const logPath = `${stateDir}/log.sqlite`
    const log = yield* openLogReader(logPath, busyTimeoutMillis)
    const events = yield* Option.match(log, {
      onNone: () => Effect.succeed(Arr.empty<LoggedEvent>()),
      onSome: (reader) => reader.readFrom(LogPosition.make(0)),
    })
    const read = {
      readFrom: (position: LogPosition) =>
        Effect.succeed(eventsAfter(events, position)),
    }
    const report = yield* taskStatusOf(
      { capabilities: { log: read, readRegularFile, inspectPath } },
      taskFile,
    )
    return Option.isNone(log)
      ? new TaskStatusStateMissing({ stateDir, logPath, report })
      : report
  })
