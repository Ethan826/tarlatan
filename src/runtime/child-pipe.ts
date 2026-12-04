// Reading one pipe of a short-lived child: the sink that keeps its chunks
// under an optional byte bound and counts every byte. child-output.ts
// stands apart from it so the drain of a whole child stays short.
import { Bytes, MutableList, MutableRef, Option } from "effect"

/**
 * What one pipe delivered: the bytes kept, in order, and how many arrived in
 * all.
 */
export interface PipeOutput {
  /**
   * At most the bound's bytes, in arrival order; every byte without a bound.
   */
  readonly kept: Uint8Array
  /** Every byte that arrived, kept or not. */
  readonly received: number
}

/**
 * How many bytes of each pipe to keep: none keeps every byte (git, whose
 * output is all needed); some keeps the first N of each (`ps` and the
 * version read, a memory bound).
 */
export type KeptBytes = Option.Option<number>

/** One pipe's chunks so far and its byte counts. */
export interface PipeSink {
  readonly chunks: MutableList.MutableList<Uint8Array>
  readonly kept: MutableRef.MutableRef<number>
  readonly received: MutableRef.MutableRef<number>
}

/** A pipe sink with nothing received. */
export const pipeSink = (): PipeSink => ({
  chunks: MutableList.make(),
  kept: MutableRef.make(0),
  received: MutableRef.make(0),
})

/**
 * The `data` handler of one pipe: counts every chunk and keeps what the bound
 * allows.
 */
export const collect =
  (sink: PipeSink, keep: KeptBytes) => (chunk: Uint8Array) => {
    MutableRef.update(sink.received, (count) => count + chunk.byteLength)
    const part = Option.match(keep, {
      onNone: () => chunk,
      onSome: (bound) => keptPart(chunk, bound - MutableRef.get(sink.kept)),
    })
    if (part.byteLength === 0) return
    MutableList.append(sink.chunks, part)
    MutableRef.update(sink.kept, (count) => count + part.byteLength)
  }

/** A pipe's output: its kept chunks joined once, and its byte count. */
export const outputOf = (sink: PipeSink): PipeOutput => ({
  kept: Bytes.concat(MutableList.toArray(sink.chunks)),
  received: MutableRef.get(sink.received),
})

/**
 * The first `room` bytes of a chunk. The whole chunk when it fits, else a
 * copy in a fresh `Uint8Array`: a `subarray`, or `slice` on the `Buffer`
 * chunks `spawn` emits (a view there, not a copy), would share the
 * chunk's whole allocation, so a small bound could hold a far larger
 * chunk until `close`.
 */
const keptPart = (chunk: Uint8Array, room: number) =>
  chunk.byteLength <= room
    ? chunk
    : new Uint8Array(chunk.subarray(0, Math.max(room, 0)))
