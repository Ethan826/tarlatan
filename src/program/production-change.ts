// `tl change` in production (dogfood-22 owner ruling 10, F18): the target
// settled as the owner's exits settle it, but with the ledger's directory
// never resolved, and the shared ledger never opened.
// Apart from production.ts, which builds the commands that pace launches.
import { Effect } from "effect"
import type { Scope } from "effect"
import { startGitBytes } from "../runtime/git.ts"
import { openProjectLog } from "../runtime/project-log.ts"
import { changeGitWith } from "./change-git.ts"
import { type ChangeContext, logChange, type ChangeOptions } from "./change.ts"
import { gitHomePath, preparedGitHome } from "./git-home.ts"
import {
  busyTimeoutMillis,
  capabilitiesOf,
  wiringOf,
} from "./production-capabilities.ts"
import { changeTarget } from "./change-target.ts"
import type { SessionCapabilities } from "./session-context.ts"
import { preparedStoreDirectories } from "./store-directory.ts"

/**
 * `tl change` for the configuration at `configPath` (`environment`
 * supplies `HOME` when no binding is recorded; the ledger is never
 * opened, so a busy, corrupt, newer or unreachable ledger does not stop
 * it, owner ruling F18). The target is settled with `changeTarget`, as
 * `exitTarget` settles `task ruling add`'s, but without resolving the
 * ledger's directory: the recorded target when bound, else the configured
 * one, the layout checked over the paths the command uses; no binding is
 * recorded (correction finding 1). Then the state directory is made,
 * mode 0700, when it is missing and its parent exists, git's HOME is
 * prepared and the log and lock opened in it, as the ledgerless commands
 * do (F3 of review mxbvqw33-4dt0dy), and {@link logChange} runs.
 */
export const productionChange = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  options: ChangeOptions,
): Effect.Effect<
  Effect.Success<ReturnType<typeof logChange>>,
  unknown,
  Scope.Scope
> =>
  Effect.gen(function* () {
    const { config, target } = yield* changeTarget(configPath, environment)
    const { stateDir } = config
    yield* preparedStoreDirectories([stateDir])
    const home = yield* preparedGitHome(gitHomePath(stateDir))
    const wiring = wiringOf(config, target, home, environment)
    const log = yield* openProjectLog(
      `${stateDir}/log.sqlite`,
      busyTimeoutMillis,
    )
    return yield* logChange(
      changeContextOf(capabilitiesOf(wiring, log, false), home, stateDir),
      options,
    )
  })

/**
 * The part of production's capabilities `tl change` uses, with its own
 * git work over the raw runner for the git `home`.
 */
const changeContextOf = (
  all: Omit<SessionCapabilities, "ledger">,
  home: string,
  stateDir: string,
): ChangeContext => ({
  capabilities: {
    log: all.log,
    lock: all.lock,
    stateFiles: all.stateFiles,
    newId: all.newId,
    checkWorktree: all.checkWorktree,
    handoffGit: all.handoffGit,
    keeper: all.keeper,
    readRegularFile: all.readRegularFile,
    changeGit: changeGitWith(startGitBytes)(home),
  },
  settings: { stateDir },
})
