// The session's current tree (shared session record design, section 1;
// dogfood-22 owner ruling 4): where it comes from, stepped over the open
// session's events in log order, and the tree that source resolves to when
// the fold ends. Apart from the fold's other steps because it reads the line
// and the held restore as they were before the event.
import { Data, HashMap, Match, Option, Schema } from "effect"
import { BackUpRequested, RetryRequested } from "../domain/events.ts"
import type {
  BackedUp,
  ChangeRecorded,
  Finished,
  SnapshotKept,
  StepRetried,
} from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { SessionId } from "../domain/session.ts"
import { Roles } from "../domain/roles.ts"
import type { RestoreRequest, SessionState } from "../domain/session-state.ts"
import { sameTarget } from "./command-rules-exemptions.ts"
import { targetPosition } from "./session-line.ts"
import {
  attemptOf,
  isUnfinished,
  isWithdrawn,
  type LineAttempt,
} from "./session-line-model.ts"
import { openSessionOf } from "./session-phases.ts"
import { names, type OpenRunning } from "./session-running.ts"
import { usable } from "./step-outcome.ts"

/** The current tree is the tree the session opened on (`KeptAtOpen`). */
export class FromOpen extends Data.TaggedClass("FromOpen") {}

/** The current tree is attempt `opId`'s end tree (`KeptAtEnd`). */
export class FromEnd extends Data.TaggedClass("FromEnd")<{
  readonly opId: OpId
}> {}

/** The current tree is `tree`: a change's `to` or a restore's tree. */
export class FromTree extends Data.TaggedClass("FromTree")<{
  readonly tree: Revision
}> {}

/**
 * A restore completed that no held request of its own explains, so the tree
 * it put back is unknown and never guessed.
 */
export class FromUnknown extends Data.TaggedClass("FromUnknown") {}

/** Where the current tree comes from; see the members. */
export type TreeSource = FromOpen | FromEnd | FromTree | FromUnknown

/**
 * The source after one event of the open session (dogfood-22 owner ruling
 * 4), read with the line and the held restore of `open` as they were before
 * the event: the first `Finished` the line accepts of a usable
 * implementation or correction moves it to that attempt's end; a
 * `ChangeRecorded` to its `to`; a `StepRetried` or `BackedUp` the line
 * accepts to the tree of the held request it completes, or to unknown when
 * no held request of its command and its attempt or target is there. A
 * review, a `SnapshotTaken` and every other event change nothing.
 */
export const currentTreeStep = (
  open: OpenRunning,
  event: ProjectEvent,
): TreeSource =>
  Match.value(event).pipe(
    Match.tag("Finished", (finish) => afterFinish(open, finish)),
    Match.tag("ChangeRecorded", (change) => afterChange(open, change)),
    Match.tag("StepRetried", (retried) => afterRetry(open, retried)),
    Match.tag("BackedUp", (backedUp) => afterBackUp(open, backedUp)),
    Match.orElse(() => open.currentTree),
  )

/**
 * The kept trees a source resolves against, and only those: the open
 * session's latest `KeptAtOpen` tree and its latest `KeptAtEnd` tree for
 * each attempt. A change's tree is its `ChangeRecorded`'s `to` and a
 * start's is never read, so neither is held, and each step costs no copy
 * of the history (F4 of review mxbvqw33-4dt0dy).
 */
export interface KeptTrees {
  readonly open: Option.Option<Revision>
  readonly ends: HashMap.HashMap<OpId, Revision>
}

/** No tree kept yet. */
export const noKeptTrees = (): KeptTrees => ({
  open: Option.none(),
  ends: HashMap.empty(),
})

/**
 * The kept trees of the open session `sessionId` after `event`: its
 * `SnapshotKept` at its open, or at an attempt's end, replaces the tree
 * held there, the latest counting; another session's, and any other point
 * or event, changes nothing.
 */
export const keptStep = (
  sessionId: SessionId,
  kept: KeptTrees,
  event: ProjectEvent,
): KeptTrees =>
  Match.value(event).pipe(
    Match.tag("SnapshotKept", (snapshot) =>
      snapshot.sessionId === sessionId ? withKept(kept, snapshot) : kept,
    ),
    Match.orElse(() => kept),
  )

/** `kept` with `snapshot`'s tree held at its point, when it is held. */
const withKept = (kept: KeptTrees, snapshot: SnapshotKept): KeptTrees =>
  Match.valueTags(snapshot.point, {
    KeptAtOpen: () => ({ ...kept, open: Option.some(snapshot.tree) }),
    KeptAtEnd: (end) => ({
      ...kept,
      ends: HashMap.set(kept.ends, end.opId, snapshot.tree),
    }),
    KeptAtStart: () => kept,
    KeptAtChange: () => kept,
  })

/**
 * The tree the source resolves to when the fold ends: the open to the
 * session's latest `SnapshotKept(KeptAtOpen)` tree, an end to its
 * `SnapshotKept(KeptAtEnd)` tree, each none when not kept (never the base
 * revision), a change's or a restore's tree as it is, and unknown to none.
 */
export const resolvedTree = (open: OpenRunning): Option.Option<Revision> =>
  Match.valueTags(open.currentTree, {
    FromOpen: () => open.keptTrees.open,
    FromEnd: (end) => HashMap.get(open.keptTrees.ends, end.opId),
    FromTree: (known) => Option.some(known.tree),
    FromUnknown: () => Option.none<Revision>(),
  })

/**
 * The current tree of `state`: some only in `OpenNoAttempt` and a usable
 * `AwaitingHandoff` whose tree was kept, none in every other state (the
 * fold sets it so; design section 1).
 */
export const currentTreeOf = (state: SessionState): Option.Option<Revision> =>
  Option.flatMap(openSessionOf(state), (session) => session.currentTree)

/**
 * A `Finished` the line accepts (its attempt known, unfinished and not
 * withdrawn) of a usable implementation or correction: that attempt's end.
 */
const afterFinish = (open: OpenRunning, finish: Finished): TreeSource =>
  Option.match(
    Option.filter(attemptOf(open.line, finish.opId), (attempt) =>
      movesTree(open, attempt, finish),
    ),
    {
      onNone: () => open.currentTree,
      onSome: (attempt) => new FromEnd({ opId: attempt.opId }),
    },
  )

/** Whether an accepted finish of `attempt` makes its end the current tree. */
const movesTree = (
  open: OpenRunning,
  attempt: LineAttempt,
  finish: Finished,
): boolean =>
  isUnfinished(attempt) &&
  !isWithdrawn(open.line, attempt.opId) &&
  attempt.role !== Roles.Reviewer &&
  usable(attempt.role, finish.outcome)

/** A change of the open session: its `to`. */
const afterChange = (open: OpenRunning, change: ChangeRecorded): TreeSource =>
  names(open, change.sessionId) ? knownTree(change.to) : open.currentTree

/** The source of a known tree. */
const knownTree = (tree: Revision): TreeSource => new FromTree({ tree })

/**
 * A `StepRetried` the line accepts: the tree of the held `RetryRequested`
 * for the same attempt, else unknown.
 */
const afterRetry = (open: OpenRunning, retried: StepRetried): TreeSource =>
  retryAccepted(open, retried)
    ? requestTree(open, retriedBy(retried))
    : open.currentTree

/**
 * A `BackedUp` the line accepts: the tree of the held `BackUpRequested` for
 * the same target, else unknown.
 */
const afterBackUp = (open: OpenRunning, backedUp: BackedUp): TreeSource =>
  backUpAccepted(open, backedUp)
    ? requestTree(open, backedUpBy(backedUp))
    : open.currentTree

/**
 * Whether the line of the open session accepts `retried`: it names the
 * session, and its attempt is known, unfinished and not withdrawn.
 */
const retryAccepted = (open: OpenRunning, retried: StepRetried): boolean =>
  names(open, retried.sessionId) &&
  Option.exists(attemptOf(open.line, retried.endedOpId), (attempt) =>
    isRetriable(open, attempt),
  )

/** Whether `attempt` is unfinished and not withdrawn. */
const isRetriable = (open: OpenRunning, attempt: LineAttempt): boolean =>
  isUnfinished(attempt) && !isWithdrawn(open.line, attempt.opId)

/**
 * Whether the line of the open session accepts `backedUp`: it names the
 * session, and its target is a position the line can move to.
 */
const backUpAccepted = (open: OpenRunning, backedUp: BackedUp): boolean =>
  names(open, backedUp.sessionId) &&
  Option.isSome(targetPosition(open.line, backedUp.target))

/** Whether `request` is the retry `retried` completes. */
const retriedBy =
  (retried: StepRetried) =>
  (request: RestoreRequest): boolean =>
    Schema.is(RetryRequested)(request) &&
    request.endedOpId === retried.endedOpId

/** Whether `request` is the back-up `backedUp` completes. */
const backedUpBy =
  (backedUp: BackedUp) =>
  (request: RestoreRequest): boolean =>
    Schema.is(BackUpRequested)(request) &&
    sameTarget(request.target, backedUp.target)

/**
 * The tree of the held request `completes` accepts, or unknown when the
 * session holds none or another.
 */
const requestTree = (
  open: OpenRunning,
  completes: (request: RestoreRequest) => boolean,
): TreeSource =>
  Option.match(
    Option.filter(open.session.heldRestore, (held) => completes(held.request)),
    {
      onNone: () => new FromUnknown(),
      onSome: (held) => new FromTree({ tree: held.request.tree }),
    },
  )
