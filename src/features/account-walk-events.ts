// The walk's steps for an attempt's intent and finish and for a logged
// change (dogfood-40b1 rulings 2 and 3), apart from the kept trees' steps
// in account-walk-steps.ts. Production appends `Intended` before its
// start's `SnapshotKept` (batch I, attempt-intent.ts) and `Finished`
// before its end's (batch F, attempt-batch-f.ts): each is matched to its
// kept tree by operation id, at its own log position, and the next tree
// event must be that kept tree (review mxml0ey0-tof2hb F1). A change's kept
// tree is matched the same way to its own `ChangeRecorded`, which must come
// next (dogfood-40b2, re-gate mxmniwkq-g2b3o1 F1), and is consumed by it:
// each pairs with exactly one record, whose `to` is the kept tree (owner
// ruling R11, re-gate mxnw35x3-77oa45 F1).
import {
  Array as Arr,
  HashMap,
  Match,
  Option,
  Schema,
  String as Str,
} from "effect"
import {
  AccountRowKinds,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
import { AtEvent } from "../domain/account.ts"
import { ChangeRecorded } from "../domain/change-events.ts"
import {
  type Finished,
  type Intended,
  type LogPosition,
  SnapshotKept,
} from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { plainLink } from "./account-links.ts"
import { type Pending, pendingOf } from "./account-walk-pending.ts"
import {
  appended,
  excludeStep,
  type KeptChange,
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
        Str.empty,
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

/**
 * Whether `event` is the tree event `pending` awaits: the kept tree of its
 * operation's start or end, or its change's record.
 */
const keeps = (pending: Pending, event: ProjectEvent): boolean =>
  Schema.is(SnapshotKept)(event)
    ? keptAwaited(pending, event)
    : recordAwaited(pending, event)

/** Whether `event` is the record of the change `pending` awaits. */
const recordAwaited = (pending: Pending, event: ProjectEvent): boolean =>
  Schema.is(ChangeRecorded)(event) &&
  event.opId === pending.opId &&
  pending.stop.reason === UnsupportedReasons.ChangeSnapshotUnmatched

/** Whether `kept` is the start or end tree `pending` awaits. */
const keptAwaited = (pending: Pending, kept: SnapshotKept): boolean =>
  Match.valueTags(kept.point, {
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
 * A logged change: it consumes the change's kept tree no record has
 * consumed yet, which must be of its operation (owner ruling R11), so a
 * second record of one kept tree, or a record with none, stops the walk at
 * the record; its recorded `from` must be the chain's tree (ruling 2).
 */
export const changedBy = (
  state: WalkState,
  position: LogPosition,
  change: ChangeRecorded,
): WalkState =>
  Option.match(
    Option.all([
      state.chain,
      Option.filter(state.changeKept, (kept) => kept.opId === change.opId),
    ]),
    {
      onNone: () =>
        stopped(
          state,
          Option.isNone(state.chain)
            ? UnsupportedReasons.OpenNotKept
            : UnsupportedReasons.ChangeNotKept,
          position,
          Option.some(change.opId),
          Str.empty,
        ),
      onSome: ([chain, kept]) =>
        keptConsumed(
          { ...state, changeKept: Option.none() },
          position,
          change,
          chain,
        )(kept),
    },
  )

/**
 * The change's kept tree `kept` consumed by its record at `position`: the
 * record's `to` must be the kept tree, or the walk stops at the kept tree
 * (owner ruling R11); then, after the exclude-rules row the kept tree
 * deferred, if any, the change links the chain's tree to it.
 */
const keptConsumed =
  (
    state: WalkState,
    position: LogPosition,
    change: ChangeRecorded,
    chain: Revision,
  ) =>
  (kept: KeptChange): WalkState =>
    kept.snapshot.tree === change.to
      ? changeLinked(
          excludeStep(state, kept.position, kept.snapshot.excludeDigest),
          position,
          change,
          chain,
        )(kept.snapshot.tree)
      : stopped(
          state,
          UnsupportedReasons.ChangeSnapshotUnmatched,
          kept.position,
          Option.some(change.opId),
          `its record at ${String(position)} is to ${change.to}`,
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
