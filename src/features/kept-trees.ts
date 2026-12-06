// The kept trees the session's commands read from the log (v0.2.0 design,
// "What is kept", "Back-up"; dogfood-8c owner ruling 5): whether a
// `SnapshotKept` keeps the open session's tree at a point, the point a
// back-up target restores, the kept snapshot of that point, and the
// back-up targets whose tree was not kept. One predicate, `isKeptAt`,
// serves `back-up`'s lookup, `retry`'s, and status's `noKeptEndTree` and
// `noKeptBackUpTree`, so they cannot disagree on which snapshot counts.
// Pure.
import { Array as Arr, Match, Option, Schema } from "effect"
import { SnapshotKept } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import {
  KeptAtChange,
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptPoint,
} from "../domain/kept-points.ts"
import { Roles } from "../domain/roles.ts"
import type { SessionId } from "../domain/session.ts"
import type { BackUpTarget } from "../domain/session-commands.ts"
import type { OpenSession, SessionAttempt } from "../domain/session-state.ts"

/** Every `SnapshotKept` in `events`, of every session, in log order. */
export const keptSnapshotsIn = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<SnapshotKept> => Arr.filter(events, Schema.is(SnapshotKept))

/**
 * Whether `kept` keeps session `sessionId`'s tree at `point`. A snapshot
 * of another session never counts, though it names the same point (the
 * open, or an opId reused by hand).
 */
export const isKeptAt =
  (sessionId: SessionId, point: KeptPoint) =>
  (kept: SnapshotKept): boolean =>
    kept.sessionId === sessionId && samePoint(kept.point, point)

/** The open session's latest `SnapshotKept` at `point` among `kept`, if any. */
export const keptAt = (
  session: OpenSession,
  point: KeptPoint,
  kept: ReadonlyArray<SnapshotKept>,
): Option.Option<SnapshotKept> =>
  Arr.findLast(kept, isKeptAt(session.opened.sessionId, point))

/**
 * The point whose tree a back-up to `target` restores (owner ruling of
 * 2026-11-29 on review I8): the session's open for `open`; for a review,
 * its start, the tree it was given, so `correct` runs on it afterwards;
 * for an implementation or a correction, its end. None for an attempt the
 * open session did not launch.
 */
export const backUpPoint = (
  session: OpenSession,
  target: BackUpTarget,
): Option.Option<KeptPoint> =>
  Match.valueTags(target, {
    BackUpToOpen: () => Option.some<KeptPoint>(new KeptAtOpen()),
    BackUpToAttempt: (to) =>
      Option.map(
        Arr.findFirst(
          session.attempts,
          (attempt) => attempt.intent.opId === to.opId,
        ),
        restoredPointOf,
      ),
  })

/**
 * The kept snapshot a back-up to `target` restores, read from `kept`
 * (dogfood-8c owner ruling 5): none when that tree was not kept, as for a
 * session opened under v0.1.x, an attempt before dogfood-8 or an end
 * snapshot that failed.
 */
export const backUpKept = (
  session: OpenSession,
  target: BackUpTarget,
  kept: ReadonlyArray<SnapshotKept>,
): Option.Option<SnapshotKept> =>
  Option.flatMap(backUpPoint(session, target), (point) =>
    keptAt(session, point, kept),
  )

/**
 * The open session's back-up targets whose restored tree was not kept, in
 * the order `backUpTargets` lists them (dogfood-8c owner rulings 4 and 5,
 * owner finding F2): `back-up` to each is refused with `NoKeptTree`. It
 * asks {@link backUpKept}, the lookup `back-up` itself asks, so a review
 * whose start was kept is not listed though its end was not, and an open
 * that only another session kept is.
 */
export const targetsWithoutKeptTree = (
  session: OpenSession,
  kept: ReadonlyArray<SnapshotKept>,
): ReadonlyArray<BackUpTarget> =>
  Arr.filter(session.backUpTargets, (target) =>
    Option.isNone(backUpKept(session, target, kept)),
  )

/**
 * Whether two kept points are the same: both the open, the same end of the
 * same attempt, or the same change by its `opId` (dogfood-22 owner ruling
 * 3), never by kind alone.
 */
const samePoint = (one: KeptPoint, other: KeptPoint): boolean =>
  Match.valueTags(one, {
    KeptAtOpen: () => Schema.is(KeptAtOpen)(other),
    KeptAtStart: (start) =>
      Schema.is(KeptAtStart)(other) && other.opId === start.opId,
    KeptAtEnd: (end) => Schema.is(KeptAtEnd)(other) && other.opId === end.opId,
    KeptAtChange: (change) =>
      Schema.is(KeptAtChange)(other) && other.opId === change.opId,
  })

/**
 * The point of an attempt a back-up restores: a review's start, any other
 * attempt's end.
 */
const restoredPointOf = (attempt: SessionAttempt): KeptPoint =>
  attempt.intent.step.role === Roles.Reviewer
    ? new KeptAtStart({ opId: attempt.intent.opId })
    : new KeptAtEnd({ opId: attempt.intent.opId })
