// The production wiring of the assisted-session commands (plan "Injected
// capabilities"; decision P3). It settles the target first
// (production-target.ts): the configuration decoded, the layout checked
// (batch review B05) and the target bound to the state directory (B04).
// A recorded binding is compared with the configuration first, before the
// layout rules, so a mismatch touches no directory and is reported as a
// mismatch (owner finding F10, dogfood-2b round 2). Then the state
// directory and the ledger directory are both judged, then each is made,
// mode 0700, when it is missing and its parent exists, and only then is a
// first binding recorded (dogfood-1 finding; owner finding F7;
// store-directory.ts).
// Then it prepares git's private HOME (B02), opens the project log and
// lock in the state directory and the owner's shared ledger (B09), and
// builds every capability from Runtime. Nothing here decides; the facade
// calls one command with the context this returns.
//
// The state directory holds `log.sqlite`, `lock.sqlite`, the target
// binding, Claude's editing profile, the session's published files,
// `git-home`, the empty HOME every git command runs with (plan B11b), and
// `codex-home`, the reviewer's own home and login (dogfood-9), which only
// `review` prepares, when it runs, never this construction. A
// handoff's git work runs through the runner pinned to the session's
// recorded worktree, with the target's attribute allowance, and so do
// the keeper of snapshots by ref (snapshot-keeper.ts, dogfood-8) and the
// restorer `retry` runs (restore.ts, dogfood-8b).
import { Effect } from "effect"
import type { Scope } from "effect"
import type { TargetBinding } from "../domain/target.ts"
import type { TarlatanConfig } from "../format/tarlatan-config.ts"
import { openLedger } from "../runtime/ledger-sqlite.ts"
import { openProjectLog } from "../runtime/project-log.ts"
import { workingDirectory } from "../runtime/test-launch-files.ts"
import { userId } from "../runtime/launch-entry-identity.ts"
import { gitHomePath, preparedGitHome } from "./git-home.ts"
import {
  busyTimeoutMillis,
  capabilitiesOf,
  settingsOf,
  wiringOf,
} from "./production-capabilities.ts"
import type { TestRootReads } from "./production-reads.ts"
import { ledgerDirOfTarget, settledTarget } from "./production-target.ts"
import type {
  SessionCapabilities,
  SessionContext,
  SessionSettings,
} from "./session-context.ts"
import { preparedStoreDirectories } from "./store-directory.ts"
import { requireBound, type TargetPolicy } from "./target-binding.ts"
import type { WorktreeProgram } from "./worktree.ts"

/** Everything a command runs with in production. */
export interface Production {
  readonly config: TarlatanConfig
  /** The target in force: the configured one, which the binding records. */
  readonly target: TargetBinding
  readonly context: SessionContext
  /**
   * The supervisor worktree's creation and check, with the target's allowance.
   */
  readonly worktree: WorktreeProgram
}

/**
 * The production factory's signature: the configuration file, tarlatan's
 * own environment, and whether the command was given `--follow`, which
 * chooses the production `show` (dogfood-19 owner ruling 2); false for
 * every command but a launch given it.
 */
export type ProductionFactory = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  follow: boolean,
) => Effect.Effect<Production, unknown, Scope.Scope>

/**
 * Everything {@link production} builds but the owner's shared ledger: the
 * target settled, git's HOME prepared, the project log opened and every
 * other capability wired, in {@link production}'s order.
 */
export interface LedgerlessProduction {
  readonly config: TarlatanConfig
  /** The target in force: the configured one, which the binding records. */
  readonly target: TargetBinding
  readonly capabilities: Omit<SessionCapabilities, "ledger">
  readonly settings: SessionSettings
  /**
   * The supervisor worktree's creation and check, with the target's allowance.
   */
  readonly worktree: WorktreeProgram
}

/**
 * The production capabilities of a command that acts on the target:
 * every launch and handoff, `worktree create`, `session open` and
 * `session close --finished`. It records the target binding at first use
 * and fails with `TargetMismatch` when the configuration names another
 * target (batch review B04). `environment` is tarlatan's own, from which a
 * client gets everything but `GIT_*` (decision P2). It settles the target
 * (production-target.ts): a recorded binding compared first, so a
 * mismatch creates nothing (owner finding F10), then the state and ledger
 * directories judged, then a missing one made, then a first binding
 * recorded. It then prepares git's HOME, opens the stores and wires every
 * capability; nothing else is opened, made or run before the target is
 * settled. A link to a
 * directory is followed, as the layout check follows it. A store
 * directory whose parent is missing, or whose resolved path is not a
 * directory, fails with `StoreDirectoryParentMissing` or
 * `StoreDirectoryRefused` (store-directory.ts). `status` and the owner's
 * exits have their own constructions, which never prepare git's HOME
 * (production-status.ts, production-exits.ts; re-review R02).
 */
export const production: ProductionFactory = (
  configPath,
  environment,
  follow,
) =>
  productionWith({ workingDirectory, userId })(configPath, environment, follow)

/**
 * {@link production} with the reads of {@link TestRootReads} given: they
 * are passed into the context's `testRoots` unrun, so only a launch with
 * test commands runs them, and building the context, or any command
 * without test commands, reads neither (C10; correction 5, finding F3).
 */
export const productionWith =
  (reads: TestRootReads): ProductionFactory =>
  (configPath, environment, follow) =>
    Effect.gen(function* () {
      const built = yield* ledgerlessWith(reads, boundInPreparedState)(
        configPath,
        environment,
        follow,
      )
      const ledger = yield* openLedger(built.target.ledger, busyTimeoutMillis)
      const context: SessionContext = {
        capabilities: { ...built.capabilities, ledger },
        settings: built.settings,
      }
      return {
        config: built.config,
        target: built.target,
        context,
        worktree: built.worktree,
      } satisfies Production
    })

/**
 * {@link production} without opening the owner's shared pacing ledger,
 * for `task review` (dogfood-17; correction 2, finding F3): a task review
 * takes no grant and no admission, and its rules refuse only holds the
 * log keeps, so a busy, corrupt or newer ledger never stops it. Its
 * target is settled by `boundInStateDirectory`, which neither
 * judges nor makes the ledger's directory (correction 3, finding F3): a
 * task review refused for a missing login leaves a removed ledger
 * directory removed, and a missing parent of the ledger directory does
 * not refuse it. The target binding is compared, and recorded at first
 * use, as {@link production} does. `follow` chooses `show`, as for
 * {@link production}.
 */
export const productionWithoutLedger = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  follow: boolean,
): Effect.Effect<LedgerlessProduction, unknown, Scope.Scope> =>
  ledgerlessWith({ workingDirectory, userId }, boundInStateDirectory)(
    configPath,
    environment,
    follow,
  )

/**
 * {@link productionWithoutLedger} with the reads of {@link TestRootReads}
 * given, as {@link productionWith} takes them, and the target settled by
 * `policy`.
 */
const ledgerlessWith =
  (reads: TestRootReads, policy: TargetPolicy) =>
  (
    configPath: string,
    environment: Readonly<Record<string, string | undefined>>,
    follow: boolean,
  ): Effect.Effect<LedgerlessProduction, unknown, Scope.Scope> =>
    Effect.gen(function* () {
      const settled = yield* settledTarget(policy, configPath, environment)
      const { stateDir } = settled.config
      const home = yield* preparedGitHome(gitHomePath(stateDir))
      const wiring = wiringOf(settled.config, settled.target, home, environment)
      const log = yield* openProjectLog(
        `${stateDir}/log.sqlite`,
        busyTimeoutMillis,
      )
      return {
        config: settled.config,
        target: settled.target,
        worktree: wiring.worktree,
        capabilities: capabilitiesOf(wiring, log, follow),
        settings: settingsOf(settled.config, wiring, reads),
      }
    })

/**
 * `requireBound` with the store directories prepared, in the order owner
 * finding F10 (dogfood-2) requires. It runs after `settledTarget` refused
 * a state directory that is not a directory (owner finding F2), compared
 * a recorded binding with the configured target and then checked the
 * configured layout, so a mismatch fails with `TargetMismatch`, and a
 * refused layout with `LayoutRefused`, before any directory is read for
 * creation or created. Here the state directory and the configured ledger
 * directory are both judged, and only then is a missing one whose parent
 * exists made, mode 0700 (dogfood-1 finding; owner finding F7). Last the
 * binding is recorded at first use, or compared again. A refused ledger
 * directory so leaves no state directory, binding or git HOME.
 */
const boundInPreparedState: TargetPolicy = (stateDir, configured) =>
  Effect.gen(function* () {
    yield* preparedStoreDirectories([stateDir, ledgerDirOfTarget(configured)])
    return yield* requireBound(stateDir, configured)
  })

/**
 * {@link boundInPreparedState} for a command that never opens the ledger,
 * `task review` (correction 3, finding F3): only the state directory is
 * judged and made when missing, then the binding is recorded at first
 * use, or compared again. The ledger's directory is neither judged nor
 * made, so its absence, or its parent's, changes nothing.
 */
const boundInStateDirectory: TargetPolicy = (stateDir, configured) =>
  Effect.gen(function* () {
    yield* preparedStoreDirectories([stateDir])
    return yield* requireBound(stateDir, configured)
  })
