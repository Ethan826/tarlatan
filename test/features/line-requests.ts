// Shared log events for the session line and the restore hold tests
// (dogfood-8b): the requests and results of retry and back-up, the tree
// each review is handed, and the batches tarlatan's launches append.
// Attempt n has opId op-n and grant g-n, as in session-fixtures.ts.

// Shared log events for the session line and the restore hold tests
// (dogfood-8b): the requests and results of retry and back-up, the trees of
// each review, the open and each attempt's end, the kept-ref events at open
// and start, and the batches tarlatan's launches append.
// Attempt n has opId op-n and grant g-n, as in session-fixtures.ts.
import { Revision } from "../../src/domain/ids.ts"
import { String as Str } from "effect"
import {
  BackUpToOpen,
  BackUpToAttempt,
  RetryRequested,
  StepRetried,
  RetryIncomplete,
  RetryUnverified,
  type BackUpTarget,
  BackUpRequested,
  BackedUp,
  BackUpIncomplete,
  BackUpUnverified,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { opId, sessionId, treeA, hash, treeB } from "./session-fixtures.ts"
import { sessionRefPrefix } from "../../src/domain/kept-snapshots.ts"
import {
  KeptAtOpen,
  KeptRefSegments,
  KeptAtStart,
} from "../../src/domain/kept-points.ts"

/** The width of a revision in hexadecimal digits. */
const revisionDigits = 40

/**
 * The tree review n is handed: n in decimal, padded with zeros to a revision.
 */
export const reviewTree = (n: number) =>
  Revision.make(Str.padStart(revisionDigits, "0")(String(n)))

/** The back-up target of the open. */
export const toOpen = new BackUpToOpen()

/** The back-up target of attempt n. */
export const toAttempt = (n: number) => new BackUpToAttempt({ opId: opId(n) })

/** `retry` of attempt n, requested. */
export const retryRequested = (n: number) =>
  new RetryRequested({
    sessionId,
    endedOpId: opId(n),
    tree: treeA,
    excludeDigest: hash,
    note: "Run it again.",
  })

/** The retry of attempt n restored its start tree. */
export const stepRetried = (n: number) =>
  new StepRetried({ sessionId, endedOpId: opId(n) })

/** The retry of attempt n left `greeting.txt` different. */
export const retryIncomplete = (n: number) =>
  new RetryIncomplete({
    sessionId,
    endedOpId: opId(n),
    paths: ["greeting.txt"],
    messages: ["git clean -fd exited 1"],
  })

/** The retry of attempt n could not be verified. */
export const retryUnverified = (n: number) =>
  new RetryUnverified({
    sessionId,
    endedOpId: opId(n),
    reason: "the fresh snapshot could not be taken",
  })

/**
 * `back-up` to `target`, requested, keeping superseded corrections counted
 * when `keepCount`.
 */
export const backUpRequested = (target: BackUpTarget, keepCount = false) =>
  new BackUpRequested({
    sessionId,
    target,
    tree: treeA,
    excludeDigest: hash,
    keepCount,
    note: "Back up.",
  })

/** The back-up to `target` restored its tree. */
export const backedUp = (target: BackUpTarget) =>
  new BackedUp({ sessionId, target })

/** The back-up to `target` left `greeting.txt` different. */
export const backUpIncomplete = (target: BackUpTarget) =>
  new BackUpIncomplete({
    sessionId,
    target,
    paths: ["greeting.txt"],
    messages: [],
  })

/** The back-up to `target` could not be verified. */
export const backUpUnverified = (target: BackUpTarget) =>
  new BackUpUnverified({
    sessionId,
    target,
    reason: "the differing paths could not be read",
  })

/** A whole back-up to `target` that completed. */
export const backUp = (
  target: BackUpTarget,
  keepCount = false,
): ReadonlyArray<ProjectEvent> => [
  backUpRequested(target, keepCount),
  backedUp(target),
]

/**
 * A whole back-up to `target` that completed, its request restoring `tree`,
 * which becomes the session's current tree (dogfood-22 owner ruling 4).
 */
export const backUpOn = (
  target: BackUpTarget,
  tree: Revision,
  keepCount = false,
): ReadonlyArray<ProjectEvent> => [
  new BackUpRequested({
    sessionId,
    target,
    tree,
    excludeDigest: hash,
    keepCount,
    note: "Back up.",
  }),
  backedUp(target),
]

/** A whole retry of attempt n that completed. */
export const retried = (n: number): ReadonlyArray<ProjectEvent> => [
  retryRequested(n),
  stepRetried(n),
]

/** The tree the session opened on, as `session open` keeps it. */
export const openTree = treeB

/**
 * The tree attempt n left when it finished: n in decimal, padded with `e` to a
 * revision.
 */
export const endTree = (n: number) =>
  Revision.make(Str.padStart(revisionDigits, "e")(String(n)))

/**
 * The ref a point of the fixtures' session is kept on, as `keptRefName` names
 * it.
 */
export const keptRef = (path: string) => `${sessionRefPrefix(sessionId)}${path}`

/**
 * The `SnapshotKept(KeptAtOpen)` `session open` appends, on {@link openTree}.
 */
export const keptAtOpen = new SnapshotKept({
  sessionId,
  point: new KeptAtOpen(),
  tree: openTree,
  ref: keptRef(KeptRefSegments.Open),
  excludeDigest: hash,
})

/**
 * The `SnapshotKept(KeptAtStart)` of attempt n, on `tree`, appended last in
 * its batch I.
 */
export const keptAtStart = (n: number, tree: Revision) =>
  new SnapshotKept({
    sessionId,
    point: new KeptAtStart({ opId: opId(n) }),
    tree,
    ref: keptRef(`${opId(n)}/${KeptRefSegments.Start}`),
    excludeDigest: hash,
  })
