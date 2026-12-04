// The ambient declarations of `node:fs` that read entries: status, real
// path, directory names and link text, none following a link unless said.
// node-child-process.d.ts says why the project declares them itself.
declare module "node:fs" {
  /**
   * A file's status, following symbolic links. Throws an error whose `code`
   * is ENOENT or ENOTDIR when nothing is there, or another code such as
   * EACCES when the path cannot be inspected.
   */
  export function statSync(path: string): {
    /**
     * Whether the entry, after following symbolic links, is a directory.
     * False for a regular file or any other kind, which Runtime reports as
     * "a file" rather than as nothing.
     */
    isDirectory(): boolean
    /**
     * Whether the entry, after following symbolic links, is a regular
     * file; false for a FIFO, which stat never opens (dogfood-11, review
     * finding F4).
     */
    isFile(): boolean
  }
  /**
   * The absolute path with every symbolic link resolved; throws when it cannot
   * be resolved.
   */
  export function realpathSync(path: string): string
}

declare module "node:fs" {
  /**
   * {@link lstatSync}, returning undefined rather than throwing when
   * nothing is at `path` (ENOENT); other failures still throw. For
   * `tl-test`'s path checks (dogfood-10 ruling 4). Declared before the
   * one-argument form, so a reference to `lstatSync` passed as a value
   * keeps that form's type.
   */
  export function lstatSync(
    path: string,
    options: { readonly throwIfNoEntry: false },
  ):
    | {
        /** Whether the entry itself is a symbolic link. */
        isSymbolicLink(): boolean
        /** Whether the entry is a directory. */
        isDirectory(): boolean
        /** Whether the entry is a regular file. */
        isFile(): boolean
      }
    | undefined
}

declare module "node:fs" {
  /**
   * A file's status without following a final symbolic link, its device
   * and inode as exact 64-bit integers (dogfood-11 ruling 8, owner's ruling
   * R2; correction 5, finding F1): a number would lose an inode's bits
   * past 2^53. Throws as {@link statSync} does.
   */
  export function lstatSync(
    path: string,
    options: { readonly bigint: true },
  ): {
    /** Whether the entry itself is a symbolic link. */
    isSymbolicLink(): boolean
    /** Whether the entry is a directory. */
    isDirectory(): boolean
    /** The id of the device holding the entry, as st_dev. */
    readonly dev: bigint
    /** The entry's inode number, as st_ino. */
    readonly ino: bigint
  }
}

declare module "node:fs" {
  /**
   * A file's status without following a final symbolic link. Throws as
   * {@link statSync} does.
   */
  export function lstatSync(path: string): {
    /** Whether the entry itself is a symbolic link. */
    isSymbolicLink(): boolean
    /** Whether the entry is a directory. */
    isDirectory(): boolean
    /** Whether the entry is a regular file. */
    isFile(): boolean
    /** The entry's type and permission bits, as st_mode. */
    readonly mode: number
    /**
     * The number of hard links to the entry, as st_nlink: 1 for a file no other
     * path names.
     */
    readonly nlink: number
    /** The numeric id of the entry's owner. */
    readonly uid: number
  }
}

declare module "node:fs" {
  /**
   * The names of the entries of the directory at `path`, without `.` and
   * `..`, as raw bytes, undecoded, in no particular order. Throws when the
   * directory cannot be read.
   */
  export function readdirSync(
    path: string,
    options: { readonly encoding: "buffer" },
  ): ReadonlyArray<Uint8Array>
  /**
   * The text of the symbolic link at `path`, as raw bytes, without
   * following it: the target is never opened or inspected. Throws when
   * `path` is not a link (EINVAL) or cannot be read.
   */
  export function readlinkSync(
    path: string,
    options: { readonly encoding: "buffer" },
  ): Uint8Array
}
