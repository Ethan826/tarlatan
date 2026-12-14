// `tl account` (dogfood-40b1): reads the whole log with `readLog`, the
// one thing it shares with `status` (ruling 5), selects the session and
// walks its chain in Features, reads each link in git, in order, then the
// base-to-final diff, and builds the account in Features. It is read-only:
// no ledger, no client home, no worktree read, no lock, no settle step and
// no snapshot; git's HOME is judged, never made, and only when a link
// needs git, an unusable HOME being a failed read of that link, so the
// account still prints (review mxml0ey0-tof2hb F3). After the first read
// that stops the account (missing, failed or undecodable, or a changed
// gitlink) no further git command runs (F2). An event that does not decode
// fails the whole account with the log's own error, before any row.
import { Array as Arr, Effect, Match, Option, Result, Schema } from "effect"
import { UnsupportedReasons } from "../domain/account-vocabularies.ts"
import {
  AccountLink,
  type AccountRow,
  LinkReadFailed,
} from "../domain/account.ts"
import type { LoggedEvent, LogPosition } from "../domain/events.ts"
import type { GitHomeRefused } from "../domain/git-home.ts"
import type { Revision } from "../domain/ids.ts"
import type { SessionId } from "../domain/session.ts"
import {
  accountOf,
  type LinkRead,
  readStops,
  type RowRead,
} from "../features/account.ts"
import { selectSession } from "../features/account-session.ts"
import { walkSession } from "../features/account-walk.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { type AccountGit, linkRead } from "./account-git.ts"
import { readLog } from "./command-start.ts"

/**
 * What the account reads with: the log's read, and git for a repository's
 * common directory once git's HOME has been judged usable.
 */
export interface AccountCapabilities<E> {
  /** The log's read, which `readLog` reads whole. */
  readonly log: {
    /** Every event after `position`, in order. */
    readonly readFrom: (
      position: LogPosition,
    ) => Effect.Effect<ReadonlyArray<LoggedEvent>, E>
  }
  /** git for a common directory, once git's HOME is judged usable. */
  readonly prepareGit: Effect.Effect<
    (commonDir: string) => AccountGit,
    GitHomeRefused
  >
}

/** The account's context: its capabilities and the log's path. */
export interface AccountContext<E> {
  readonly capabilities: AccountCapabilities<E>
  readonly settings: { readonly logPath: string }
}

/** The read of one link, from one tree to another. */
type ReadOf = (from: Revision, to: Revision) => Effect.Effect<LinkRead>

/** The reads so far, and whether one of them stopped the account. */
interface ReadsSoFar {
  readonly reads: ReadonlyArray<RowRead>
  readonly stopped: boolean
}

/**
 * The account of the session `named`, or of the open one, else the one
 * closed last (see the module comment). Fails with the log's own error,
 * `SessionUnknown` or `NoSessionToAccount`; a git read that fails, an
 * unusable git HOME among them, is a row of the account, never a failure.
 */
export const account = <E>(
  context: AccountContext<E>,
  named: Option.Option<SessionId>,
) =>
  Effect.gen(function* () {
    const read = yield* readLog(context.capabilities.log)
    const span = yield* Effect.fromResult(
      selectSession(read.logged, named, context.settings.logPath),
    )
    const walk = walkSession(span)
    const readOf = Arr.some(walk.rows, Schema.is(AccountLink))
      ? yield* gitReadOf(
          context.capabilities.prepareGit,
          span.opened.worktree.commonDir,
        )
      : unprepared
    const soFar = yield* Effect.reduce(walk.rows, noReads, nextRead(readOf))
    const baseToFinal = soFar.stopped
      ? Option.none<LinkRead>()
      : yield* finalRead(readOf, span.opened.baseRevision, walk.finalTree)
    return accountOf({ span, walk, reads: soFar.reads, baseToFinal })
  })

/** No read yet. */
const noReads = (): ReadsSoFar => ({ reads: [], stopped: false })

/**
 * The read of each link in the common directory `commonDir`, once git's
 * HOME is judged: when it is not usable, every read fails with
 * `ReadFailed`, naming the HOME and why.
 */
const gitReadOf = (
  prepareGit: AccountCapabilities<unknown>["prepareGit"],
  commonDir: string,
): Effect.Effect<ReadOf> =>
  Effect.map(Effect.result(prepareGit), (prepared) =>
    Result.match(prepared, {
      onFailure: (refused) => failingRead(homeUnusable(refused)),
      onSuccess: (git) => linkRead(git(commonDir), strictUtf8),
    }),
  )

/** A read that fails with `failed`, running no git command. */
const failingRead =
  (failed: LinkReadFailed): ReadOf =>
  () =>
    Effect.succeed(Result.fail(failed))

/** The failed read of a link when git's HOME is not usable. */
const homeUnusable = (refused: GitHomeRefused) =>
  new LinkReadFailed({
    reason: UnsupportedReasons.ReadFailed,
    detail:
      `git's HOME at ${refused.path} is not usable: ` +
      Arr.join(refused.reasons, ", "),
  })

/** The read when no row is a link, which no git command is run for. */
const unprepared: ReadOf = failingRead(
  new LinkReadFailed({
    reason: UnsupportedReasons.ReadFailed,
    detail: "git was not prepared",
  }),
)

/** The next row's read; none once a read has stopped the account. */
const nextRead =
  (readOf: ReadOf) =>
  (soFar: ReadsSoFar, row: AccountRow): Effect.Effect<ReadsSoFar> =>
    soFar.stopped
      ? Effect.succeed(soFar)
      : Effect.map(rowRead(readOf)(row), (read) => ({
          reads: Arr.append(soFar.reads, read),
          stopped: readStops(read.read),
        }))

/** The read of one row: its link's, or no change for an exclude row. */
const rowRead =
  (readOf: ReadOf) =>
  (row: AccountRow): Effect.Effect<RowRead> =>
    Match.valueTags(row, {
      AccountLink: (link) =>
        Effect.map(readOf(link.fromTree, link.toTree), (linked) => ({
          row,
          read: linked,
        })),
      ExcludeRulesChanged: () =>
        Effect.succeed({ row, read: Result.succeed([]) }),
    })

/** The read from the base to the final tree, when the walk reached one. */
const finalRead = (
  readOf: ReadOf,
  base: Revision,
  finalTree: Option.Option<Revision>,
): Effect.Effect<Option.Option<LinkRead>> =>
  Option.match(finalTree, {
    onNone: () => Effect.succeed(Option.none()),
    onSome: (tree) => Effect.map(readOf(base, tree), Option.some),
  })
