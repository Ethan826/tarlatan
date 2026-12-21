// Synchronous descriptor writes, including short and zero-byte writes.
import { Combiner, Iterable, Option } from "effect"

/** One write with the same arguments as the descriptor write system call. */
export type WriteBytes = (
  descriptor: number,
  bytes: Uint8Array,
  offset: number,
  length: number,
) => number

/** Writes through to the end, retrying even a zero-byte write. */
export const writeAllWith =
  (write: WriteBytes) =>
  (descriptor: number, bytes: Uint8Array, offset: number): number =>
    Iterable.reduce(
      Iterable.unfold(offset, writeStep(write, descriptor, bytes)),
      offset,
      Combiner.last<number>().combine,
    )

/** Advances the offset by one write, or ends when all bytes are written. */
const writeStep =
  (write: WriteBytes, descriptor: number, bytes: Uint8Array) =>
  (offset: number): Option.Option<readonly [number, number]> =>
    Option.map(
      Option.liftPredicate(offset, (start) => !(start >= bytes.byteLength)),
      (start) => {
        const next =
          start + write(descriptor, bytes, start, bytes.byteLength - start)
        return [next, next]
      },
    )
