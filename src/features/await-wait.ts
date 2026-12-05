// The decisions of `tl await`'s wait (dogfood-21 owner ruling 7;
// coordinator plumbing design, section 2), pure: where a wait starts, its
// deadline, what a listing means (the launcher alive resets the count of
// failed listings, not alive is gone, a failure counts and the
// `awaitPsFailureLimit`th in a row ends the wait with its reason), and,
// after a round's reads, either the timeout's failure or the sleep before
// the next round: the poll interval or the time left, whichever is
// shorter. Program reads the log, the listing and the clock, sleeps, and
// acts on what these decide.
import { Duration, Option, Result } from "effect"
import {
  AwaitLivenessUnavailable,
  AwaitTimedOut,
  awaitPollMillis,
  awaitPsFailureLimit,
  LauncherAlive,
  LauncherSeenGone,
  LauncherUnchecked,
  type ListingVerdict,
  LivenessUnknown,
  WaitState,
} from "../domain/await.ts"
import type { OpId } from "../domain/ids.ts"
import type { RecordedLauncher, TimedProcess } from "../domain/launcher.ts"
import { launcherAlive } from "./launcher-liveness.ts"

/** The wait's fixed terms that its timeout depends on. */
export interface WaitTerms {
  readonly opId: OpId
  readonly deadline: Option.Option<number>
  readonly timeoutSeconds: Option.Option<number>
}

/**
 * The state a wait starts in: no failed listing, and the launcher's
 * liveness unknown when it is checked, `LauncherUnchecked` when not.
 */
export const initialWaitState = (checked: boolean): WaitState =>
  new WaitState({
    failures: 0,
    last: checked ? new LivenessUnknown() : new LauncherUnchecked(),
  })

/**
 * The deadline, in `Clock` milliseconds, of a wait started at `started`
 * with `timeoutSeconds`; none without a timeout.
 */
export const deadlineOf = (
  started: number,
  timeoutSeconds: Option.Option<number>,
): Option.Option<number> =>
  Option.map(
    timeoutSeconds,
    (seconds) => started + Duration.toMillis(Duration.seconds(seconds)),
  )

/**
 * What a listing means for a wait in `state`: `listing` holds the decoded
 * rows, or the reason it failed to read or decode. The launcher alive is a
 * state with no failures and `LauncherAlive`; not alive is
 * `LauncherSeenGone`; a failure is a state with one more failure and
 * `LivenessUnknown`, or `AwaitLivenessUnavailable` with its reason when it
 * is the {@link awaitPsFailureLimit}th in a row.
 */
export const listingVerdict = (
  state: WaitState,
  launcher: RecordedLauncher,
  listing: Result.Result<ReadonlyArray<TimedProcess>, string>,
): Result.Result<ListingVerdict, AwaitLivenessUnavailable> =>
  Result.match(listing, {
    onSuccess: (rows) => Result.succeed(seen(launcher, rows)),
    onFailure: (reason) => failedListing(state, reason),
  })

/**
 * After a round's reads at `Clock` time `now`: `AwaitTimedOut`, with what
 * `state` last knew of the launcher, once the deadline is reached;
 * otherwise the milliseconds to sleep before the next round.
 */
export const nextPause = (
  terms: WaitTerms,
  state: WaitState,
  now: number,
): Result.Result<number, AwaitTimedOut> => {
  const left = Option.map(terms.deadline, (deadline) => deadline - now)
  return Option.exists(left, (millis) => millis <= 0)
    ? Result.fail(timedOut(terms, state))
    : Result.succeed(sleepMillis(left))
}

/** A listing that was read and decoded: alive or gone. */
const seen = (
  launcher: RecordedLauncher,
  rows: ReadonlyArray<TimedProcess>,
): ListingVerdict =>
  launcherAlive(launcher, rows)
    ? new WaitState({ failures: 0, last: new LauncherAlive() })
    : new LauncherSeenGone()

/** One more failed listing; see {@link listingVerdict}. */
const failedListing = (
  state: WaitState,
  reason: string,
): Result.Result<ListingVerdict, AwaitLivenessUnavailable> =>
  state.failures + 1 >= awaitPsFailureLimit
    ? Result.fail(new AwaitLivenessUnavailable({ reason }))
    : Result.succeed(
        new WaitState({
          failures: state.failures + 1,
          last: new LivenessUnknown(),
        }),
      )

/** The poll interval, or the time left when that is shorter. */
const sleepMillis = (left: Option.Option<number>): number =>
  Option.match(left, {
    onNone: () => awaitPollMillis,
    onSome: (millis) => Math.min(millis, awaitPollMillis),
  })

/** The timeout's failure with what the wait last knew of the launcher. */
const timedOut = (terms: WaitTerms, state: WaitState) =>
  new AwaitTimedOut({
    opId: terms.opId,
    timeoutSeconds: Option.getOrElse(terms.timeoutSeconds, () => 0),
    launcher: state.last,
  })
