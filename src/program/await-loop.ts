// The wait of `tl await` (dogfood-21 owner ruling 7; coordinator plumbing
// design, section 2), over a log read and a UTC process listing that each
// round takes afresh. A round reads the log: an end record is printed, an
// owner's end fails. Then, unless the operation is awaited without a
// launcher check, one listing: a launcher gone (not listed, its start
// outside the slack, or a zombie) means one more read of the log, decisive
// because the launcher's end batch commits before it can exit, so an end
// it wrote is visible to any read that starts after it was seen gone. A
// listing that fails to read or decode counts toward `awaitPsFailureLimit`
// failures in a row. After each round's reads the timeout, if any, is
// checked; the sleep before the next round is the poll interval or the
// time left, whichever is shorter. A round under way is never interrupted,
// so a hung `ps` or a log read waiting on a busy database can outlast the
// deadline. Features decides what a listing means, the deadline, and the
// timeout or the sleep (`await-wait.ts`); this module reads, reads the
// clock, sleeps and acts on those decisions. Time and sleep come from
// Effect's `Clock`, so a test drives the loop with `TestClock`.
import { Clock, Duration, Effect, Match, Option, Result } from "effect"
import {
  type AwaitEndedByOwner,
  AwaitLauncherGone,
  type AwaitLivenessUnavailable,
  type AwaitTimedOut,
  type ListingVerdict,
  type WaitState,
} from "../domain/await.ts"
import type { AwaitedOperation } from "../domain/await-operation.ts"
import type { RecordedLauncher } from "../domain/launcher.ts"
import { opIdOf, settlingCommands } from "../features/await-operation.ts"
import {
  deadlineOf,
  initialWaitState,
  listingVerdict,
  nextPause,
  type WaitTerms,
} from "../features/await-wait.ts"
import { shellWord } from "../format/shell-word.ts"
import {
  type AwaitedResult,
  type AwaitReads,
  endedIn,
  listedProcesses,
} from "./await-reads.ts"

/**
 * The wait's fixed terms: the operation, its launcher when it is checked,
 * and what its timeout depends on.
 */
interface WaitPlan {
  readonly operation: AwaitedOperation
  readonly launcher: Option.Option<RecordedLauncher>
  readonly terms: WaitTerms
}

/** What a round's launcher check left: an end found, or the next state. */
interface Checked {
  readonly ended: Option.Option<AwaitedResult>
  readonly state: WaitState
}

/** The failures a wait can end with, besides the reads' own. */
export type AwaitFailure =
  | AwaitEndedByOwner
  | AwaitLauncherGone
  | AwaitLivenessUnavailable
  | AwaitTimedOut

/**
 * Waits on `operation` until its end is in the log, and gives its result
 * (see the module comment). With `launcher` none, no listing is ever
 * taken. Fails with the reads' failures, `AwaitEndedByOwner`,
 * `AwaitLauncherGone`, `AwaitLivenessUnavailable` or `AwaitTimedOut`.
 */
export const waitForEnd = <E>(
  reads: AwaitReads<E>,
  operation: AwaitedOperation,
  launcher: Option.Option<RecordedLauncher>,
  timeoutSeconds: Option.Option<number>,
) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis
    const terms = {
      opId: opIdOf(operation),
      deadline: deadlineOf(started, timeoutSeconds),
      timeoutSeconds,
    }
    const plan = { operation, launcher, terms }
    return yield* round(reads, plan, initialWaitState(Option.isSome(launcher)))
  })

/**
 * One round, then the timeout check and the next round. The rounds chain
 * through `Effect.flatMap`, never through a generator's `yield*`: the fiber
 * pops a `flatMap`'s continuation before it runs the effect the continuation
 * returns, so a wait of any length holds only the current round, where a
 * generator delegating to the next round would stay suspended on the fiber's
 * stack until the whole wait ended.
 */
const round = <E>(
  reads: AwaitReads<E>,
  plan: WaitPlan,
  state: WaitState,
): Effect.Effect<AwaitedResult, E | AwaitFailure> =>
  Effect.flatMap(roundChecked(reads, plan, state), (checked) =>
    Option.match(checked.ended, {
      onSome: (result) => Effect.succeed(result),
      onNone: () => nextRound(reads, plan, checked.state),
    }),
  )

/** A round's reads: the log, then the launcher check if it is made. */
const roundChecked = <E>(
  reads: AwaitReads<E>,
  plan: WaitPlan,
  state: WaitState,
): Effect.Effect<Checked, E | AwaitFailure> =>
  Effect.gen(function* () {
    const ended = yield* endedIn(yield* reads.readEvents, plan.operation)
    if (Option.isSome(ended)) return { ended, state }
    return yield* Option.match(plan.launcher, {
      onNone: () => Effect.succeed(stillWaiting(state)),
      onSome: (launcher) => launcherRound(reads, plan, state, launcher),
    })
  })

/** A round with no end found, the wait now in `state`. */
const stillWaiting = (state: WaitState): Checked => ({
  ended: Option.none(),
  state,
})

/**
 * The launcher check: one listing, judged by Features; a launcher seen
 * gone reads the log once more.
 */
const launcherRound = <E>(
  reads: AwaitReads<E>,
  plan: WaitPlan,
  state: WaitState,
  launcher: RecordedLauncher,
): Effect.Effect<Checked, E | AwaitFailure> =>
  Effect.gen(function* () {
    const listing = yield* Effect.result(listedProcesses(reads))
    const reasoned = Result.mapError(listing, (failure) => failure.reason)
    const verdict = yield* Effect.fromResult(
      listingVerdict(state, launcher, reasoned),
    )
    return yield* actedOn(reads, plan, state, verdict)
  })

/** The wait goes on in the verdict's state, or reads again when gone. */
const actedOn = <E>(
  reads: AwaitReads<E>,
  plan: WaitPlan,
  state: WaitState,
  verdict: ListingVerdict,
): Effect.Effect<Checked, E | AwaitFailure> =>
  Match.valueTags(verdict, {
    WaitState: (next) => Effect.succeed(stillWaiting(next)),
    LauncherSeenGone: () =>
      Effect.map(goneEnd(reads, plan), (result) => ({
        ended: Option.some(result),
        state,
      })),
  })

/**
 * The read after the launcher was seen gone: its end record is the result,
 * the owner's end fails as in the first read, and no end at all is
 * `AwaitLauncherGone` with the commands that settle the operation.
 */
const goneEnd = <E>(reads: AwaitReads<E>, plan: WaitPlan) =>
  Effect.gen(function* () {
    const ended = yield* endedIn(yield* reads.readEvents, plan.operation)
    return yield* Effect.fromOption(
      ended,
      () =>
        new AwaitLauncherGone({
          opId: plan.terms.opId,
          next: settlingCommands(plan.operation, shellWord),
        }),
    )
  })

/**
 * After a round: the pause, then the next round, chained by `flatMap` so
 * the pause's generator has ended before the next round starts (see
 * `round`).
 */
const nextRound = <E>(
  reads: AwaitReads<E>,
  plan: WaitPlan,
  state: WaitState,
): Effect.Effect<AwaitedResult, E | AwaitFailure> =>
  Effect.flatMap(paused(plan, state), () => round(reads, plan, state))

/**
 * The clock read, then Features' decision: the timeout's failure or the
 * sleep before the next round.
 */
const paused = (plan: WaitPlan, state: WaitState) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    const pause = yield* Effect.fromResult(nextPause(plan.terms, state, now))
    yield* Effect.sleep(Duration.millis(pause))
  })
