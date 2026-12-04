// The kind of a worktree entry, decoded from the st_mode `lstat` reports
// (dogfood-18a, the owner's ruling R4 on review mx8e5h5t-2yddoz, F2): the
// platform's raw mode is interpreted here, in Runtime, and Features'
// decision takes the decoded kind. The type bits are POSIX's S_IFMT
// field, the same values on macOS and Linux; Node's `isSymbolicLink` and
// `isFile` test the same bits. A file type that is none of POSIX's seven
// is `UnknownKind`, never a regular file. Permission and special bits are
// ignored.
import { Array as Arr, Option } from "effect"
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
} from "../domain/entry-action.ts"

/** S_IFMT: the bits of st_mode that hold the file type. */
export const fileTypeMask = 0o170000

/** One POSIX file type: its S_IFMT value and the kind it names. */
interface FileType {
  readonly bits: number
  readonly kind: EntryKind
}

/** S_IFIFO: a FIFO. */
const fifoFileType = 0o010000

/** S_IFCHR: a character device. */
const characterDeviceFileType = 0o020000

/** S_IFDIR: a directory. */
const directoryFileType = 0o040000

/** S_IFBLK: a block device. */
const blockDeviceFileType = 0o060000

/** S_IFREG: a regular file. */
const regularFileType = 0o100000

/** S_IFLNK: a symbolic link. */
const linkFileType = 0o120000

/** S_IFSOCK: a socket. */
const socketFileType = 0o140000

/** POSIX's seven file types with the kind each names. */
const fileTypes: ReadonlyArray<FileType> = [
  { bits: fifoFileType, kind: new FifoKind() },
  { bits: characterDeviceFileType, kind: new CharacterDeviceKind() },
  { bits: directoryFileType, kind: new DirectoryKind() },
  { bits: blockDeviceFileType, kind: new BlockDeviceKind() },
  { bits: regularFileType, kind: new RegularFileKind() },
  { bits: linkFileType, kind: new SymbolicLinkKind() },
  { bits: socketFileType, kind: new SocketKind() },
]

/**
 * The entry kind of an `lstat` st_mode: the POSIX file type its S_IFMT
 * bits name, otherwise `UnknownKind`. Total over every number.
 */
export const entryKindOf = (mode: number): EntryKind => {
  const named = Arr.findFirst(
    fileTypes,
    (fileType) => fileType.bits === (mode & fileTypeMask),
  )
  return Option.getOrElse(
    Option.map(named, (fileType) => fileType.kind),
    () => new UnknownKind(),
  )
}
