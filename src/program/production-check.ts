// `tl check` and `tl check waive` in production (dogfood-26 rulings 3 to 7):
// built as `task review` is, without the owner's shared ledger, which a
// check never reads or charges; the export over the snapshot runner with
// git's HOME in the state directory; each entry under `tl-test`'s holder,
// started by the Node on the client environment's `PATH` as a launch with
// test commands finds it, with `tl-test`'s two graces and an interruption
// watch of its own; the check's files on the local file system; and the
// output follower, started only for `--follow`.
import { Effect, Record } from "effect"
import type { ChangeNote } from "../domain/change-events.ts"
import { TestDidNotStart, testLimits } from "../domain/test-runs.ts"
import { type CheckFiles, checkFiles } from "../runtime/check-files.ts"
import { startGit } from "../runtime/git.ts"
import { runTestGroup, watchInterruptions } from "../runtime/test-group.ts"
import { runCheck } from "./check.ts"
import type { CheckContext, CheckOptions, RunEntry } from "./check-context.ts"
import { exportTreeWith } from "./check-export.ts"
import { followerOf } from "./check-follow.ts"
import { waiveCheck } from "./check-waive.ts"
import { gitHomePath } from "./git-home.ts"
import {
  type LedgerlessProduction,
  productionWithoutLedger,
} from "./production.ts"
import { foundNode } from "./test-programs.ts"

/** The owner's words for `tl check` in production, with `--follow`. */
export interface ProductionCheckOptions extends CheckOptions {
  readonly follow: boolean
}

/** The holder's script under tarlatan's root, as `tl-test` starts it. */
const holderScriptPath = "src/runtime/test-holder.ts"

/**
 * `tl check` for the configuration at `configPath`, with `--follow`
 * choosing the production `show`.
 */
export const productionCheck = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  options: ProductionCheckOptions,
) =>
  checkOverBuilt(
    productionWithoutLedger(configPath, environment, options.follow),
    checkFiles,
    options,
  )

/**
 * `tl check` over the production capabilities `built` gives, with the
 * check's files `files`, and `--follow` passed on to `followerOf` (C5 of
 * dogfood-27). {@link productionCheck} passes the real files; a test passes
 * files that count their reads, so it sees the follower read the output
 * only for `--follow`.
 */
export const checkOverBuilt = <E, R>(
  built: Effect.Effect<LedgerlessProduction, E, R>,
  files: CheckFiles,
  options: ProductionCheckOptions,
) =>
  Effect.flatMap(built, (production) =>
    runCheck(checkContextOf(production, files, options.follow), options),
  )

/** `tl check waive --note <reason>` for the configuration at `configPath`. */
export const productionWaive = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  note: ChangeNote,
) =>
  Effect.flatMap(
    productionWithoutLedger(configPath, environment, false),
    (built) => waiveCheck(checkContextOf(built, checkFiles, false), note),
  )

/**
 * A check's context over the production capabilities `built` and the
 * check's files `files`, its follower started only when `follow`
 * (correction F3 of review mxene088-rc78xu).
 */
const checkContextOf = (
  built: LedgerlessProduction,
  files: CheckFiles,
  follow: boolean,
): CheckContext => {
  const { capabilities, settings } = built
  return {
    capabilities: {
      ...capabilities,
      exportTree: exportTreeWith(startGit)(
        gitHomePath(settings.stateDir),
        settings.stateDir,
      ),
      runEntry: entryRunner(built),
      checkFiles: files,
      followEntry: followerOf(follow, files, capabilities.show),
    },
    settings: { stateDir: settings.stateDir, checks: built.config.checks },
  }
}

/**
 * One entry under the holder: Node found on the client environment's
 * `PATH` (a failure is `TestDidNotStart`), the holder's script under
 * tarlatan's root, `tl-test`'s graces, and a watch of its own, removed
 * when the entry ends.
 */
const entryRunner =
  (built: LedgerlessProduction): RunEntry =>
  (run, started) =>
    Effect.scoped(
      Effect.gen(function* () {
        const node = yield* nodeOf(built)
        const watch = yield* watchInterruptions
        const root = built.settings.testRoots.tarlatanRoot
        return yield* runTestGroup(
          {
            ...run,
            node,
            holderScript: `${root}/${holderScriptPath}`,
            graceAfterExitSeconds: testLimits.graceAfterExitSeconds,
            graceAtEndSeconds: testLimits.graceAtEndSeconds,
          },
          watch,
          started,
        )
      }),
    )

/** Node's real path, or `TestDidNotStart` naming why it was not found. */
const nodeOf = (built: LedgerlessProduction) =>
  Effect.mapError(
    Effect.flatMap(built.settings.testRoots.workingDirectory, (directory) =>
      foundNode(searchPathOf(built), directory),
    ),
    (failed) => new TestDidNotStart({ reason: `no Node: ${failed.reason}` }),
  )

/** The client environment's `PATH`, which Node is looked for on. */
const searchPathOf = (built: LedgerlessProduction) =>
  Record.get(built.capabilities.parentEnvironment, "PATH")
