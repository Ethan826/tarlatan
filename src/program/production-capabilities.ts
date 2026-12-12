// The capabilities and settings production wires from Runtime for every
// command, given a settled target and the project log; apart from the
// protocol of settling the target, which production.ts holds.
import { Console, Effect, Option, Record } from "effect"
import type { Role } from "../domain/roles.ts"
import { Roles } from "../domain/roles.ts"
import { defaultPolicy } from "../domain/policy.ts"
import type { ProjectLog } from "../domain/events.ts"
import type { TargetBinding } from "../domain/target.ts"
import { allocationsInFallback } from "../features/admission.ts"
import {
  clientEnvironment,
  withoutRuntimeSwitches,
} from "../features/client-environment.ts"
import { ownerOnly } from "../features/counting.ts"
import type { TarlatanConfig } from "../format/tarlatan-config.ts"
import { launchingLine } from "../format/launching.ts"
import { startTimeOf } from "../format/ps.ts"
import {
  readClientVersionWith,
  readVersionWith,
} from "../runtime/client-version.ts"
import { inspectPath } from "../runtime/file-presence.ts"
import { readRegularFile } from "../runtime/regular-file-read.ts"
import { walkFiles } from "../runtime/file-walk.ts"
import { startGit } from "../runtime/git.ts"
import { ownProcessId, readProcesses } from "../runtime/processes.ts"
import { tryLock } from "../runtime/project-lock.ts"
import { removeTreeWith, systemPython } from "../runtime/remove-tree.ts"
import { startClientWith } from "../runtime/spawn.ts"
import { publishClaudeProfileWith } from "./claude-profile.ts"
import { codexHomePaths, preparedCodexHome } from "./codex-home.ts"
import { handoffGitWith } from "./handoff-git.ts"
import { productionStateFiles } from "./production-flush.ts"
import { newId, type TestRootReads, testRootsOf } from "./production-reads.ts"
import { restorerWith } from "./restore.ts"
import type { SessionCapabilities, SessionSettings } from "./session-context.ts"
import { snapshotKeeperWith } from "./snapshot-keeper.ts"
import { checkedHead } from "./startup-check.ts"
import { type WorktreeProgram, worktreeProgramWith } from "./worktree.ts"

/** What the capabilities are wired over, once the target is settled. */
export interface Wiring {
  readonly stateDir: string
  readonly target: TargetBinding
  /** Git's private HOME, prepared. */
  readonly home: string
  readonly worktree: WorktreeProgram
  /** The handoff's git work, whose attribute check judges the base. */
  readonly handoffGit: ReturnType<ReturnType<typeof handoffGitWith>>
  /** Tarlatan's own environment, without its unset entries. */
  readonly parentEnvironment: Readonly<Record<string, string>>
}

/** How long a log or ledger write waits for another writer, in milliseconds. */
export const busyTimeoutMillis = 5_000

/**
 * Every role's grant estimate: the policy's `initialEstimate`, 15 points
 * (decision P5, batch review B10). The configuration cannot change it.
 */
export const initialEstimates: Readonly<Record<Role, number>> = {
  [Roles.Implementer]: defaultPolicy.initialEstimate,
  [Roles.Reviewer]: defaultPolicy.initialEstimate,
  [Roles.Corrector]: defaultPolicy.initialEstimate,
}

/**
 * The reads of a regular file through one descriptor that never blocks: a
 * task path's (`inspectPath`) and a check output's (`readRegularFile`).
 */
const fileReads = { inspectPath, readRegularFile }

/**
 * The state files every command publishes through: Program's, flushed
 * with the platform's mechanism (dogfood-38 ruling 2), never Runtime's
 * fsync-only constant.
 */
const stateFiles = productionStateFiles

/**
 * Every capability but the owner's shared ledger, wired from Runtime over
 * `wiring` and the opened project `log`. `follow` is whether the command
 * was given `--follow`, which chooses `show` (`showOf`).
 */
export const capabilitiesOf = (
  wiring: Wiring,
  log: ProjectLog,
  follow: boolean,
): Omit<SessionCapabilities, "ledger"> => ({
  log,
  lock: tryLock(`${wiring.stateDir}/lock.sqlite`),
  startClient: startClientWith(readProcesses, startTimeOf),
  readProcesses,
  ownProcessId,
  readClientVersion: readClientVersionWith({
    cwd: wiring.stateDir,
    env: clientEnvironment(wiring.parentEnvironment),
  }),
  stateFiles,
  publishClaudeProfile: publishClaudeProfileWith(stateFiles, wiring.stateDir),
  ...gitCapabilities(wiring),
  newId,
  nowMono: Effect.succeed(Option.none()),
  ...outputOf(follow),
  parentEnvironment: wiring.parentEnvironment,
  prepareCodexHome: preparedCodexHome(codexHomePaths(wiring.stateDir)),
  walkFiles,
  readNodeVersion: readVersionWith({
    cwd: wiring.stateDir,
    env: withoutRuntimeSwitches(clientEnvironment(wiring.parentEnvironment)),
  }),
  removeTree: removeTreeWith(systemPython),
  ...fileReads,
})

/** The settings of every command, from the configuration and the target. */
export const settingsOf = (
  config: TarlatanConfig,
  wiring: Wiring,
  reads: TestRootReads,
): SessionSettings => ({
  project: wiring.target.projectId,
  stateDir: wiring.stateDir,
  pins: config.pins,
  acceptedPins: config.acceptedPins,
  models: config.models,
  estimates: initialEstimates,
  admission: {
    policy: defaultPolicy,
    retirement: ownerOnly,
    allocations: allocationsInFallback,
  },
  checkCommands: config.checkCommands,
  testCommands: config.testCommands,
  testRoots: testRootsOf(wiring.parentEnvironment, reads),
  taskReview: config.taskReview,
  clients: config.clients,
  checks: config.checks,
  reviewerCacheVariables: config.reviewerCacheVariables,
})

/** The wiring of a settled target over its prepared git HOME. */
export const wiringOf = (
  config: TarlatanConfig,
  target: TargetBinding,
  home: string,
  environment: Readonly<Record<string, string | undefined>>,
): Wiring => ({
  stateDir: config.stateDir,
  target,
  home,
  worktree: worktreeProgramWith(startGit, target.attributeAllowance)(home),
  handoffGit: handoffGitWith(startGit, target.attributeAllowance)(
    home,
    config.stateDir,
  ),
  parentEnvironment: Record.getSomes(
    Record.map(environment, Option.fromNullishOr),
  ),
})

/**
 * What a command writes for the owner besides its result, all on stderr,
 * so stdout holds the result alone (dogfood-19 owner rulings 1 to 3):
 * `show` (`showOf`), the `Launching` line `announce` writes once a
 * launch's intent is appended, and each `warn` line.
 */
const outputOf = (
  follow: boolean,
): Pick<SessionCapabilities, "show" | "announce" | "warn"> => ({
  show: showOf(follow),
  announce: (opId) => Console.error(launchingLine(opId)),
  warn: (line) => Console.error(line),
})

/**
 * Production's `show` (dogfood-19 owner rulings 1 and 2), chosen once as
 * the capabilities are built: with `--follow` the stderr writer, so each
 * line goes to stderr as it arrives; without it the no-op, and the raw
 * file keeps the stream. Either way a unary function of one line
 * (dogfood-18 R1).
 */
const showOf = (follow: boolean): ((line: string) => Effect.Effect<void>) =>
  follow ? lineToStderr : lineDropped

/** `show` with `--follow`: writes the line to stderr. */
const lineToStderr = (line: string): Effect.Effect<void> => Console.error(line)

/**
 * `show` without `--follow`: writes nothing, so it ignores the line it is
 * given, and `showOf` types it as `show`.
 */
const lineDropped = (): Effect.Effect<void> => Effect.void

/** The capabilities that run git: the check, the handoff, keeper, restorer. */
const gitCapabilities = (
  wiring: Wiring,
): Pick<
  SessionCapabilities,
  "checkWorktree" | "handoffGit" | "keeper" | "restorer"
> => ({
  checkWorktree: (recorded, base) => checkedHead(wiring, recorded, base),
  handoffGit: wiring.handoffGit,
  keeper: snapshotKeeperWith(startGit, wiring.target.attributeAllowance)(
    wiring.home,
    wiring.stateDir,
  ),
  restorer: restorerWith(startGit, wiring.target.attributeAllowance)(
    wiring.home,
    wiring.stateDir,
  ),
})
