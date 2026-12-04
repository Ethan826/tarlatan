// The worktree entry reader's decision (dogfood-18a, the owner's ruling R2
// on review mx8dflux-faovhs): a symbolic link's text is read, a regular
// file is opened, and every other kind (a directory, a FIFO, a socket, a
// device, or a type the platform defines beyond these) is recorded as
// `other` and never opened. It takes the kind Runtime decoded from
// `lstat`'s st_mode, never the raw mode (the owner's ruling R4 on review
// mx8e5h5t-2yddoz, F2). Pure and total over every kind.
import { Match } from "effect"
import {
  type EntryKind,
  OpenRegularFile,
  ReadLinkText,
  RecordOther,
  type EntryAction,
} from "../domain/entry-action.ts"

/** The action for every kind that is neither a link nor a regular file. */
const recordOther = (): EntryAction => new RecordOther()

/**
 * The action for an entry of `kind`: a link's text is read, a regular
 * file is opened, and any other kind is {@link RecordOther}, so only a
 * regular file is ever opened.
 */
export const entryActionOf = (kind: EntryKind): EntryAction =>
  Match.valueTags(kind, {
    SymbolicLinkKind: (): EntryAction => new ReadLinkText(),
    RegularFileKind: (): EntryAction => new OpenRegularFile(),
    DirectoryKind: recordOther,
    FifoKind: recordOther,
    SocketKind: recordOther,
    CharacterDeviceKind: recordOther,
    BlockDeviceKind: recordOther,
    UnknownKind: recordOther,
  })
