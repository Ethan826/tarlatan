// `tl account` (dogfood-40b1): reads the whole log with `readLog`, the
// one thing it shares with `status` (ruling 5), selects the session and
// walks its chain in Features, reads each link in git, in order, then the
// base-to-final diff (account-reads.ts), and builds the account in
// Features. It is read-only: no ledger, no client home, no worktree read,
// no lock, no settle step and no snapshot; git's HOME is judged, never
// made, and only when a link or a landing needs git. An event that does
// not decode fails the whole account with the log's own error, before any
// row. Since dogfood-40b2 it then reads, from the state directory alone,
// what justified each correction (account-correction-reads.ts), and with
// `--to <rev>` resolves the landed commit before any link is read and
// compares its own diff with the session's (account-landing.ts).
import { Effect, Option, type Result } from "effect"
import type { Account, LinkReadFailed } from "../domain/account.ts"
import type { LandingRefused } from "../domain/account-landing.ts"
import type { LoggedEvent, LogPosition } from "../domain/events.ts"
import type { GitHomeRefused } from "../domain/git-home.ts"
import type { SessionId } from "../domain/session.ts"
import {
  correctionNeeds,
  reachedRows,
} from "../features/account-corrections.ts"
import { justifiedAccount } from "../features/account-justified.ts"
import { type SessionSpan, selectSession } from "../features/account-session.ts"
import { type Walk, walkSession } from "../features/account-walk.ts"
import type { AccountStateFiles } from "./account-copies.ts"
import {
  type CorrectionReads,
  correctionReads,
} from "./account-correction-reads.ts"
import type { AccountGit } from "./account-git.ts"
import {
  landedOn,
  type LandingTarget,
  landingTarget,
} from "./account-landing.ts"
import {
  gitOrUnprepared,
  type PreparedGit,
  preparedFor,
  readerOf,
  walkedAccount,
} from "./account-reads.ts"
import { readLog } from "./command-start.ts"

/**
 * What the account reads with: the log's read, git for a repository's
 * common directory once git's HOME has been judged usable, and the state
 * directory's files, for the findings copies and the stopped reviews'
 * handoffs (dogfood-40b2).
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
  /** The state directory's names and regular files, read only. */
  readonly stateFiles: AccountStateFiles
}

/**
 * The account's context: its capabilities, the log's path and the state
 * directory the findings copies are in.
 */
export interface AccountContext<E> {
  readonly capabilities: AccountCapabilities<E>
  readonly settings: { readonly logPath: string; readonly stateDir: string }
}

/**
 * The account of the session `named`, or of the open one, else the one
 * closed last, with the landing on `to` when given (see the module
 * comment). Fails with the log's own error, `SessionUnknown`,
 * `NoSessionToAccount` or `LandingRefused`; a git read that fails, an
 * unusable git HOME among them, is a row of the account, never a failure.
 */
export const account = <E>(
  context: AccountContext<E>,
  named: Option.Option<SessionId>,
  to: Option.Option<string> = Option.none(),
) =>
  Effect.gen(function* () {
    const read = yield* readLog(context.capabilities.log)
    const span = yield* Effect.fromResult(
      selectSession(read.logged, named, context.settings.logPath),
    )
    const walk = walkSession(span)
    const git = yield* preparedFor(
      context.capabilities.prepareGit,
      span,
      walk,
      to,
    )
    const target = yield* targetOf(git, to)
    const walked = yield* walkedAccount(span, walk, readerOf(git))
    const justified = yield* justifiedOf(context, span, walk, walked.account)
    return yield* Option.match(target, {
      onNone: () => Effect.succeed(justified),
      onSome: (landing) =>
        landedOn(justified, landing, walked.baseToFinal, readerOf(git)),
    })
  })

/** The landing `to` names, resolved; none without `--to`. */
const targetOf = (
  git: PreparedGit,
  to: Option.Option<string>,
): Effect.Effect<Option.Option<LandingTarget>, LandingRefused> =>
  Effect.transposeOption(Option.map(to, resolvedWith(gitOrUnprepared(git))))

/** The landing `revision` names, resolved with `git`. */
const resolvedWith =
  (git: Result.Result<AccountGit, LinkReadFailed>) =>
  (revision: string): Effect.Effect<LandingTarget, LandingRefused> =>
    landingTarget(git, revision)

/**
 * `account` with what justified each row: the findings and copy of every
 * correction the walk reached, a correction that changed no path and so
 * has no row among them (review mxnbusg2-bevhyn F3), read from the state
 * directory, then judged in Features.
 */
const justifiedOf = <E>(
  context: AccountContext<E>,
  span: SessionSpan,
  walk: Walk,
  account: Account,
): Effect.Effect<Account> =>
  Effect.map(
    correctionReads(
      context.capabilities.stateFiles,
      context.settings.stateDir,
      correctionNeeds(span, reachedRows(walk.rows, account.stop)),
    ),
    justifiedWith(account, span),
  )

/** `account` justified with what was read for its corrections. */
const justifiedWith =
  (account: Account, span: SessionSpan) =>
  (read: CorrectionReads): Account =>
    justifiedAccount(account, {
      span,
      corrections: read.reads,
      problems: read.problems,
    })
