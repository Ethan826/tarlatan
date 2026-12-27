// `tl account` in production (dogfood-40b1 ruling 5): the configuration's
// state directory, its project log opened read-only and only when it is
// there (no log reads as no session), and git's HOME judged as `status`
// judges it, never made. It opens no ledger, takes no lock, settles
// nothing, reads no client home and no worktree, and writes nothing. Since
// dogfood-40b2 it reads the state directory's names, judges each by lstat
// and reads only regular files, without blocking or following a link
// (state-directory-read.ts, regular-file-read.ts).
import { Array as Arr, Effect, Option } from "effect"
import type { LoggedEvent, LogPosition } from "../domain/events.ts"
import type { SessionId } from "../domain/session.ts"
import { startGitBytes } from "../runtime/git.ts"
import { readRegularFile } from "../runtime/regular-file-read.ts"
import { listNames, regularFileAt } from "../runtime/state-directory-read.ts"
import type { LogReader } from "../runtime/state-read-types.ts"
import { openLogReader } from "../runtime/state-read.ts"
import { account } from "./account.ts"
import type { AccountStateFiles } from "./account-copies.ts"
import { accountGitWith } from "./account-git.ts"
import { gitHomePath, judgedGitHome } from "./git-home.ts"
import { busyTimeoutMillis } from "./production-capabilities.ts"
import { readConfiguration } from "./production-target.ts"

/**
 * The state directory's reads: names, lstat, and regular files only,
 * which `status` and `next` read the finding ledger with too (dogfood-54
 * ruling 9).
 */
export const accountStateFiles: AccountStateFiles = {
  listNames,
  regularFileAt,
  readRegularFile,
}

/**
 * The account of session `named`, or of the default session, for the
 * configuration at `configPath`, with the landing on `to` when given (see
 * the module comment). Fails when the configuration or the log cannot be
 * read, the log is stamped newer than this release knows, no session is
 * there, `named` is unknown, or `to` names no commit. git's HOME is judged
 * only when a link or a landing needs git, and an unusable one is a
 * failed read in the account (review mxml0ey0-tof2hb F3).
 */
export const productionAccount = (
  configPath: string,
  named: Option.Option<SessionId>,
  to: Option.Option<string> = Option.none(),
) =>
  Effect.gen(function* () {
    const { stateDir } = yield* readConfiguration(configPath)
    const logPath = `${stateDir}/log.sqlite`
    const reader = yield* openLogReader(logPath, busyTimeoutMillis)
    const home = gitHomePath(stateDir)
    return yield* account(
      {
        capabilities: {
          log: logOf(reader),
          prepareGit: preparedGit(home),
          stateFiles: accountStateFiles,
        },
        settings: { logPath, stateDir },
      },
      named,
      to,
    )
  })

/** The log's read; a log that is not there holds no event. */
const logOf = (reader: Option.Option<LogReader>) => ({
  readFrom: (position: LogPosition) =>
    Option.match(reader, {
      onNone: () => Effect.succeed<ReadonlyArray<LoggedEvent>>(Arr.empty()),
      onSome: (opened) => opened.readFrom(position),
    }),
})

/** The account's git once git's HOME at `home` is judged usable. */
const preparedGit = (home: string) =>
  Effect.as(
    Effect.flatMap(judgedGitHome(home), Effect.fromResult),
    accountGitWith(startGitBytes)(home),
  )
