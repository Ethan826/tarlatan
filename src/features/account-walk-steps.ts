// The steps of `tl account`'s walk (dogfood-40b1 rulings 2 and 3) for a
// kept tree, apart from account-walk.ts, which folds them, and from the
// steps of an intent, a finish and a logged change
// (account-walk-events.ts): the state they share, a stop, a kept tree, a
// link appended and a gap row.
import { Array as Arr, HashMap, Match, Option, String } from "effect"
import {
  AccountRowKinds,
  type UnsupportedReason,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
import {
  type AccountLink,
  type AccountRow,
  AtEvent,
  Unsupported,
} from "../domain/account.ts"
import type { LogPosition, SnapshotKept } from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import type { Step } from "../domain/roles.ts"
import type { Sha256 } from "../domain/session.ts"
import { attemptLink, excludeRow, plainLink } from "./account-links.ts"
import { changeAwaited, type Pending } from "./account-walk-pending.ts"

export type { Pending } from "./account-walk-pending.ts"

/** A change's kept tree: its operation, where, and the event (keptBy). */
export interface KeptChange {
  readonly opId: OpId
  readonly position: LogPosition
  readonly snapshot: SnapshotKept
}

/**
 * What the walk has read so far: the chain's tree (none before the tree
 * kept at open), the last kept tree's exclude digest, each attempt's kept
 * start and end, the change's kept tree no record has consumed yet (each
 * pairs with exactly one record; owner ruling R11), each attempt's step,
 * the intents not yet finished, the kept tree an intent or a finish
 * awaits, the rows and the stop.
 */
export interface WalkState {
  readonly chain: Option.Option<Revision>
  readonly digest: Option.Option<Sha256>
  readonly starts: HashMap.HashMap<OpId, Revision>
  readonly ends: HashMap.HashMap<OpId, Revision>
  readonly changeKept: Option.Option<KeptChange>
  readonly steps: HashMap.HashMap<OpId, Step>
  readonly running: ReadonlyArray<AtEvent>
  readonly pending: Option.Option<Pending>
  readonly rows: ReadonlyArray<AccountRow>
  readonly stop: Option.Option<Unsupported>
}

/** The walk before any event. */
export const emptyWalk: WalkState = {
  chain: Option.none(),
  digest: Option.none(),
  starts: HashMap.empty(),
  ends: HashMap.empty(),
  changeKept: Option.none(),
  steps: HashMap.empty(),
  running: Arr.empty(),
  pending: Option.none(),
  rows: Arr.empty(),
  stop: Option.none(),
}

/** `state` stopped for `reason` at the event at `position`. */
export const stopped = (
  state: WalkState,
  reason: UnsupportedReason,
  position: LogPosition,
  opId: Option.Option<OpId>,
  detail: string,
): WalkState => ({
  ...state,
  stop: Option.some(
    new Unsupported({ reason, where: new AtEvent({ position, opId }), detail }),
  ),
})

/**
 * A tree kept at `position`: an exclude-rules row first when its digest
 * differs from the last kept tree's, then its point's step. A change's
 * tree only awaits its record: its exclude-rules row comes once that
 * record matches it, so a walk that stops at an unmatched change's tree
 * keeps no row of it (review mxnbusg2-bevhyn F8). `base` is the session's
 * base, the start of the link to the tree kept at open.
 */
export const keptBy = (
  base: Revision,
  state: WalkState,
  position: LogPosition,
  kept: SnapshotKept,
): WalkState => {
  const excluded = (): WalkState =>
    excludeStep(state, position, kept.excludeDigest)
  const opened = plainLink(
    AccountRowKinds.PresentAtOpen,
    position,
    Option.none(),
    base,
  )
  return Match.valueTags(kept.point, {
    KeptAtOpen: () => appended(excluded(), opened)(kept.tree),
    KeptAtStart: (start) =>
      startBy(excluded(), position, start.opId, kept.tree),
    KeptAtEnd: (end) => endBy(excluded(), position, end.opId, kept.tree),
    KeptAtChange: ({ opId }) => ({
      ...state,
      changeKept: Option.some({ opId, position, snapshot: kept }),
      pending: Option.some(changeAwaited(position, opId)),
    }),
  })
}

/** `state` with the row `rowTo(tree)` appended and the chain at `tree`. */
export const appended =
  (state: WalkState, rowTo: (tree: Revision) => AccountLink) =>
  (tree: Revision): WalkState => ({
    ...state,
    rows: Arr.append(state.rows, rowTo(tree)),
    chain: Option.some(tree),
  })

/**
 * An attempt's start, after its intent: a gap row when it is not the
 * chain's tree.
 */
const startBy = (
  state: WalkState,
  position: LogPosition,
  opId: OpId,
  tree: Revision,
): WalkState =>
  Option.isNone(state.chain) || !HashMap.has(state.steps, opId)
    ? stopped(
        state,
        Option.isNone(state.chain)
          ? UnsupportedReasons.OpenNotKept
          : UnsupportedReasons.AttemptUnknown,
        position,
        Option.some(opId),
        String.empty,
      )
    : {
        ...gapTo(state, position, opId, tree),
        starts: HashMap.set(state.starts, opId, tree),
      }

/**
 * An attempt's end: the link from its kept start, by its role, after a gap
 * row when the start is not the chain's tree.
 */
const endBy = (
  state: WalkState,
  position: LogPosition,
  opId: OpId,
  tree: Revision,
): WalkState => {
  const start = HashMap.get(state.starts, opId)
  const step = HashMap.get(state.steps, opId)
  return Option.match(Option.all([start, step]), {
    onNone: () => unlinkedEnd(state, position, opId),
    onSome: endLinked(state, position, opId, tree),
  })
}

/** The attempt's link from its kept start to `tree`, after any gap row. */
const endLinked =
  (state: WalkState, position: LogPosition, opId: OpId, tree: Revision) =>
  ([start, step]: readonly [Revision, Step]): WalkState => {
    const gapped = gapTo(state, position, opId, start)
    const link = attemptLink(position, opId, step, start)
    return {
      ...appended(gapped, link)(tree),
      ends: HashMap.set(state.ends, opId, tree),
    }
  }

/**
 * The stop at an end tree that cannot be linked: its attempt has no
 * intent, or its start was never kept.
 */
const unlinkedEnd = (
  state: WalkState,
  position: LogPosition,
  opId: OpId,
): WalkState =>
  stopped(
    state,
    HashMap.has(state.steps, opId)
      ? UnsupportedReasons.StartNotKept
      : UnsupportedReasons.AttemptUnknown,
    position,
    Option.some(opId),
    String.empty,
  )

/**
 * `state` with the chain at `tree`, after a gap row "between steps,
 * unlogged" from the chain's tree when the two differ (ruling 2).
 */
const gapTo = (
  state: WalkState,
  position: LogPosition,
  opId: OpId,
  tree: Revision,
): WalkState =>
  Option.match(
    Option.filter(state.chain, (chain) => chain !== tree),
    {
      onNone: () => ({ ...state, chain: Option.some(tree) }),
      onSome: (chain) =>
        appended(
          state,
          plainLink(
            AccountRowKinds.Unlogged,
            position,
            Option.some(opId),
            chain,
          ),
        )(tree),
    },
  )

/** An exclude-rules row when `digest` differs from the last kept one's. */
export const excludeStep = (
  state: WalkState,
  position: LogPosition,
  digest: Sha256,
): WalkState => ({
  ...state,
  digest: Option.some(digest),
  rows: Option.match(
    Option.filter(state.digest, (last) => last !== digest),
    {
      onNone: () => state.rows,
      onSome: (last) =>
        Arr.append(state.rows, excludeRow(position, last, digest)),
    },
  ),
})
