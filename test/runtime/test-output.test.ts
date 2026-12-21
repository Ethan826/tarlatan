// Writing `tl-test`'s printed text (dogfood-10 ruling 12; review finding
// F4 of correction 2): a write that stdout cannot take yet, as on a full
// nonblocking pipe, is tried again until every byte is written, and a
// write that fails for good fails the effect, so the entry never returns
// an outcome's code after dropping its result line. The writes here are
// stand-ins built on `writeThrough`'s seam, and one real descriptor open
// for reading only.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, MutableRef, Result } from "effect"
import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { TextDecoder } from "node:util"
import {
  type BytesWrite,
  descriptorWrite,
  writeThrough,
} from "../../src/runtime/test-stdout.ts"

/** The printed text every test writes: a tail line and a result line. */
const printed = "| line\ntl-test unit: PASSED in 0.1s\n"

/** How long the stand-in pipe stays full, in milliseconds: far longer than a
 * thousand immediate retries take. */
const fullMillis = 300

/** A write's failure as `writeSync` reports it, carrying `code`. */
const failedWith = (code: string) =>
  Result.fail({ code, message: `${code}: write failed` })

/** A write that took every byte from `offset`, recording them in `taken`. */
const takeAll = (
  taken: MutableRef.MutableRef<ReadonlyArray<number>>,
  bytes: Uint8Array,
  offset: number,
) => {
  MutableRef.update(taken, (before) => [...before, ...bytes.slice(offset)])
  return Result.succeed(bytes.byteLength - offset)
}

/**
 * A stand-in for a nonblocking pipe: it refuses every write with EAGAIN
 * until `fullMillis` have passed, then takes at most `chunk` bytes per
 * write. Returns the write, the bytes it took, and how often it refused.
 */
const fullPipe = (chunk: number) => {
  const drainedAt = Date.now() + fullMillis
  const taken = MutableRef.make<ReadonlyArray<number>>([])
  const refusals = MutableRef.make(0)
  const write: BytesWrite = (bytes, offset) => {
    if (Date.now() < drainedAt) {
      MutableRef.update(refusals, (count) => count + 1)
      return failedWith("EAGAIN")
    }
    return takeAll(
      taken,
      bytes.slice(0, Math.min(bytes.byteLength, offset + chunk)),
      offset,
    )
  }
  return { write, taken, refusals }
}

/** The text of the bytes a stand-in took. */
const textOf = (taken: ReadonlyArray<number>) =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    new Uint8Array(taken),
  )

describe("writing the printed text (F4 of correction 2)", () => {
  it.live(
    "waits out a full pipe and then writes every byte, in order, in short " +
      "writes",
    () =>
      Effect.gen(function* () {
        const pipe = fullPipe(3)
        const startedAt = Date.now()
        yield* writeThrough(pipe.write, printed)
        expect(textOf(MutableRef.get(pipe.taken))).toBe(printed)
        expect(Date.now() - startedAt).toBeGreaterThanOrEqual(fullMillis)
        expect(MutableRef.get(pipe.refusals)).toBeGreaterThan(0)
      }),
  )

  it.live("tries a write interrupted by a signal again", () =>
    Effect.gen(function* () {
      const taken = MutableRef.make<ReadonlyArray<number>>([])
      const interrupted = MutableRef.make(false)
      const write: BytesWrite = (bytes, offset) => {
        if (MutableRef.get(interrupted)) return takeAll(taken, bytes, offset)
        MutableRef.set(interrupted, true)
        return failedWith("EINTR")
      }
      yield* writeThrough(write, printed)
      expect(textOf(MutableRef.get(taken))).toBe(printed)
    }),
  )

  it.live(
    "fails, and stops writing, on an error stdout does not recover from",
    () =>
      Effect.gen(function* () {
        const attempts = MutableRef.make(0)
        const increment = (count: number) => count + 1
        const write: BytesWrite = () => {
          MutableRef.update(attempts, increment)
          return failedWith("EPIPE")
        }
        const exit = yield* Effect.exit(writeThrough(write, printed))
        expect(Exit.isFailure(exit)).toBe(true)
        expect(MutableRef.get(attempts)).toBe(1)
      }),
  )

  it.live(
    "fails on a real descriptor that cannot be written, and succeeds on one " +
      "that can",
    () =>
      Effect.gen(function* () {
        const file = `${mkdtempSync(`${tmpdir()}/tl-test-output-`)}/file`
        writeFileSync(file, "")
        const readOnly = openSync(file, "r")
        const refused = yield* Effect.exit(
          writeThrough(descriptorWrite(readOnly), printed),
        )
        closeSync(readOnly)
        expect(Exit.isFailure(refused)).toBe(true)
        const writable = openSync(file, "w")
        const written = yield* Effect.exit(
          writeThrough(descriptorWrite(writable), printed),
        )
        closeSync(writable)
        expect(Exit.isSuccess(written)).toBe(true)
        expect(readFileSync(file, "utf8")).toBe(printed)
      }),
  )
})
