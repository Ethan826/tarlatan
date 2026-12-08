// The reads `status` makes in production, once, in the order the plan
// fixes: configuration, target, Codex home, log, git's HOME and ledger;
// `status`, `next` and `task status` share them, so each shows what the
// others read.
import { Array as Arr, Effect, Option, Record, Result } from "effect"
import type { Scope } from "effect"
import type { GitHomeRefused } from "../domain/git-home.ts"
import { type LoggedEvent, LogPosition } from "../domain/events.ts"
import { defaultPolicy } from "../domain/policy.ts"
import { allocationsInFallback } from "../features/admission.ts"
import { clientEnvironment } from "../features/client-environment.ts"
import { ownerOnly } from "../features/counting.ts"
import { readClientVersionWith } from "../runtime/client-version.ts"
import { readProcesses } from "../runtime/processes.ts"
import { stateFiles } from "../runtime/state-files.ts"
import { openLogReader } from "../runtime/state-read.ts"
import {
  type CodexHomeJudged,
  type CodexHomePaths,
  codexHomePaths,
  judgedCodexHome,
} from "./codex-home.ts"
import { gitHomePath, judgedGitHome } from "./git-home.ts"
import { initialEstimates } from "./production-capabilities.ts"
import {
  codexHomeShown,
  GitHomeUsable,
  type ProductionStatusReport,
  StateMissing,
} from "./production-status-report.ts"
import { configuredLayout, readConfiguration } from "./production-target.ts"
import { checkFor, listFor } from "./status-checks.ts"
import type { StatusContext } from "./status-context.ts"
import {
  busyTimeoutMillis,
  ledgerOf,
  type LedgerTaken,
} from "./status-ledger.ts"
import { reviewProfileStatus } from "./status-review.ts"
import { type StatusTarget, statusTarget } from "./status-target.ts"

/**
 * What `status` shows beside its report; see {@link ProductionStatusReport}.
 */
export type StatusShown = Omit<ProductionStatusReport, "report" | "_tag">

/**
 * What {@link statusReads} built over a log that is there: what status shows
 * beside the report, and `build`'s result.
 */
export interface StatusRead<A> {
  readonly shown: StatusShown
  readonly result: A
}

/** The decoded configuration, as `readConfiguration` gives it. */
type Configuration = Effect.Success<ReturnType<typeof readConfiguration>>

/** What status settles before it opens the log. */
interface Settled {
  readonly config: Configuration
  readonly target: StatusTarget
  readonly logPath: string
  readonly codexPaths: CodexHomePaths
  readonly codexJudged: CodexHomeJudged
}

/** What one read of the log gave: its events and the version it found. */
interface LogReadOnce {
  readonly events: ReadonlyArray<LoggedEvent>
  readonly version: number
}

/** What status read of git's HOME and the ledger. */
interface HomeAndLedger {
  readonly home: string
  readonly homeJudged: Result.Result<void, GitHomeRefused>
  readonly ledger: LedgerTaken
}

/**
 * The reads `status` makes in production (see the module comment), then
 * `build` over the status context they make, in the state directory:
 * `StateMissing` when the log is not there, otherwise what status shows
 * beside its report and `build`'s result. `status` and `next` both run
 * through it, so `next` reads exactly what `status` reads.
 */
export const statusReads = <A, E>(
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  build: (context: StatusContext, stateDir: string) => Effect.Effect<A, E>,
): Effect.Effect<StateMissing | StatusRead<A>, unknown, Scope.Scope> =>
  Effect.gen(function* () {
    const settled = yield* settledReads(configPath, environment)
    const log = yield* openLogReader(settled.logPath, busyTimeoutMillis)
    if (Option.isNone(log)) return stateMissing(settled)
    const logRead = yield* log.value.versionedFrom(LogPosition.make(0))
    return yield* statusOver(settled, logRead, environment, build)
  })

/**
 * The events of `events` after `position`, as the log's `readFrom` gives
 * them; status reads the log once, so the version it reports is the one
 * of the snapshot its events came from (review finding F6).
 */
export const eventsAfter = (
  events: ReadonlyArray<LoggedEvent>,
  position: LogPosition,
): ReadonlyArray<LoggedEvent> =>
  Arr.filter(events, (entry) => entry.position > position)

/** Decodes the configuration and settles the target and the Codex home. */
const settledReads = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
) =>
  Effect.gen(function* () {
    const config = yield* readConfiguration(configPath)
    const target = yield* statusTarget(
      config,
      configuredLayout(config, environment),
    )
    const codexPaths = codexHomePaths(config.stateDir)
    const codexJudged = yield* judgedCodexHome(codexPaths)
    const logPath = `${config.stateDir}/log.sqlite`
    return {
      config,
      target,
      logPath,
      codexPaths,
      codexJudged,
    } satisfies Settled
  })

/** The outcome when the state directory has no log. */
const stateMissing = (settled: Settled) =>
  new StateMissing({
    stateDir: settled.config.stateDir,
    logPath: settled.logPath,
    findings: settled.target.findings,
    reviewProfile: reviewProfileStatus(settled.config.pins),
    ...codexHomeShown(settled.codexPaths, settled.codexJudged),
  })

/** Reads git's HOME and the ledger, then builds the context and runs it. */
const statusOver = <A, E>(
  settled: Settled,
  logRead: LogReadOnce,
  environment: Readonly<Record<string, string | undefined>>,
  build: (context: StatusContext, stateDir: string) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    const { stateDir } = settled.config
    const home = gitHomePath(stateDir)
    const homeJudged = yield* judgedGitHome(home)
    const ledger = yield* ledgerOf(settled.target.inForce)
    const taken = { home, homeJudged, ledger }
    const context = contextOf(settled, logRead, environment, taken)
    const shown = shownOf(settled, logRead, taken)
    return {
      shown,
      result: yield* build(context, stateDir),
    } satisfies StatusRead<A>
  })

/** The status context over the one log read and the reads of `taken`. */
const contextOf = (
  settled: Settled,
  logRead: LogReadOnce,
  environment: Readonly<Record<string, string | undefined>>,
  taken: HomeAndLedger,
): StatusContext => ({
  capabilities: {
    log: {
      readFrom: (position) =>
        Effect.succeed(eventsAfter(logRead.events, position)),
    },
    ledgerRows: Effect.succeed(taken.ledger.rows),
    readProcesses,
    readClientVersion: readClientVersionWith({
      cwd: settled.config.stateDir,
      env: clientEnvironment(
        Record.getSomes(Record.map(environment, Option.fromNullishOr)),
      ),
    }),
    stateFiles,
    checkWorktree: checkFor(
      settled.target,
      taken.homeJudged,
      settled.config.stateDir,
    ),
    listKeptRefs: listFor(settled.target, taken.homeJudged, taken.home),
    nowMono: Effect.succeed(Option.none()),
  },
  settings: statusSettings(settled.config),
})

/**
 * The settings status reads with: the pins, the fallback admission and the
 * test commands, which `next` judges a Codex editor by (review finding R3).
 */
const statusSettings = (config: Configuration): StatusContext["settings"] => ({
  pins: config.pins,
  testCommands: config.testCommands,
  estimates: initialEstimates,
  admission: {
    policy: defaultPolicy,
    retirement: ownerOnly,
    allocations: allocationsInFallback,
  },
})

/** What status shows beside its report, from the reads it made. */
const shownOf = (
  settled: Settled,
  logRead: LogReadOnce,
  taken: HomeAndLedger,
): StatusShown => ({
  target: settled.target.target,
  inForce: settled.target.inForce,
  findings: Arr.appendAll(
    settled.target.findings,
    Option.toArray(taken.ledger.finding),
  ),
  gitHome: Result.match(taken.homeJudged, {
    onSuccess: () => new GitHomeUsable({ path: taken.home }),
    onFailure: (refused) => refused,
  }),
  ...codexHomeShown(settled.codexPaths, settled.codexJudged),
  checkCommands: settled.config.checkCommands,
  storeVersions: { log: logRead.version, ledger: taken.ledger.version },
})
