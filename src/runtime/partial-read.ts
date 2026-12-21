// Synchronous descriptor reads stop at the first zero-byte read.
import { Combiner, Iterable, Option } from "effect"

/** One positional read with the arguments of the read system call. */
export type ReadBytes = (
  descriptor: number,
  bytes: Uint8Array,
  offset: number,
  length: number,
  position: number,
) => number

/** Fills the buffer from offset and position, returning the final offset. */
export const readAllWith =
  (read: ReadBytes) =>
  (
    descriptor: number,
    bytes: Uint8Array,
    offset: number,
    position: number,
  ): number =>
    Iterable.reduce(
      Iterable.unfold({ offset, position }, readStep(read, descriptor, bytes)),
      offset,
      Combiner.last<number>().combine,
    )

/** The buffer offset and the corresponding file position in bytes. */
interface ReadCursor {
  readonly offset: number
  readonly position: number
}

/** Reads once and advances both positions, stopping at EOF or buffer end. */
const readStep =
  (read: ReadBytes, descriptor: number, bytes: Uint8Array) =>
  ({
    offset,
    position,
  }: ReadCursor): Option.Option<readonly [number, ReadCursor]> => {
    const count =
      offset >= bytes.byteLength
        ? 0
        : read(descriptor, bytes, offset, bytes.byteLength - offset, position)
    return Option.map(
      Option.liftPredicate(count, (size) => size !== 0),
      (size) => [
        offset + size,
        { offset: offset + size, position: position + size },
      ],
    )
  }
