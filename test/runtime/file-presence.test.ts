// `regularFilePresent` (dogfood-14 review 2 F3): only a regular file at the
// path counts. A directory, a link (even to a file), a path through a
// regular file to a child, and nothing at all are each not present, so a
// predicate that took any entry, or a failed lstat, as present fails here.
import { afterEach, describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { spawnSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  inspectPath,
  regularFilePresent,
} from "../../src/runtime/file-presence.ts"

const made: Array<string> = []

/** A fresh directory holding a file, a directory and a link to the file. */
const fixture = () => {
  const root = mkdtempSync(`${tmpdir()}/tarlatan-presence-`)
  made.push(root)
  writeFileSync(`${root}/file.md`, "handoff")
  mkdirSync(`${root}/directory.md`)
  symlinkSync(`${root}/file.md`, `${root}/link.md`)
  return root
}

afterEach(() => {
  made.splice(0).forEach((root) => {
    rmSync(root, { recursive: true, force: true })
  })
})

describe("regularFilePresent", () => {
  it.effect("is true for a regular file", () =>
    Effect.gen(function* () {
      expect(yield* regularFilePresent(`${fixture()}/file.md`)).toBe(true)
    }),
  )

  it.effect(
    "is false for a directory, a link, a path through a file and a missing " +
      "path",
    () =>
      Effect.gen(function* () {
        const root = fixture()
        expect(yield* regularFilePresent(`${root}/directory.md`)).toBe(false)
        expect(yield* regularFilePresent(`${root}/link.md`)).toBe(false)
        expect(yield* regularFilePresent(`${root}/file.md/child.md`)).toBe(
          false,
        )
        expect(yield* regularFilePresent(`${root}/missing.md`)).toBe(false)
      }),
  )
})

// `inspectPath` (dogfood-17 correction 1, findings F2 and F4; coordinator's
// ruling R1): the bytes of a regular file read through one descriptor,
// reached through a link too; none for a directory, a FIFO, a link to a
// FIFO and a missing path, each answered without blocking; and a dangling
// link, absolute or relative and through a second link, resolved to the
// path its text reaches, which a resolution that stopped at the link
// itself fails.
describe("inspectPath", () => {
  /** `fixture()` with its real path, a FIFO and a link to it, and links whose
   * targets are missing. */
  const inspected = () => {
    const root = realpathSync(fixture())
    expect(
      spawnSync("/usr/bin/mkfifo", [`${root}/fifo`], { encoding: "utf8" })
        .status,
    ).toBe(0)
    symlinkSync(`${root}/fifo`, `${root}/fifo-link`)
    symlinkSync(`${root}/gone/task.md`, `${root}/dangling-absolute`)
    symlinkSync("gone.md", `${root}/dangling-relative`)
    symlinkSync(`${root}/dangling-relative`, `${root}/dangling-chain`)
    return root
  }

  it.effect(
    "reads a regular file, directly and through a link, at its resolved path",
    () =>
      Effect.gen(function* () {
        const root = inspected()
        const bytes = Option.some(readFileSync(`${root}/file.md`))
        expect(yield* inspectPath(`${root}/file.md`)).toEqual({
          path: `${root}/file.md`,
          bytes,
        })
        expect(yield* inspectPath(`${root}/link.md`)).toEqual({
          path: `${root}/file.md`,
          bytes,
        })
      }),
  )

  it.effect(
    "reads nothing at a directory, a FIFO, a link to a FIFO and a missing path",
    () =>
      Effect.gen(function* () {
        const root = inspected()
        expect(yield* inspectPath(`${root}/directory.md`)).toEqual({
          path: `${root}/directory.md`,
          bytes: Option.none(),
        })
        expect(yield* inspectPath(`${root}/fifo`)).toEqual({
          path: `${root}/fifo`,
          bytes: Option.none(),
        })
        expect(yield* inspectPath(`${root}/fifo-link`)).toEqual({
          path: `${root}/fifo`,
          bytes: Option.none(),
        })
        expect(yield* inspectPath(`${root}/missing.md`)).toEqual({
          path: `${root}/missing.md`,
          bytes: Option.none(),
        })
      }),
  )

  it.effect("resolves a dangling link to the path its text reaches", () =>
    Effect.gen(function* () {
      const root = inspected()
      expect((yield* inspectPath(`${root}/dangling-absolute`)).path).toBe(
        `${root}/gone/task.md`,
      )
      expect((yield* inspectPath(`${root}/dangling-relative`)).path).toBe(
        `${root}/gone.md`,
      )
      expect((yield* inspectPath(`${root}/dangling-chain`)).path).toBe(
        `${root}/gone.md`,
      )
    }),
  )

  // Correction 2, finding F1: a `..` is taken only after the file system
  // has shown the component before it to be a directory. A path through a
  // regular file, or past a missing directory, names nothing, though its
  // lexical normalization names a readable file; and a dangling link
  // whose text passes through a second link reaches the parent of that
  // link's target, not the parent the text spells, where a decoy waits.
  it.effect(
    "reads nothing at a `..` after a regular file or a missing directory",
    () =>
      Effect.gen(function* () {
        const root = inspected()
        writeFileSync(`${root}/other.md`, "other")
        const throughFile = `${root}/file.md/../other.md`
        const pastMissing = `${root}/gone/../other.md`
        expect(yield* inspectPath(throughFile)).toEqual({
          path: throughFile,
          bytes: Option.none(),
        })
        expect(yield* inspectPath(pastMissing)).toEqual({
          path: pastMissing,
          bytes: Option.none(),
        })
      }),
  )

  it.effect(
    "walks a link's `..` from the directory the link before it names",
    () =>
      Effect.gen(function* () {
        const root = inspected()
        mkdirSync(`${root}/elsewhere`)
        mkdirSync(`${root}/elsewhere/deep`)
        symlinkSync(`${root}/elsewhere/deep`, `${root}/jump`)
        symlinkSync("jump/../task.md", `${root}/alias`)
        writeFileSync(`${root}/task.md`, "decoy")
        expect(yield* inspectPath(`${root}/alias`)).toEqual({
          path: `${root}/elsewhere/task.md`,
          bytes: Option.none(),
        })
        writeFileSync(`${root}/elsewhere/task.md`, "target")
        expect(yield* inspectPath(`${root}/alias`)).toEqual({
          path: `${root}/elsewhere/task.md`,
          bytes: Option.some(readFileSync(`${root}/elsewhere/task.md`)),
        })
      }),
  )

  it.effect("keeps the components after a missing directory as written", () =>
    Effect.gen(function* () {
      const root = inspected()
      expect(yield* inspectPath(`${root}/gone/./deeper//task.md`)).toEqual({
        path: `${root}/gone/deeper/task.md`,
        bytes: Option.none(),
      })
    }),
  )
})
