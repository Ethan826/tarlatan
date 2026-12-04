// The session model's actions: launches, back-ups, reruns of a retried attempt
// and retries, as events the line property appends.
import { type Role } from "../../src/domain/roles.ts"
import { Array as Arr, Option, Schema } from "effect"
import {
  BackUpRequested,
  RetryRequested,
  BackUpToOpen,
} from "../../src/domain/events.ts"
import { opId } from "./session-fixtures.ts"
import {
  Coverage,
  type Covered,
  type Model,
  type ModelAction,
  type ModelAttempt,
  attemptWith,
} from "./session-model-state.ts"
import {
  backUpTo,
  endingName,
  endings,
  launchCovers,
  supersedesCorrection,
} from "./session-model-back-up.ts"
import {
  type RestoreEnding,
  firstEndings,
  launch,
  rerunEndings,
  restoreWeight,
  retry,
  retryRequestOf,
} from "./session-model-retry.ts"
import { isCorrection } from "./session-model-launch.ts"

/** One launch action per ending. */
export const launches = (role: Role): ReadonlyArray<ModelAction> =>
  Arr.map(endings(role), (ending) => ({
    name: `${role}: ${endingName(ending)}`,
    covers: launchCovers(role, ending),
    weight: ending.weight,
    retried: Option.none(),
    backedUp: Option.none(),
    apply: (model: Model) => launch(model, role, ending),
  }))

/** What a retry of `a` ending with `ending` covers, besides its rerun. */
const retryCovers = (
  a: ModelAttempt,
  ending: RestoreEnding,
): ReadonlyArray<Covered> =>
  ending !== "complete"
    ? []
    : isCorrection(a)
      ? [Coverage.RetryCompleted, Coverage.CorrectionRetried]
      : [Coverage.RetryCompleted]

/**
 * What a back-up by `request` ending with `ending` covers in `model`, besides
 * its rerun.
 */
const backUpCovers = (
  model: Model,
  request: BackUpRequested,
  ending: RestoreEnding,
): ReadonlyArray<Covered> =>
  ending === "complete" && supersedesCorrection(model, request.target)
    ? [
        request.keepCount
          ? Coverage.BackUpKeptCorrection
          : Coverage.BackUpRefundedCorrection,
      ]
    : []

/** The retry of `a` by `request` ending with `ending`, first or `rerun`. */
const retryAction = (
  a: ModelAttempt,
  request: RetryRequested,
  ending: RestoreEnding,
  rerun: boolean,
): ModelAction => ({
  name: `${rerun ? "retry again" : "retry"} of ${opId(a.n)}: ${ending}`,
  covers: rerun
    ? [Coverage.RetryRerun, ...retryCovers(a, ending)]
    : retryCovers(a, ending),
  weight: restoreWeight(ending),
  retried: Option.some(a.n),
  backedUp: Option.none(),
  apply: (m: Model) => retry(m, request, a.n, ending),
})

/** The name of a back-up action. */
const backUpName = (
  request: BackUpRequested,
  ending: RestoreEnding,
  rerun: boolean,
) => {
  const target = Schema.is(BackUpToOpen)(request.target)
    ? "open"
    : request.target.opId
  return (
    `${rerun ? "back-up again" : "back-up"} to ${target}` +
    `${request.keepCount ? " keeping" : ""}: ${ending}`
  )
}

/**
 * The back-up by `request` ending with `ending` in `model`, first or `rerun`.
 */
export const backUpAction = (
  model: Model,
  request: BackUpRequested,
  ending: RestoreEnding,
  rerun: boolean,
): ModelAction => ({
  name: backUpName(request, ending, rerun),
  covers: rerun
    ? [Coverage.BackUpRerun, ...backUpCovers(model, request, ending)]
    : backUpCovers(model, request, ending),
  weight: restoreWeight(ending),
  retried: Option.none(),
  backedUp: Option.some(request),
  apply: (m: Model) => backUpTo(m, request, ending),
})

/**
 * The rerun of a held retry, which names the same request, with each ending.
 */
const retryReruns = (
  model: Model,
  request: RetryRequested,
): ReadonlyArray<ModelAction> =>
  Option.match(attemptWith(model, request.endedOpId), {
    onNone: () => [],
    onSome: (a) =>
      Arr.map(rerunEndings, (ending) => retryAction(a, request, ending, true)),
  })

/**
 * The rerun of a held back-up, which names the same target and keep-count, with
 * each ending.
 */
const backUpReruns = (
  model: Model,
  request: BackUpRequested,
): ReadonlyArray<ModelAction> =>
  Arr.map(rerunEndings, (ending) => backUpAction(model, request, ending, true))

/** The rerun of the held `request`. */
export const rerunsOf = (
  model: Model,
  request: RetryRequested | BackUpRequested,
): ReadonlyArray<ModelAction> =>
  Schema.is(RetryRequested)(request)
    ? retryReruns(model, request)
    : backUpReruns(model, request)

/**
 * The first retry of the pending attempt `a`, with each ending; none when its
 * start was not kept.
 */
export const retries = (
  model: Model,
  a: ModelAttempt,
): ReadonlyArray<ModelAction> =>
  Option.match(retryRequestOf(model, a), {
    onNone: () => [],
    onSome: (request) =>
      Arr.map(firstEndings, (ending) => retryAction(a, request, ending, false)),
  })
