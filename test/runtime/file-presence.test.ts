// `regularFilePresent` (dogfood-14 review 2 F3): only a regular file at the
// path counts. A directory, a link (even to a file), a path through a
// regular file to a child, and nothing at all are each not present, so a
// predicate that took any entry, or a failed lstat, as present fails here.
import { afterEach, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"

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
    }))

  it.effect("is false for a directory, a link, a path through a file and a missing path", () =>
    Effect.gen(function* () {
      const root = fixture()
      expect(yield* regularFilePresent(`${root}/directory.md`)).toBe(false)
      expect(yield* regularFilePresent(`${root}/link.md`)).toBe(false)
      expect(yield* regularFilePresent(`${root}/file.md/child.md`)).toBe(false)
      expect(yield* regularFilePresent(`${root}/missing.md`)).toBe(false)
    }))
})
