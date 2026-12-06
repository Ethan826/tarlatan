// The session model's back-up: the request it makes, the back-up itself and
// whether it supersedes a correction, and the endings a launch may have with
// their names and what a launch covers.
import { Option, Array as Arr, Schema, Formatter } from "effect"
import {
  type BackUpTarget,
  BackUpRequested,
  BackUpToOpen,
} from "../../src/domain/events.ts"
import { sessionId } from "./session-fixtures.ts"
import {
  backedUp,
  backUpIncomplete,
  backUpUnverified,
} from "./line-requests.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import {
  Success,
  ChangesRequested,
  Unclassified,
  Crashed,
} from "../../src/domain/outcomes.ts"
import {
  Coverage,
  type Covered,
  type Model,
  Weights,
  attemptN,
  attemptWith,
} from "./session-model-state.ts"
import {
  type Ending,
  chainOf,
  isCorrection,
  keptForTarget,
  logged,
  modelCurrent,
} from "./session-model-launch.ts"
import {
  type RestoreEnding,
  backUpNote,
  heldWith,
  requested,
} from "./session-model-retry.ts"

/**
 * The back-up request to `target`, carrying its kept tree; none when that tree
 * was not kept.
 */
export const backUpRequestOf = (
  model: Model,
  target: BackUpTarget,
  keepCount: boolean,
): Option.Option<BackUpRequested> =>
  Option.map(
    keptForTarget(model, target),
    (kept) =>
      new BackUpRequested({
        sessionId,
        target,
        tree: kept.tree,
        excludeDigest: kept.excludeDigest,
        keepCount,
        note: backUpNote,
      }),
  )

/**
 * The back-up by `request`: the request unless one is held, then its
 * result; a completed one puts the target's kept tree back in the work tree.
 */
export const backUpTo = (
  model: Model,
  request: BackUpRequested,
  ending: RestoreEnding,
): Model => {
  const asked = requested(model, request)
  return ending === "complete"
    ? {
        ...movedTo(
          logged(asked, [backedUp(request.target)]),
          request.target,
          request.keepCount,
        ),
        worktree: request.tree,
      }
    : ending === "incomplete"
      ? heldWith(
          logged(asked, [backUpIncomplete(request.target)]),
          backUpIncomplete(request.target),
        )
      : ending === "unverified"
        ? heldWith(
            logged(asked, [backUpUnverified(request.target)]),
            backUpUnverified(request.target),
          )
        : asked
}

/** The model's point a back-up target names. */
const pointOf = (model: Model, target: BackUpTarget): Option.Option<number> =>
  Schema.is(BackUpToOpen)(target)
    ? Option.none()
    : Option.map(attemptWith(model, target.opId), (a) => a.n)

/**
 * The attempts on the current line after `target`, which a back-up to it
 * supersedes.
 */
const supersededBy = (
  model: Model,
  target: BackUpTarget,
): ReadonlyArray<number> => {
  const stays = chainOf(model, pointOf(model, target))
  return Arr.filter(modelCurrent(model), (n) => !Arr.contains(stays, n))
}

/** Whether a back-up to `target` supersedes a correction. */
export const supersedesCorrection = (
  model: Model,
  target: BackUpTarget,
): boolean =>
  Arr.some(supersededBy(model, target), (n) =>
    Option.exists(attemptN(model, n), isCorrection),
  )

/**
 * `BackedUp`: the attempts on the current line after the target are
 * superseded now; without `keepCount` their corrections leave the count.
 * The position moves to the target, the rejection clears, and the
 * reviewed tree is the one the model had when the target finished.
 */
export const movedTo = (
  model: Model,
  target: BackUpTarget,
  keepCount: boolean,
): Model => {
  const point = pointOf(model, target)
  const superseded = supersededBy(model, target)
  return {
    ...model,
    position: point,
    rejected: false,
    counted: keepCount
      ? model.counted
      : Arr.filter(model.counted, (c) => !Arr.contains(superseded, c)),
    reviewed: Option.flatMap(point, (n) =>
      Option.flatMap(attemptN(model, n), (a) => a.reviewedAt),
    ),
    held: Option.none(),
  }
}

/** The endings a launch of `role` may have, with their weights. */
export const endings = (role: Role): ReadonlyArray<Ending> =>
  role === Roles.Reviewer
    ? [
        { outcome: Option.some(new Success()), weight: Weights.reviewClean },
        {
          outcome: Option.some(new ChangesRequested()),
          weight: Weights.changesAsked,
        },
        { outcome: Option.some(new Unclassified()), weight: Weights.unusable },
        { outcome: Option.none(), weight: Weights.endedByOwner },
      ]
    : [
        { outcome: Option.some(new Success()), weight: Weights.success },
        {
          outcome: Option.some(new Crashed({ signal: "SIGKILL" })),
          weight: Weights.unusable,
        },
        { outcome: Option.none(), weight: Weights.endedByOwner },
      ]

/**
 * The name of an ending in a failure message: its outcome as JSON, or the
 * owner's end.
 */
export const endingName = (ending: Ending): string =>
  Option.match(ending.outcome, {
    onNone: () => "ended by the owner",
    onSome: (outcome) => Formatter.formatJson(outcome),
  })

/** What a launch of `role` ending with `ending` covers. */
export const launchCovers = (
  role: Role,
  ending: Ending,
): ReadonlyArray<Covered> =>
  role === Roles.Corrector
    ? [Coverage.Correction]
    : Option.exists(ending.outcome, Schema.is(ChangesRequested))
      ? [Coverage.ChangesRequested]
      : []
