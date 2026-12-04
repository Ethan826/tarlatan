// The session model's action groups: the groups of actions a run may take next,
// and whether the last action was a retry.
import { Array as Arr, Option, Schema } from "effect"
import { Roles } from "../../src/domain/roles.ts"
import { maxCorrections } from "../../src/features/correction-limit.ts"
import { rejected, sessionId } from "./session-fixtures.ts"
import {
  BackUpRequested,
  type BackUpTarget,
  RoundsGranted,
  StepRetried,
} from "../../src/domain/events.ts"
import {
  type ActionGroup,
  Coverage,
  type Model,
  type ModelAction,
  type ModelAttempt,
  attemptN,
  Weights,
} from "./session-model-state.ts"
import {
  backUpAction,
  launches,
  rerunsOf,
  retries,
} from "./session-model-actions.ts"
import {
  askedForChanges,
  isUsable,
  logged,
  modelTargets,
  pending,
} from "./session-model-launch.ts"
import { firstEndings } from "./session-model-retry.ts"
import { backUpRequestOf } from "./session-model-back-up.ts"

/**
 * The actions tarlatan's rules allow in the model's state (dogfood-8b
 * task, "Tests"), in weighted groups: the test picks a group, then an
 * action of it, each by its weight. Empty groups are left out. While a
 * restore is held, only its rerun, which names the same request and
 * appends only a result. In `Interrupted`, a retry. Otherwise: the launch
 * the awaited handoff allows (a correction only below the limit);
 * `reject` of a usable attempt; `rounds grant`; and a back-up to each
 * target with and without keep-count.
 */
export const actionGroupsOf = (model: Model): ReadonlyArray<ActionGroup> =>
  Arr.filter(groupsNow(model), (it) => Arr.isReadonlyArrayNonEmpty(it.actions))

/**
 * The attempt awaiting its handoff, none when the state is rejected or at the
 * open.
 */
const awaitedAttempt = (model: Model): Option.Option<ModelAttempt> =>
  model.rejected
    ? Option.none()
    : Option.flatMap(model.position, (n) => attemptN(model, n))

/**
 * The launches the state allows: an implementation from the open, a review
 * after a usable change, a correction after a review asking for changes
 * below the limit; none while rejected.
 */
const launchesNow = (model: Model): ReadonlyArray<ModelAction> =>
  model.rejected
    ? []
    : Option.match(awaitedAttempt(model), {
        onNone: () => launches(Roles.Implementer),
        onSome: (a) => launchesAfter(model, a),
      })

/** The launches after the awaited attempt `a`. */
const launchesAfter = (
  model: Model,
  a: ModelAttempt,
): ReadonlyArray<ModelAction> =>
  !isUsable(a)
    ? []
    : a.role !== Roles.Reviewer
      ? launches(Roles.Reviewer)
      : askedForChanges(a) && belowLimit(model)
        ? launches(Roles.Corrector)
        : []

/** `reject` of the awaited attempt when it is usable. */
const rejectionsNow = (model: Model): ReadonlyArray<ModelAction> =>
  Option.exists(awaitedAttempt(model), isUsable) ? [rejectAction] : []

/**
 * Whether a correction may still run: the corrections counted are below the
 * limit.
 */
const belowLimit = (model: Model): boolean =>
  Arr.length(model.counted) < maxCorrections + model.grants

/** `reject` of the attempt awaiting its handoff. */
const rejectAction: ModelAction = {
  name: "reject",
  covers: [Coverage.Rejection],
  weight: 1,
  retried: Option.none(),
  backedUp: Option.none(),
  apply: (model) =>
    Option.match(model.position, {
      onNone: () => model,
      onSome: (n) => ({ ...logged(model, [rejected(n)]), rejected: true }),
    }),
}

/** The first back-ups by `request`, with each ending. */
const firstBackUps = (
  model: Model,
  request: BackUpRequested,
): ReadonlyArray<ModelAction> =>
  Arr.map(firstEndings, (ending) => backUpAction(model, request, ending, false))

/**
 * A back-up to `target` with and without keep-count, with each ending; none
 * when its tree was not kept.
 */
const backUpsTo = (
  model: Model,
  target: BackUpTarget,
): ReadonlyArray<ModelAction> =>
  Arr.flatMap([false, true], (keepCount) =>
    Option.getOrElse(
      Option.map(backUpRequestOf(model, target, keepCount), (request) =>
        firstBackUps(model, request),
      ),
      () => [],
    ),
  )

/** `rounds grant 1`. */
const grantAction: ModelAction = {
  name: "rounds grant",
  covers: [],
  weight: 1,
  retried: Option.none(),
  backedUp: Option.none(),
  apply: (m) => ({
    ...logged(m, [
      new RoundsGranted({ sessionId, count: 1, note: "One more." }),
    ]),
    grants: m.grants + 1,
  }),
}

/**
 * The `StepRetried` the model's log ends with, if its last action withdrew an
 * attempt.
 */
export const justRetried = (model: Model): Option.Option<StepRetried> =>
  Option.filter(Arr.last(model.events), Schema.is(StepRetried))

/** A group of `actions` with `weight`. */
const group = (
  weight: number,
  actions: ReadonlyArray<ModelAction>,
): ActionGroup => ({ weight, actions })

/** The groups of the state's actions, before the empty ones are left out. */
const groupsNow = (model: Model): ReadonlyArray<ActionGroup> =>
  Option.match(model.held, {
    onSome: (held) => [
      group(Weights.restoreGroup, rerunsOf(model, held.request)),
    ],
    onNone: () =>
      Option.match(pending(model), {
        onSome: (a) => [group(Weights.restoreGroup, retries(model, a))],
        onNone: () => [
          group(Weights.launchGroup, launchesNow(model)),
          group(Weights.rejectGroup, rejectionsNow(model)),
          group(Weights.grantGroup, [grantAction]),
          group(
            Weights.backUpGroup,
            Arr.flatMap(modelTargets(model), (target) =>
              backUpsTo(model, target),
            ),
          ),
        ],
      }),
  })
