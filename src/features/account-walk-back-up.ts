// A back-up's request and completion are paired while the session's line
// advances over the same events as the session fold.
import { Array as Arr, Match, Option, String } from "effect"
import { AccountLink } from "../domain/account.ts"
import {
  AccountRowKinds,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
import type {
  BackedUp,
  BackUpRequested,
  LoggedEvent,
  LogPosition,
  SessionOpened,
} from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import { awaitedBy } from "./account-walk-events.ts"
import { emptyWalk, stopped, type WalkState } from "./account-walk-steps.ts"
import { backUpAccepted, backedUpBy } from "./session-current-tree.ts"
import { openLine, stepLine } from "./session-line.ts"
import type { SessionLine } from "./session-line-model.ts"

interface Held {
  readonly request: BackUpRequested
  readonly position: LogPosition
  readonly fromTree: Revision
}

interface RestoreWalk {
  readonly walk: WalkState
  readonly line: SessionLine
  readonly held: Option.Option<Held>
}

/** Walk every event, interposing the supported back-up pair. */
export const walkingWithBackUps = (
  opened: SessionOpened,
  events: ReadonlyArray<LoggedEvent>,
  ordinary: (state: WalkState, entry: LoggedEvent) => WalkState,
): WalkState => {
  const initial: RestoreWalk = {
    walk: emptyWalk,
    line: openLine(opened),
    held: Option.none(),
  }
  const walked = Arr.reduce(events, initial, restoreStep(ordinary))
  return finishRestore(walked)
}

/** A pending request at the end stops at the request itself. */
const finishRestore = (state: RestoreWalk): WalkState =>
  Option.isSome(state.walk.stop)
    ? state.walk
    : Option.match(state.held, {
        onNone: () => state.walk,
        onSome: (held) => unpaired(state.walk, held.position),
      })

/** An unpaired request stops the walk with only rows before it. */
const unpaired = (walk: WalkState, position: LogPosition): WalkState =>
  stopped(
    { ...walk, rows: Arr.filter(walk.rows, (row) => row.position < position) },
    UnsupportedReasons.BackUpRequested,
    position,
    Option.none(),
    String.empty,
  )

/** Judge completion against the line immediately before its event. */
const restoreStep =
  (ordinary: (state: WalkState, entry: LoggedEvent) => WalkState) =>
  (state: RestoreWalk, entry: LoggedEvent): RestoreWalk => {
    if (Option.isSome(state.walk.stop)) return state
    const stepped = Match.value(entry.event).pipe(
      Match.tag("BackUpRequested", (request) =>
        requestStep(state, entry.position, request),
      ),
      Match.tag("BackedUp", (result) =>
        completionStep(state, entry.position, result),
      ),
      Match.orElse(() => ({ ...state, walk: ordinary(state.walk, entry) })),
    )
    return { ...stepped, line: stepLine(state.line, entry.event) }
  }

/** The first request holds the chain's tree until completion. */
const requestStep = (
  state: RestoreWalk,
  position: LogPosition,
  request: BackUpRequested,
): RestoreWalk => {
  const walk = awaitedBy(state.walk, request)
  if (Option.isSome(walk.stop)) return { ...state, walk }
  if (Option.isSome(state.held) || request.sessionId !== state.line.sessionId) {
    return { ...state, walk: unpaired(walk, position) }
  }
  return Option.match(walk.chain, {
    onNone: () => ({ ...state, walk: unpaired(walk, position) }),
    onSome: (fromTree) => ({
      ...state,
      walk,
      held: Option.some({ request, position, fromTree }),
    }),
  })
}

/** Only a matching request and a line-accepted result complete the pair. */
const completionStep = (
  state: RestoreWalk,
  position: LogPosition,
  result: BackedUp,
): RestoreWalk => {
  const walk = awaitedBy(state.walk, result)
  if (Option.isSome(walk.stop)) return { ...state, walk }
  const matching = Option.filter(
    state.held,
    (held) =>
      backUpAccepted(state.line, result) && backedUpBy(result)(held.request),
  )
  return Option.match(matching, {
    onNone: () => ({
      ...state,
      walk: stopped(
        state.walk,
        UnsupportedReasons.BackUpResult,
        position,
        Option.none(),
        String.empty,
      ),
    }),
    onSome: (held) => completed({ ...state, walk }, position, held),
  })
}

/** Append the recorded restore tree even when the trees are equal. */
const completed = (
  state: RestoreWalk,
  position: LogPosition,
  held: Held,
): RestoreWalk => ({
  ...state,
  held: Option.none(),
  walk: {
    ...state.walk,
    chain: Option.some(held.request.tree),
    rows: Arr.append(state.walk.rows, backUpLink(position, held)),
  },
})

/** The link at completion holds the owner's recorded request details. */
const backUpLink = (position: LogPosition, held: Held): AccountLink =>
  new AccountLink({
    kind: AccountRowKinds.BackUp,
    position,
    opId: Option.none(),
    round: Option.none(),
    fromTree: held.fromTree,
    toTree: held.request.tree,
    transitions: Arr.empty(),
    backUp: {
      requestedAt: held.position,
      target: held.request.target,
      note: held.request.note,
      keepCount: held.request.keepCount,
    },
  })
