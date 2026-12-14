// The walk's steps for an attempt's intent and finish and for a logged
// change (dogfood-40b1 rulings 2 and 3), apart from the kept trees' steps
// in account-walk-steps.ts. Production appends `Intended` before its
// start's `SnapshotKept` (batch I, attempt-intent.ts) and `Finished`
// before its end's (batch F, attempt-batch-f.ts): each is matched to its
// kept tree by operation id, at its own log position, and the next tree
// event must be that kept tree (review mxml0ey0-tof2hb F1).
import { Array as Arr, HashMap, Match, Option, Schema } from "effect"
import {
  AccountRowKinds,
  type UnsupportedReason,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
import { AtEvent, Unsupported } from "../domain/account.ts"
import type { ChangeRecorded } from "../domain/change-events.ts"
import {
  type Finished,
  type Intended,
  type LogPosition,
  SnapshotKept,
} from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { plainLink } from "./account-links.ts"
import {
  appended,
  type Pending,
  stopped,
  type WalkState,
} from "./account-walk-steps.ts"

/** An intent: it runs until it finishes, and awaits its kept start. */
export const intendedBy = (
  state: WalkState,
  position: LogPosition,
  intent: Intended,
): WalkState => ({
  ...state,
  steps: HashMap.set(state.steps, intent.opId, intent.step),
  running: Arr.append(
    state.running,
    new AtEvent({ position, opId: Option.some(intent.opId) }),
  ),
  pending: Option.some(
    pendingOf(UnsupportedReasons.StartNotKept, position, intent.opId),
  ),
})

/**
 * A finish of a running attempt: it no longer runs, and awaits its kept
 * end. A finish with no intent stops the walk.
 */
export const finishedBy = (
  state: WalkState,
  position: LogPosition,
  finish: Finished,
): WalkState =>
  HashMap.has(state.steps, finish.opId)
    ? {
        ...state,
        running: Arr.filter(
          state.running,
          (running) => !Option.contains(running.opId, finish.opId),
        ),
        pending: Option.some(
          pendingOf(UnsupportedReasons.EndNotKept, position, finish.opId),
        ),
      }
    : stopped(
        state,
        UnsupportedReasons.AttemptUnknown,
        position,
        Option.some(finish.opId),
        "",
      )

/**
 * The walk before a tree event `event`: with no kept tree awaited, as it
 * is; with the one `event` keeps, no longer awaiting; with another, stopped
 * at the event that awaited it (a start or an end tree not kept).
 */
export const awaitedBy = (state: WalkState, event: ProjectEvent): WalkState =>
  Option.match(state.pending, {
    onNone: () => state,
    onSome: (pending) =>
      keeps(pending, event)
        ? { ...state, pending: Option.none() }
        : { ...state, stop: Option.some(pending.stop) },
  })

/** The walk at the log's end: stopped at an awaiting event, if any. */
export const pendingStopped = (state: WalkState): WalkState =>
  Option.match(state.pending, {
    onNone: () => state,
    onSome: (pending) => ({ ...state, stop: Option.some(pending.stop) }),
  })

/** The kept tree awaited for `reason` by the event at `position`. */
const pendingOf = (
  reason: UnsupportedReason,
  position: LogPosition,
  opId: OpId,
): Pending => ({
  opId,
  stop: new Unsupported({
    reason,
    where: new AtEvent({ position, opId: Option.some(opId) }),
    detail: "",
  }),
})

/** Whether `event` keeps the tree `pending` awaits. */
const keeps = (pending: Pending, event: ProjectEvent): boolean =>
  Schema.is(SnapshotKept)(event) &&
  Match.valueTags(event.point, {
    KeptAtOpen: () => false,
    KeptAtStart: (start) =>
      start.opId === pending.opId &&
      pending.stop.reason === UnsupportedReasons.StartNotKept,
    KeptAtEnd: (end) =>
      end.opId === pending.opId &&
      pending.stop.reason === UnsupportedReasons.EndNotKept,
    KeptAtChange: () => false,
  })

/**
 * A logged change: its tree must have been kept and its recorded `from`
 * must be the chain's tree (ruling 2); then it links the chain's tree to
 * its kept tree.
 */
export const changedBy = (
  state: WalkState,
  position: LogPosition,
  change: ChangeRecorded,
): WalkState =>
  Option.match(
    Option.all([state.chain, HashMap.get(state.changes, change.opId)]),
    {
      onNone: () =>
        stopped(
          state,
          Option.isNone(state.chain)
            ? UnsupportedReasons.OpenNotKept
            : UnsupportedReasons.ChangeNotKept,
          position,
          Option.some(change.opId),
          "",
        ),
      onSome: ([chain, tree]) =>
        changeLinked(state, position, change, chain)(tree),
    },
  )

/**
 * The change's link from the chain's tree `chain`, or the stop when its
 * recorded `from` is another tree (a change recorded from the session's
 * current tree after a review that moved the chain).
 */
const changeLinked =
  (
    state: WalkState,
    position: LogPosition,
    change: ChangeRecorded,
    chain: Revision,
  ) =>
  (tree: Revision): WalkState =>
    chain === change.from
      ? appended(
          state,
          plainLink(
            AccountRowKinds.Change,
            position,
            Option.some(change.opId),
            chain,
          ),
        )(tree)
      : stopped(
          state,
          UnsupportedReasons.ChangeFromAnotherTree,
          position,
          Option.some(change.opId),
          `recorded from ${change.from}; the chain is at ${chain}`,
        )
