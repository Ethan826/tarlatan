// A read with a byte cap (dogfood-18a, the owner's ruling R6 on review
// mx8eleha-9lq3ss, F1): a regular file larger than the cap fails with
// `FileTooLarge` on the size fstat reports, and the injected descriptor
// read never runs, so a check made on the bytes after reading them fails
// here. A file at the cap is read once; a file that grew after fstat is
// refused on the bytes read; without a cap, as `task status` and include
// paths read, a file of any size is read as before.
import { afterEach, describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { spawnSync } from "node:child_process"
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { FileTooLarge } from "../../src/domain/worktree-errors.ts"
import {
  inspectPath,
  inspectPathWith,
} from "../../src/runtime/file-presence.ts"
import { readRegularFileWithin } from "../../src/runtime/regular-file-read.ts"

const made: Array<string> = []

afterEach(() => {
  made.splice(0).forEach((root) => {
    rmSync(root, { recursive: true, force: true })
  })
})

/** A fresh directory holding `task.md` of eleven bytes. */
const fixture = () => {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-capped-`))
  made.push(root)
  writeFileSync(`${root}/task.md`, "eleven byte")
  return root
}

/** A descriptor reader that records each descriptor it is asked to read and
 * reads it whole. */
const recordingReader = () => {
  const reads: Array<number> = []
  const read = (descriptor: number) => {
    reads.push(descriptor)
    return readFileSync(descriptor)
  }
  return { reads, read }
}

/** Whether `exit` failed with `FileTooLarge` for `path` with `bytes` over
 * `limit`. */
const failedTooLarge = (
  exit: Exit.Exit<unknown, unknown>,
  path: string,
  bytes: number,
  limit: number,
) =>
  Exit.isFailure(exit) &&
  Option.exists(
    Exit.findErrorOption(exit),
    (error) =>
      Schema.is(FileTooLarge)(error) &&
      error.path === path &&
      error.bytes === bytes &&
      error.limit === limit,
  )

describe("a read with a byte cap", () => {
  it.effect(
    "refuses a file over the cap on fstat's size without reading a byte",
    () =>
      Effect.gen(function* () {
        const root = fixture()
        const reader = recordingReader()
        const exit = yield* Effect.exit(
          inspectPathWith(reader.read)(`${root}/task.md`, 10),
        )
        expect(failedTooLarge(exit, `${root}/task.md`, 11, 10)).toBe(true)
        expect(reader.reads).toEqual([])
      }),
  )

  it.effect("reads a file exactly at the cap once", () =>
    Effect.gen(function* () {
      const root = fixture()
      const reader = recordingReader()
      const inspected = yield* inspectPathWith(reader.read)(
        `${root}/task.md`,
        11,
      )
      expect(inspected).toEqual({
        path: `${root}/task.md`,
        bytes: Option.some(readFileSync(`${root}/task.md`)),
      })
      expect(reader.reads.length).toBe(1)
    }),
  )

  it.effect("refuses a file that grew after fstat on the bytes read", () =>
    Effect.gen(function* () {
      const root = fixture()
      const grown = () => new Uint8Array(12)
      const exit = yield* Effect.exit(
        readRegularFileWithin(grown)(`${root}/task.md`, 11),
      )
      expect(failedTooLarge(exit, `${root}/task.md`, 12, 11)).toBe(true)
    }),
  )

  it.effect(
    "reads nothing at a FIFO or a missing path, with or without a cap",
    () =>
      Effect.gen(function* () {
        const root = fixture()
        expect(
          spawnSync("/usr/bin/mkfifo", [`${root}/fifo`], { encoding: "utf8" })
            .status,
        ).toBe(0)
        const reader = recordingReader()
        expect(yield* inspectPathWith(reader.read)(`${root}/fifo`, 10)).toEqual(
          { path: `${root}/fifo`, bytes: Option.none() },
        )
        expect(
          (yield* inspectPathWith(reader.read)(`${root}/missing.md`, 10)).bytes,
        ).toEqual(Option.none())
        expect(reader.reads).toEqual([])
      }),
  )

  it.effect("is the production inspectPath's when a cap is given", () =>
    Effect.gen(function* () {
      const root = fixture()
      const exit = yield* Effect.exit(inspectPath(`${root}/task.md`, 10))
      expect(failedTooLarge(exit, `${root}/task.md`, 11, 10)).toBe(true)
    }),
  )

  it.effect(
    "is not applied without a cap, as task status and include paths read",
    () =>
      Effect.gen(function* () {
        const root = fixture()
        const reader = recordingReader()
        const bytes = Option.some(readFileSync(`${root}/task.md`))
        expect(
          (yield* inspectPathWith(reader.read)(`${root}/task.md`)).bytes,
        ).toEqual(bytes)
        expect((yield* inspectPath(`${root}/task.md`)).bytes).toEqual(bytes)
        expect(reader.reads.length).toBe(1)
      }),
  )
})
