// Snapshots kept by ref (v0.2.0 design, "Retry and back-up", "What is
// kept"; dogfood-8 owner rulings 2 and 5). Every attempt's start and end
// tree, and the tree a session opens on, are kept as commits on private
// refs under `refs/tarlatan/<sessionId>/`, so `git gc` cannot prune them
// and a later back-up can restore them. This module holds the point a
// tree was kept at, the ref segments, the ref names and their safety
// rule, one listed ref, and the typed failures of keeping and removing.
import { Array as Arr, Match, Option } from "effect"
import { SessionId } from "./session.ts"
import {
  KeptPoint,
  KeptRefSegments,
  keptRefRoot,
  KeptRef,
} from "./kept-points.ts"
export {
  KeptAtOpen,
  KeptAtStart,
  KeptAtEnd,
  KeptPoint,
  KeptRefSegments,
  keptRefRoot,
  KeptRef,
} from "./kept-points.ts"
export {
  NamedRef,
  ListedRef,
  UnresolvedRef,
  filesRefStorage,
  reftableRefStorage,
  KeptRefReading,
  SessionKeptRefs,
} from "./kept-ref-reading.ts"
export type {
  KeptRefEntry,
  KnownRefStorage,
  KeptRefListing,
} from "./kept-ref-reading.ts"
export {
  KeptRefNameRefused,
  KeptRefFailed,
  ExcludeUnreadable,
  LooseRefsUnreadable,
  KeptRefsRemain,
} from "./kept-ref-errors.ts"

/**
 * An id that is safe as one ref segment: a letter or digit, then letters,
 * digits, underscores and hyphens. A name built only from such segments,
 * the fixed segments and `/` breaks none of `git check-ref-format`'s
 * rules (no `.` at all, so no leading dot, `..`, `.lock` or trailing dot;
 * no control character, space, `~ ^ : ? * [ \`, `@{` or empty
 * component). The rule is stricter than git's: a slug with a dot, which
 * git might accept, is refused too. Generated ids, the wall clock and a
 * random number in base 36 joined by a hyphen (`production.ts`, `newId`),
 * always pass.
 */
const refSafeId = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

/**
 * Whether `id` is safe as one ref segment: `^[A-Za-z0-9][A-Za-z0-9_-]*$`,
 * stricter than `git check-ref-format` (see the rule's comment above).
 * Generated ids always pass.
 */
export const isRefSafeId = (id: string): boolean => refSafeId.test(id)

/**
 * The prefix of every kept ref of session `sessionId`, with its trailing slash.
 */
export const sessionRefPrefix = (sessionId: SessionId): string =>
  `${keptRefRoot}${sessionId}/`

/**
 * The path of a point under the session prefix: `open`, `<opId>/start` or
 * `<opId>/end`.
 */
const pointPath = (point: KeptPoint): string =>
  Match.valueTags(point, {
    KeptAtOpen: () => KeptRefSegments.Open,
    KeptAtStart: (start) => `${start.opId}/${KeptRefSegments.Start}`,
    KeptAtEnd: (end) => `${end.opId}/${KeptRefSegments.End}`,
  })

/**
 * The ids a point's ref is built from: the session's and, for an attempt, its
 * operation's.
 */
const idsOf = (sessionId: SessionId, point: KeptPoint): ReadonlyArray<string> =>
  Match.valueTags(point, {
    KeptAtOpen: () => [sessionId],
    KeptAtStart: (start) => [sessionId, start.opId],
    KeptAtEnd: (end) => [sessionId, end.opId],
  })

/**
 * The ref a point of session `sessionId` is kept on:
 * `refs/tarlatan/<sessionId>/open`, `.../<opId>/start` or
 * `.../<opId>/end`. None when an id fails the {@link isRefSafeId} rule,
 * so nothing that `git check-ref-format` would reject is ever written.
 */
export const keptRefName = (
  sessionId: SessionId,
  point: KeptPoint,
): Option.Option<KeptRef> =>
  Arr.every(idsOf(sessionId, point), isRefSafeId)
    ? Option.some(`${sessionRefPrefix(sessionId)}${pointPath(point)}`)
    : Option.none()

/**
 * The commit message of a kept tree: the session, the point and, for an
 * attempt, its operation, one per line.
 */
export const keptCommitMessage = (
  sessionId: SessionId,
  point: KeptPoint,
): string =>
  Match.valueTags(point, {
    KeptAtOpen: () => `tarlatan: session ${sessionId}, kept at open`,
    KeptAtStart: (start) =>
      `tarlatan: session ${sessionId}, op ${start.opId}, kept at start`,
    KeptAtEnd: (end) =>
      `tarlatan: session ${sessionId}, op ${end.opId}, kept at end`,
  })
