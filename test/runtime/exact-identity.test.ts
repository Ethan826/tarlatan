// Device and inode compared exactly (owner's ruling R2 and dogfood-11
// ruling 8; correction 5, finding F1). An inode is a 64-bit value; as a
// JavaScript number it keeps only 53 bits, so two distinct inodes past
// 2^53 compared equal and one file "lay in" another. The identities are
// read with lstat's bigint form and compared as bigints, for the refusing
// containment checks and for the check before the temporary directory is
// removed.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  type FileIdentity,
  liesInByIdentity,
  sameIdentity,
} from "../../src/domain/path-containment.ts"
import { makeTemporaryDirectory } from "../../src/runtime/test-launch-files.ts"
import {
  diskIdentity,
  entryIdentity,
} from "../../src/runtime/launch-entry-identity.ts"

/** Two inodes past 2^53 that differ by one, so equal once rounded to a number.
 * */
const largeInode = 2n ** 60n

/** Two distinct files on one macOS system volume whose inodes are equal as
 * numbers (the finding's host). */
const systemPair: readonly [string, string] = [
  "/usr/bin/cpan",
  "/usr/bin/bzip2recover",
]

/** The identity lstat's bigint form gives for `path`. */
const exactOf = (path: string): FileIdentity => {
  const entry = lstatSync(path, { bigint: true })
  return { device: entry.dev, inode: entry.ino }
}

describe("identities compared exactly (finding F1)", () => {
  it(
    "tells apart two inodes on one device that a number would round to " +
      "one",
    () => {
      expect(Number(largeInode)).toBe(Number(largeInode + 1n))
      const left = { device: 1n, inode: largeInode }
      const right = { device: 1n, inode: largeInode + 1n }
      expect(sameIdentity(left)(right)).toBe(false)
      const other = { device: 1n, inode: 7n }
      const lookup = (path: string) =>
        Option.some(path === "/a" ? left : path === "/b" ? right : other)
      expect(liesInByIdentity(lookup)("/a", "/b")).toBe(false)
    },
  )

  it("reads a path's device and inode as lstat's exact bigint values", () => {
    const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-identity-`))
    writeFileSync(`${root}/file`, "")
    expect(diskIdentity(`${root}/file`)).toEqual(
      Option.some(exactOf(`${root}/file`)),
    )
    rmSync(root, { recursive: true, force: true })
  })

  it("does not put one system file in another when both exist", () => {
    const [left, right] = systemPair
    const present = existsSync(left) && existsSync(right)
    expect(present && liesInByIdentity(diskIdentity)(left, right)).toBe(false)
    expect(present && liesInByIdentity(diskIdentity)(right, left)).toBe(false)
    expect(!present || liesInByIdentity(diskIdentity)(left, left)).toBe(true)
  })

  it.effect(
    "records the temporary directory's exact identity and reads it back the " +
      "same way for the check before removal",
    () =>
      Effect.gen(function* () {
        const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-identity-`))
        const made = yield* makeTemporaryDirectory(root, "s.op.")
        const exact = exactOf(made.path)
        expect({ device: made.device, inode: made.inode }).toEqual(exact)
        const now = yield* entryIdentity(made.path)
        expect(now).toEqual(
          Option.some({ ...exact, directory: true, link: false }),
        )
        rmSync(root, { recursive: true, force: true })
      }),
  )
})
