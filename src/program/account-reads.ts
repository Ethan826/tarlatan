// The git reads of `tl account`'s walk (dogfood-40b1 rulings 2 to 5),
// apart from account.ts so each stays short: git prepared once, only when
// a link or a landing needs it, an unusable HOME being a failed read of
// every link rather than a failure (review mxml0ey0-tof2hb F3); each
// link's read in row order until one stops the account, after which no
// git command runs (F2); then the base-to-final read; and the account the
// walk and those reads build, in Features.
import {
  Array as Arr,
  Effect,
  Match,
  Option,
  Result,
  Schema,
  String,
} from "effect"
import { UnsupportedReasons } from "../domain/account-vocabularies.ts"
import {
  type Account,
  AccountLink,
  type AccountRow,
  LinkReadFailed,
} from "../domain/account.ts"
import type { GitHomeRefused } from "../domain/git-home.ts"
import type { Revision } from "../domain/ids.ts"
import {
  accountOf,
  type LinkRead,
  readStops,
  type RowRead,
} from "../features/account.ts"
import type { SessionSpan } from "../features/account-session.ts"
import type { Walk } from "../features/account-walk.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { type AccountGit, linkRead } from "./account-git.ts"
import type { ReadOf } from "./account-landing.ts"

/** git for a common directory. */
export type GitFor = (commonDir: string) => AccountGit

/** git for the session, or why it cannot be used; none when not needed. */
export type PreparedGit = Option.Option<
  Result.Result<AccountGit, LinkReadFailed>
>

/** The account the walk built, and the base-to-final read it checked. */
export interface Walked {
  readonly account: Account
  readonly baseToFinal: Option.Option<LinkRead>
}

/** The reads so far, and whether one of them stopped the account. */
interface ReadsSoFar {
  readonly reads: ReadonlyArray<RowRead>
  readonly stopped: boolean
}

/** The failure of a read when git was not prepared: no link needed it. */
const unpreparedFailure = new LinkReadFailed({
  reason: UnsupportedReasons.ReadFailed,
  detail: "git was not prepared",
})

/**
 * git for `span`'s common directory, judged by `prepareGit` only when a
 * link of `walk` or a landing `to` needs it: when git's HOME is not
 * usable, the failed read every link then gives, naming the HOME and why.
 */
export const preparedFor = (
  prepareGit: Effect.Effect<GitFor, GitHomeRefused>,
  span: SessionSpan,
  walk: Walk,
  to: Option.Option<string>,
): Effect.Effect<PreparedGit> => {
  const prepared = Effect.map(Effect.result(prepareGit), usableGit(span))
  return needsGit(walk, to) ? prepared : Effect.succeed(Option.none())
}

/** git as prepared, or the failure of git never prepared. */
export const gitOrUnprepared = (
  git: PreparedGit,
): Result.Result<AccountGit, LinkReadFailed> =>
  Option.getOrElse(git, () => Result.fail(unpreparedFailure))

/** The read of each link with git as prepared. */
export const readerOf = (git: PreparedGit): ReadOf =>
  Result.match(gitOrUnprepared(git), {
    onFailure: failingRead,
    onSuccess: (usable) => linkRead(usable, strictUtf8),
  })

/**
 * The account the walk's rows build, each link read in order until one
 * stops it, then the base-to-final read when none did.
 */
export const walkedAccount = (
  span: SessionSpan,
  walk: Walk,
  readOf: ReadOf,
): Effect.Effect<Walked> =>
  Effect.gen(function* () {
    const soFar = yield* Effect.reduce(walk.rows, noReads, nextRead(readOf))
    const baseToFinal = soFar.stopped
      ? Option.none<LinkRead>()
      : yield* finalRead(readOf, span.opened.baseRevision, walk.finalTree)
    const built = accountOf({ span, walk, reads: soFar.reads, baseToFinal })
    return { account: built, baseToFinal }
  })

/** Whether a link of `walk`, or a landing `to`, needs git. */
const needsGit = (walk: Walk, to: Option.Option<string>): boolean =>
  Arr.some(walk.rows, Schema.is(AccountLink)) || Option.isSome(to)

/** git for the session's common directory, or why its HOME is unusable. */
const usableGit =
  (span: SessionSpan) =>
  (prepared: Result.Result<GitFor, GitHomeRefused>): PreparedGit =>
    Option.some(
      Result.mapBoth(prepared, {
        onFailure: homeUnusable,
        onSuccess: (git) => git(span.opened.worktree.commonDir),
      }),
    )

/** No read yet. */
const noReads = (): ReadsSoFar => ({ reads: Arr.empty(), stopped: false })

/** A read that fails with `failed`, running no git command. */
const failingRead =
  (failed: LinkReadFailed): ReadOf =>
  () =>
    Effect.succeed(Result.fail(failed))

/** The failed read of a link when git's HOME is not usable. */
const homeUnusable = (refused: GitHomeRefused) =>
  new LinkReadFailed({
    reason: UnsupportedReasons.ReadFailed,
    detail: String.ReducerConcat.combineAll([
      `git's HOME at ${refused.path} is not usable: `,
      Arr.join(refused.reasons, ", "),
    ]),
  })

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
        Effect.succeed({ row, read: Result.succeed(Arr.empty()) }),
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
