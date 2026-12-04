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
import { startTimeOf } from "../format/ps.ts"
import {
  readClientVersionWith,
  readVersionWith,
} from "../runtime/client-version.ts"
import { inspectPath } from "../runtime/file-presence.ts"
import { walkFiles } from "../runtime/file-walk.ts"
import { startGit } from "../runtime/git.ts"
import { readProcesses } from "../runtime/processes.ts"
import { tryLock } from "../runtime/project-lock.ts"
import { removeTreeWith, systemPython } from "../runtime/remove-tree.ts"
import { startClientWith } from "../runtime/spawn.ts"
import { stateFiles } from "../runtime/state-files.ts"
import { publishClaudeProfileWith } from "./claude-profile.ts"
import { codexHomePaths, preparedCodexHome } from "./codex-home.ts"
import { handoffGitWith } from "./handoff-git.ts"
import { newId, type TestRootReads, testRootsOf } from "./production-reads.ts"
import { restorerWith } from "./restore.ts"
import type { SessionCapabilities, SessionSettings } from "./session-context.ts"
import { snapshotKeeperWith } from "./snapshot-keeper.ts"
import { checkedHead } from "./startup-check.ts"
import { type WorktreeProgram, worktreeProgramWith } from "./worktree.ts"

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

/**
 * Every capability but the owner's shared ledger, wired from Runtime over
 * `wiring` and the opened project `log`.
 */
export const capabilitiesOf = (
  wiring: Wiring,
  log: ProjectLog,
): Omit<SessionCapabilities, "ledger"> => ({
  log,
  lock: tryLock(`${wiring.stateDir}/lock.sqlite`),
  startClient: startClientWith(readProcesses, startTimeOf),
  readProcesses,
  readClientVersion: readClientVersionWith({
    cwd: wiring.stateDir,
    env: clientEnvironment(wiring.parentEnvironment),
  }),
  stateFiles,
  publishClaudeProfile: publishClaudeProfileWith(stateFiles, wiring.stateDir),
  ...gitCapabilities(wiring),
  newId,
  nowMono: Effect.succeed(Option.none()),
  show: (line) => Console.log(line),
  parentEnvironment: wiring.parentEnvironment,
  prepareCodexHome: preparedCodexHome(codexHomePaths(wiring.stateDir)),
  walkFiles,
  readNodeVersion: readVersionWith({
    cwd: wiring.stateDir,
    env: withoutRuntimeSwitches(clientEnvironment(wiring.parentEnvironment)),
  }),
  removeTree: removeTreeWith(systemPython),
  warn: (line) => Console.error(line),
  inspectPath,
})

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

/** The settings of every command, from the configuration and the target. */
export const settingsOf = (
  config: TarlatanConfig,
  wiring: Wiring,
  reads: TestRootReads,
): SessionSettings => ({
  project: wiring.target.projectId,
  stateDir: wiring.stateDir,
  pins: config.pins,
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
