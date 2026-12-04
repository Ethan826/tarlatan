// Runtime decodes `lstat`'s st_mode into the Domain's entry kind
// (dogfood-18a, the owner's ruling R4 on review mx8e5h5t-2yddoz, F2), so
// Features never reads mode bits. Real entries of each kind a test can
// make without privileges (a link, a regular file, a directory, a FIFO)
// decode to their kind, and a link to a regular file is a link. Every one
// of the sixteen values the S_IFMT field can hold is checked, with the
// permission and special bits clear and all set: POSIX's seven name their
// kinds, written here independently of the module under test, and every
// other value is `UnknownKind`, never a regular file.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { spawnSync } from "node:child_process"
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  BlockDeviceKind,
  CharacterDeviceKind,
  DirectoryKind,
  type EntryKind,
  FifoKind,
  RegularFileKind,
  SocketKind,
  SymbolicLinkKind,
  UnknownKind,
} from "../../src/domain/entry-action.ts"
import { entryKindOf } from "../../src/runtime/entry-kind.ts"

/** The number of distinct file types the 4-bit S_IFMT field can hold. */
const fileTypeCount = 16

/** How far S_IFMT sits above bit 0: its lowest bit is 0o010000. */
const fileTypeShift = 12

/** Every file type value, from 0 to 0o170000. */
const everyFileType = Array.from(
  { length: fileTypeCount },
  (_, index) => index << fileTypeShift,
)

/** The permission, set-user-id, set-group-id and sticky bits, all set. */
const everyOtherBit = 0o7777

/** POSIX's file type values with their kinds. */
const posixKinds: ReadonlyArray<readonly [number, EntryKind]> = [
  [0o010000, new FifoKind()],
  [0o020000, new CharacterDeviceKind()],
  [0o040000, new DirectoryKind()],
  [0o060000, new BlockDeviceKind()],
  [0o100000, new RegularFileKind()],
  [0o120000, new SymbolicLinkKind()],
  [0o140000, new SocketKind()],
]

/** The kind expected for a file type value: POSIX's, or `UnknownKind`. */
const expectedKind = (fileType: number): EntryKind =>
  posixKinds.find(([bits]) => bits === fileType)?.[1] ?? new UnknownKind()

/** Whether `fileType` is one of POSIX's seven. */
const isPosixFileType = (fileType: number) =>
  posixKinds.some(([bits]) => bits === fileType)

/** Checks that `fileType` decodes to its expected kind with no other bits, a
 * file's usual ones and all of them. */
const expectDecodedWithAnyOtherBits = (fileType: number) => {
  for (const bits of [0, 0o644, everyOtherBit]) {
    expect(entryKindOf(fileType | bits)).toEqual(expectedKind(fileType))
  }
}

const realEntriesDecoded = (dir: string) =>
  Effect.sync(() => {
    writeFileSync(`${dir}/file.txt`, "Contents.\n")
    symlinkSync("file.txt", `${dir}/link`)
    mkdirSync(`${dir}/directory`)
    expect(
      spawnSync("/usr/bin/mkfifo", [`${dir}/fifo`], { encoding: "utf8" })
        .status,
    ).toBe(0)
    expect(entryKindOf(lstatSync(`${dir}/file.txt`).mode)).toEqual(
      new RegularFileKind(),
    )
    expect(entryKindOf(lstatSync(`${dir}/link`).mode)).toEqual(
      new SymbolicLinkKind(),
    )
    expect(entryKindOf(lstatSync(`${dir}/directory`).mode)).toEqual(
      new DirectoryKind(),
    )
    expect(entryKindOf(lstatSync(`${dir}/fifo`).mode)).toEqual(new FifoKind())
  })

/** Runs `use` with a fresh temporary directory, removed afterwards. */
const withDirectory = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-entry-kind-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

describe("an entry's kind decoded from lstat's mode", () => {
  it.effect("decodes a real link, regular file, directory and FIFO", () =>
    withDirectory(realEntriesDecoded),
  )

  it("decodes every file type value, whatever the other bits", () => {
    const unknown = everyFileType.filter(
      (fileType) => !isPosixFileType(fileType),
    )
    expect(unknown).toHaveLength(fileTypeCount - posixKinds.length)
    for (const fileType of everyFileType) {
      expectDecodedWithAnyOtherBits(fileType)
    }
  })
})
