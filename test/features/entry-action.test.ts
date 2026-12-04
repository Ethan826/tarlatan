// The worktree entry reader's decision (dogfood-18a, the owner's ruling
// R2 on review mx8dflux-faovhs, and R4 on review mx8e5h5t-2yddoz, F2):
// every kind Runtime can decode from `lstat`'s st_mode is checked, so a
// FIFO, a socket, a directory, a device or a type no platform defines yet
// can only be recorded as `other`, never opened; only a link is read
// through `readlink` and only a regular file is opened. `otherKindsByTag`
// is typed so that the compiler refuses it when a kind is added to the
// Domain union and not listed here. Runtime's decoding of st_mode into a
// kind is tested in `test/runtime/entry-kind.test.ts`; the adapter's
// carrying out of the action it is given is checked by reading
// `src/runtime/worktree-entries.ts`.
import { describe, expect, it } from "@effect/vitest"
import {
  BlockDeviceKind,
  CharacterDeviceKind,
  DirectoryKind,
  type EntryKind,
  FifoKind,
  OpenRegularFile,
  ReadLinkText,
  RecordOther,
  RegularFileKind,
  SocketKind,
  SymbolicLinkKind,
  UnknownKind,
} from "../../src/domain/entry-action.ts"
import { entryActionOf } from "../../src/features/entry-action.ts"

/** The tags of the two kinds that are read: the link and the regular file. */
type ReadKindTag = "SymbolicLinkKind" | "RegularFileKind"

/**
 * One value of every other kind, keyed by its tag; a kind added to the
 * union and missing here fails to compile.
 */
const otherKindsByTag: {
  readonly [Tag in Exclude<EntryKind["_tag"], ReadKindTag>]: Extract<
    EntryKind,
    { readonly _tag: Tag }
  >
} = {
  DirectoryKind: new DirectoryKind(),
  FifoKind: new FifoKind(),
  SocketKind: new SocketKind(),
  CharacterDeviceKind: new CharacterDeviceKind(),
  BlockDeviceKind: new BlockDeviceKind(),
  UnknownKind: new UnknownKind(),
}

/** Every kind but the link and the regular file. */
const otherKinds: ReadonlyArray<EntryKind> = Object.values(otherKindsByTag)

/** The number of kinds in the union besides the link and the regular file. */
const otherKindCount = 6

describe("the action for an entry's kind", () => {
  it("reads a link's text and opens a regular file", () => {
    expect(entryActionOf(new SymbolicLinkKind())).toEqual(new ReadLinkText())
    expect(entryActionOf(new RegularFileKind())).toEqual(new OpenRegularFile())
  })

  it("records every other kind as other, so nothing else is opened", () => {
    expect(otherKinds).toHaveLength(otherKindCount)
    for (const kind of otherKinds) {
      expect(entryActionOf(kind)).toEqual(new RecordOther())
    }
  })
})
