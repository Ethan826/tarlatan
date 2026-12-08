// The reads `status` makes in production, once, in the order the plan
// fixes: configuration, target, Codex home, log, git's HOME and ledger;
// `status` and `next` share them, so each shows what the other reads. The
// one exception to "once" is the log's liveness reread, a fresh read-only
// snapshot of it (status-log-reads.ts; correction 6, F1 of review
// mxezsfjl-askovh).
import { Array as Arr, Effect, Option, Record, Result } from "effect"
import type { Scope } from "effect"
import type { GitHomeRefused } from "../domain/git-home.ts"
import { LogPosition } from "../domain/events.ts"
import { defaultPolicy } from "../domain/policy.ts"
import { allocationsInFallback } from "../features/admission.ts"
import { clientEnvironment } from "../features/client-environment.ts"
import { ownerOnly } from "../features/counting.ts"
import { readClientVersionWith } from "../runtime/client-version.ts"
import type { ReadProcesses } from "../runtime/processes.ts"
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
  type Adopted,
  type StatusLogReads,
  statusLogReads,
} from "./status-log-reads.ts"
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

/** What status reads its context over, once the log is open. */
interface Over {
  readonly settled: Settled
  readonly reads: StatusLogReads
  readonly environment: Readonly<Record<string, string | undefined>>
  readonly readProcesses: ReadProcesses
}

/** What status read of git's HOME and the ledger. */
interface HomeAndLedger {
  readonly home: string
  readonly homeJudged: Result.Result<void, GitHomeRefused>
  readonly ledger: LedgerTaken
}

/**
 * How status runs `build` over its context in the state directory: its
 * result with the log read status adopted (see {@link Adopted}).
 */
export type StatusBuild<A, E> = (
  context: StatusContext,
  stateDir: string,
) => Effect.Effect<Adopted<A>, E>

/**
 * The reads `status` makes in production (see the module comment), then
 * `build` over the status context they make, in the state directory:
 * `StateMissing` when the log is not there, otherwise what status shows
 * beside its report and `build`'s result. `status` and `next` both run
 * through it, so `next` reads exactly what `status` reads. Process
 * listings come from `readProcesses` (production passes Runtime's). The
 * log is read once before the context is built; a later read of it, the
 * liveness reread, is a fresh read-only snapshot, and the store version
 * shown is that of the read `build` adopted (correction 6, F1 of review
 * mxezsfjl-askovh).
 */
export const statusReads = <A, E>(
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  readProcesses: ReadProcesses,
  build: StatusBuild<A, E>,
): Effect.Effect<StateMissing | StatusRead<A>, unknown, Scope.Scope> =>
  Effect.gen(function* () {
    const settled = yield* settledReads(configPath, environment)
    const log = yield* openLogReader(settled.logPath, busyTimeoutMillis)
    if (Option.isNone(log)) return stateMissing(settled)
    const first = yield* log.value.versionedFrom(LogPosition.make(0))
    const reads = yield* statusLogReads(log.value, first)
    const over = { settled, reads, environment, readProcesses }
    return yield* statusOver(over, build)
  })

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

/**
 * Reads git's HOME and the ledger, then builds the context and runs it;
 * what status shows carries the version of the log read `build` adopted.
 */
const statusOver = <A, E>(over: Over, build: StatusBuild<A, E>) =>
  Effect.gen(function* () {
    const { settled } = over
    const { stateDir } = settled.config
    const home = gitHomePath(stateDir)
    const homeJudged = yield* judgedGitHome(home)
    const ledger = yield* ledgerOf(settled.target.inForce)
    const taken = { home, homeJudged, ledger }
    const adopted = yield* build(contextOf(over, taken), stateDir)
    const version = yield* over.reads.versionOf(adopted.logged)
    return {
      shown: shownOf(settled, version, taken),
      result: adopted.result,
    } satisfies StatusRead<A>
  })

/** The status context over status's log reads and the reads of `taken`. */
const contextOf = (over: Over, taken: HomeAndLedger): StatusContext => ({
  capabilities: {
    log: over.reads.log,
    ledgerRows: Effect.succeed(taken.ledger.rows),
    readProcesses: over.readProcesses,
    readClientVersion: readClientVersionWith({
      cwd: over.settled.config.stateDir,
      env: clientEnvironment(
        Record.getSomes(Record.map(over.environment, Option.fromNullishOr)),
      ),
    }),
    stateFiles,
    checkWorktree: checkFor(
      over.settled.target,
      taken.homeJudged,
      over.settled.config.stateDir,
    ),
    listKeptRefs: listFor(over.settled.target, taken.homeJudged, taken.home),
    nowMono: Effect.succeed(Option.none()),
  },
  settings: statusSettings(over.settled.config),
})

/**
 * The settings status reads with: the pins, the fallback admission, the
 * test commands, which `next` judges a Codex editor by (review finding R3),
 * and the `checks` block, which `next` judges the check gate and `tl
 * check` by (dogfood-27 ruling 3).
 */
const statusSettings = (config: Configuration): StatusContext["settings"] => ({
  pins: config.pins,
  testCommands: config.testCommands,
  checks: config.checks,
  estimates: initialEstimates,
  admission: {
    policy: defaultPolicy,
    retirement: ownerOnly,
    allocations: allocationsInFallback,
  },
})

/**
 * What status shows beside its report, from the reads it made, with
 * `logVersion`, the version of the log read it adopted.
 */
const shownOf = (
  settled: Settled,
  logVersion: number,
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
  storeVersions: { log: logVersion, ledger: taken.ledger.version },
})
