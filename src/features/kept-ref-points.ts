// The point a kept ref names: its session id, its operation and whether it
// is the open or one end of an attempt, read from the ref text alone.
import { Array as Arr, Option, Schema } from "effect"
import { OpId } from "../domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptPoint,
  KeptRefSegments,
} from "../domain/kept-snapshots.ts"
import { segmentsOf } from "./kept-ref-paths.ts"

/** Decodes text as an operation id, none when it is not one. */
export const decodeOpId = Schema.decodeUnknownOption(OpId)

/** The segments of an open ref: the session id and `open`. */
export const openDepth = 2

/**
 * The segments of an attempt's ref: the session id, the operation and `start`
 * or `end`.
 */
export const attemptDepth = 3

/**
 * The index of a ref's second segment after the root: `open`, or an attempt's
 * operation.
 */
export const secondIndex = 1

/** The index of an attempt ref's third segment: `start` or `end`. */
export const thirdIndex = 2

/**
 * The session id a ref sits under: its first segment after `refs/tarlatan/`.
 */
export const sessionIdOf = (ref: string): string =>
  Option.getOrElse(Arr.head(segmentsOf(ref)), () => "")

/**
 * The point a ref's name reads as, by the writer's segments
 * ({@link KeptRefSegments}): `<sessionId>/open`, `<sessionId>/<opId>/start`
 * or `<sessionId>/<opId>/end`; none for any other shape.
 */
export const pointOfRef = (ref: string): Option.Option<KeptPoint> => {
  const segments = segmentsOf(ref)
  if (Arr.length(segments) === openDepth) {
    return Arr.get(segments, secondIndex).pipe(
      Option.filter((last) => last === KeptRefSegments.Open),
      Option.map(() => new KeptAtOpen()),
    )
  }
  if (Arr.length(segments) !== attemptDepth) return Option.none()
  return Option.flatMap(
    Option.all({
      opId: Option.flatMap(Arr.get(segments, secondIndex), decodeOpId),
      last: Arr.get(segments, thirdIndex),
    }),
    attemptPoint,
  )
}

/** An attempt's point from its operation and its last segment. */
export const attemptPoint = ({
  opId,
  last,
}: {
  readonly opId: OpId
  readonly last: string
}): Option.Option<KeptPoint> =>
  last === KeptRefSegments.Start
    ? Option.some(new KeptAtStart({ opId }))
    : last === KeptRefSegments.End
      ? Option.some(new KeptAtEnd({ opId }))
      : Option.none()
