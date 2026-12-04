// What the worktree entry reader does at a path once `lstat` has named
// its kind (dogfood-18a, the owner's ruling R2 on review mx8dflux-faovhs):
// read a link's text, open a regular file, or record any other kind
// without opening it. Runtime decodes `lstat`'s st_mode into an
// `EntryKind` (the owner's ruling R4 on review mx8e5h5t-2yddoz, F2);
// Features decides the action from that kind; Runtime carries it out.
import { Data } from "effect"

/** A symbolic link. */
export class SymbolicLinkKind extends Data.TaggedClass(
  "SymbolicLinkKind",
)<object> {}

/** A regular file. */
export class RegularFileKind extends Data.TaggedClass(
  "RegularFileKind",
)<object> {}

/** A directory. */
export class DirectoryKind extends Data.TaggedClass("DirectoryKind")<object> {}

/**
 * A FIFO (named pipe), which blocks a reader that opens it without O_NONBLOCK.
 */
export class FifoKind extends Data.TaggedClass("FifoKind")<object> {}

/** A Unix domain socket. */
export class SocketKind extends Data.TaggedClass("SocketKind")<object> {}

/** A character device. */
export class CharacterDeviceKind extends Data.TaggedClass(
  "CharacterDeviceKind",
)<object> {}

/** A block device. */
export class BlockDeviceKind extends Data.TaggedClass(
  "BlockDeviceKind",
)<object> {}

/**
 * A file type that is none of the others, such as one a platform defines beyond
 * POSIX's.
 */
export class UnknownKind extends Data.TaggedClass("UnknownKind")<object> {}

/**
 * The kind of entry `lstat` reports at a path, decoded by Runtime from its
 * st_mode.
 */
export type EntryKind =
  | SymbolicLinkKind
  | RegularFileKind
  | DirectoryKind
  | FifoKind
  | SocketKind
  | CharacterDeviceKind
  | BlockDeviceKind
  | UnknownKind

/**
 * Read the symbolic link's text with `readlink`; its target is never opened.
 */
export class ReadLinkText extends Data.TaggedClass("ReadLinkText")<object> {}

/**
 * Open the regular file with O_NOFOLLOW and read it through that descriptor.
 */
export class OpenRegularFile extends Data.TaggedClass(
  "OpenRegularFile",
)<object> {}

/** Record the entry as another kind; nothing at the path is opened or read. */
export class RecordOther extends Data.TaggedClass("RecordOther")<object> {}

/** The reader's action for one kind of entry. */
export type EntryAction = ReadLinkText | OpenRegularFile | RecordOther
