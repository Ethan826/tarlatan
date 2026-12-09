// The ambient declarations of `node:fs` that read, open, write, flush and
// close files and make or remove entries, with the open(2) flags.
// node-child-process.d.ts says why the project declares them itself.
declare module "node:fs" {
  /**
   * Reads the whole file at `path` as UTF-8 text; throws when it cannot be
   * read.
   */
  export function readFileSync(path: string, encoding: "utf8"): string
  /**
   * Reads the whole file at a path, or from an open file descriptor, as
   * raw bytes with no decoding; throws when it cannot be read.
   */
  export function readFileSync(file: string | number): Uint8Array
  /**
   * Opens `path` and returns its file descriptor. `flags` is either the
   * open(2) flags as a number (from {@link constants}), which fails with
   * `code` ELOOP when O_NOFOLLOW meets a symbolic link, or a mode string:
   * `"a"` to append, creating the file; `"w"` to write, creating or
   * truncating it; `"r"` to read, as for a directory to be flushed.
   * Throws when it cannot.
   */
  export function openSync(
    path: string,
    flags: number | "a" | "w" | "r",
  ): number
  /**
   * Sets the permission bits of the open file descriptor's file to `mode`
   * (fchmod(2)). Throws on failure.
   */
  export function fchmodSync(descriptor: number, mode: number): void
}

declare module "node:fs" {
  /**
   * Opens `path` as {@link openSync} does, creating it, when it is
   * created, with permission bits `mode` less the process umask; an
   * existing file keeps its mode. With O_CREAT and O_EXCL in numeric
   * `flags`, it fails with `code` EEXIST when anything is at `path`.
   */
  export function openSync(
    path: string,
    flags: number | "w",
    mode: number,
  ): number
  /**
   * The status of an open file descriptor, which cannot be a link. Throws when
   * it cannot be read.
   */
  export function fstatSync(descriptor: number): {
    /** Whether the descriptor is a regular file. */
    isFile(): boolean
    /** The file's type and permission bits, as st_mode. */
    readonly mode: number
    /**
     * The file's size in bytes, for the tail `tl-test` reads (dogfood-10 ruling
     * 12).
     */
    readonly size: number
  }
}

declare module "node:fs" {
  /** Closes a file descriptor that {@link openSync} returned. */
  export function closeSync(descriptor: number): void
  /** The open(2) flags {@link openSync} takes, with the platform's values. */
  export const constants: {
    /** Open for reading only. */
    readonly O_RDONLY: number
    /** Fail with ELOOP rather than follow a symbolic link at the path. */
    readonly O_NOFOLLOW: number
    /** Do not block when opening, as a FIFO would. */
    readonly O_NONBLOCK: number
    /** Open for writing only. */
    readonly O_WRONLY: number
    /**
     * Open for reading and writing: `tl-test`'s output file (dogfood-10 ruling
     * 12).
     */
    readonly O_RDWR: number
    /** Create the file when nothing is at the path. */
    readonly O_CREAT: number
    /** With O_CREAT, fail with EEXIST when anything is at the path. */
    readonly O_EXCL: number
    /** For `accessSync`: execute permission (dogfood-11 ruling 7). */
    readonly X_OK: number
  }
}

declare module "node:fs" {
  /**
   * Reads up to `length` bytes of the file at the open descriptor, from
   * byte `position`, into `buffer` from `offset`, and returns how many
   * were read: fewer at the end of the file, 0 past it. Throws on failure.
   */
  export function readSync(
    descriptor: number,
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number,
  ): number
  /**
   * Creates a new, empty directory named `prefix` followed by six random
   * characters, and returns its path; throws when it cannot be created.
   */
  export function mkdtempSync(prefix: string): string
  /**
   * Removes `path`; with `recursive` a directory and its contents, and
   * with `force` a missing path is not an error.
   */
  export function rmSync(
    path: string,
    options: { readonly recursive: boolean; readonly force: boolean },
  ): void
}

declare module "node:fs" {
  /**
   * Removes the empty directory `path` (rmdir(2)); throws when it is not
   * there, not a directory or not empty (ENOTEMPTY). A launch's temporary
   * directory is rolled back with it (dogfood-33, review F7).
   */
  export function rmdirSync(path: string): void
}

declare module "node:fs" {
  /**
   * Writes `length` bytes of `buffer` from `offset` to the descriptor and
   * returns how many were written, which may be fewer. Throws on failure.
   */
  export function writeSync(
    fd: number,
    buffer: Uint8Array,
    offset: number,
    length: number,
  ): number
  /**
   * Flushes the descriptor's data and metadata to storage (fsync(2)). Throws on
   * failure.
   */
  export function fsyncSync(fd: number): void
  /**
   * Renames `oldPath` to `newPath`, replacing a file there, in one step
   * (rename(2)) when both are on one file system. Throws on failure.
   */
  export function renameSync(oldPath: string, newPath: string): void
}
