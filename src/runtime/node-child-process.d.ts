// The project installs no Node type package; this declares the parts of
// Bun's Node-compatible `node:child_process` and `node:fs` that the
// Runtime layer uses (Bun 1.3.6): `execFile` with a callback, as Node
// documents it, `statSync`, `realpathSync`, and `lstatSync` and
// `readFileSync` for the attribute check (plan B11c), and for the
// snapshot (plan A2) the reads of a worktree entry that never follow a
// link, the preflight's directory listing (review finding B08), the
// temporary index directory and `node:crypto`'s SHA-1.
// git's output is read as raw bytes and decoded with `node:util`'s strict
// UTF-8 decoder (review finding B17). `execFile` takes the child's whole
// environment, required, so no call inherits the parent's.
// For the assisted cycle (plan A1): `spawn` for a client process, the
// file calls of the atomic state-file publish, `createHash` from
// `node:crypto` and `dirname` from `node:path`. `spawn` takes the whole
// environment too, and its child type declares no `kill`, so Runtime has
// no typed way to signal a client (plan "Global constraints").
// For `tl-test` (dogfood-10 ruling 9): a `spawn` overload for the holder,
// a new group with a fourth descriptor, its `stdio` and its `exit` event
// (the confirmation that it is gone), one for a command
// in the caller's group with stdio ["ignore", fd, fd] and its `exit`
// event, `node:net`'s `Socket` over the holder's fd 3, the reads of the
// output file's tail through the descriptor held (`fstatSync`'s size,
// `readSync`, a lenient `TextDecoder`), `lstatSync` without throwing for
// a missing entry, `O_RDWR`, and `TextEncoder` for stdout. No child type
// gains `kill`. Correction 3: a fourth descriptor for the command, its
// fd 3 on /dev/null (ruling R5), and `Socket` over stdout written with a
// callback, so the print's deadline can pass (ruling R4(b)).
declare module "node:child_process" {
  /**
   * The error `execFile` passes when the child did not exit 0. `code` is
   * the exit code when the child exited, an error name such as "ENOENT"
   * when it could not start, and absent or null when a signal ended it.
   */
  export interface ExecFileError {
    readonly code?: number | string | null
    readonly message: string
  }
  /**
   * Runs `file` with `args` (no shell) and calls back with its output once
   * it ends. `env` is the child's entire environment; `file` is resolved
   * on its PATH.
   */
  export function execFile(
    file: string,
    args: ReadonlyArray<string>,
    options: {
      readonly cwd: string
      readonly env: Readonly<Record<string, string>>
      readonly encoding: "utf8"
      /**
       * The most bytes of stdout or of stderr kept before the child is
       * killed and an error reported; Node's default is 1 MiB.
       */
      readonly maxBuffer?: number
    },
    callback: (error: ExecFileError | null, stdout: string, stderr: string) => void,
  ): unknown
  /**
   * {@link execFile} with stdout and stderr as raw bytes, undecoded, so the
   * caller chooses how to decode them (review finding B17).
   */
  export function execFile(
    file: string,
    args: ReadonlyArray<string>,
    options: {
      readonly cwd: string
      readonly env: Readonly<Record<string, string>>
      readonly encoding: "buffer"
    },
    callback: (error: ExecFileError | null, stdout: Uint8Array, stderr: Uint8Array) => void,
  ): unknown

  /** A child's piped stdout or stderr. */
  export interface ChildOutput {
    /** Calls `listener` with each chunk of bytes as it arrives, in order. */
    on(event: "data", listener: (chunk: Uint8Array) => void): unknown
  }

  /**
   * A child started by {@link spawn}. Only the members tarlatan uses are
   * declared; `kill` is deliberately absent.
   */
  export interface ChildProcess {
    /** The child's pid; undefined when it could not be started. */
    readonly pid: number | undefined
    /** The child's stdout, piped. */
    readonly stdout: ChildOutput
    /** The child's stderr, piped. */
    readonly stderr: ChildOutput
    /** Emitted once the child has started. */
    on(event: "spawn", listener: () => void): unknown
    /** Emitted when the child could not be started, such as ENOENT for the file or the directory. */
    on(event: "error", listener: (error: { readonly message: string }) => void): unknown
    /**
     * Emitted after the child has ended and its stdout and stderr have
     * closed: the exit code, or null and the name of the signal that ended
     * it.
     */
    on(event: "close", listener: (code: number | null, signal: string | null) => void): unknown
  }

  /**
   * `tl-test`'s end of the holder's fd 3 (dogfood-10 ruling 5): a socket
   * that carries the request to the holder and its reports back.
   */
  export interface ReportChannel {
    /** Delivers what arrives as UTF-8 text rather than bytes. */
    setEncoding(encoding: "utf8"): unknown
    /** Calls `listener` with each chunk of text as it arrives, in order. */
    on(event: "data", listener: (chunk: string) => void): unknown
    /**
     * `error` is emitted on a failure of the socket, and its close
     * follows; `close` once the socket has closed: the holder is gone.
     */
    on(event: "error" | "close", listener: () => void): unknown
    /** Queues `text` to be sent; false when the buffer is full. */
    write(text: string): boolean
  }

  /**
   * The holder of a test run (dogfood-10 ruling 5), started by the
   * overload of {@link spawn} with a fourth descriptor. `kill` is absent.
   */
  export interface HolderChild {
    /** The holder's pid, which is its group's id; undefined when it could not be started. */
    readonly pid: number | undefined
    /** Its stdio as the parent holds it: nothing for 0 to 2, and fd 3's socket. */
    readonly stdio: readonly [null, null, null, ReportChannel | null]
    /** Emitted when the holder could not be started, such as ENOENT for Node's path. */
    on(event: "error", listener: (error: { readonly message: string }) => void): unknown
    /**
     * Emitted once Node has reaped the holder: from then on its pid may be
     * reused, so its group is never signaled again (review finding F2).
     */
    on(event: "exit", listener: () => void): unknown
  }

  /**
   * A test command started by the holder inside the holder's own group
   * (dogfood-10 ruling 5). `kill` is absent.
   */
  export interface GroupChild {
    /** The command's pid; undefined when it could not be started. */
    readonly pid: number | undefined
    /** Emitted once the command has started. */
    on(event: "spawn", listener: () => void): unknown
    /** Emitted when the command could not be started, such as ENOENT for its program. */
    on(event: "error", listener: (error: { readonly message: string }) => void): unknown
    /** Emitted when the command ends: its exit code, or null and the name of the signal that ended it. */
    on(event: "exit", listener: (code: number | null, signal: string | null) => void): unknown
  }

  /**
   * Starts `file` with `args` (no shell) in `cwd`. `env` is the child's
   * entire environment, and `file` is resolved on its PATH. With
   * `detached: true` the child is the leader of a new session and process
   * group, whose id is its pid. Stdin reads from /dev/null; stdout and
   * stderr are piped. The child is not killed when the parent exits.
   */
  export function spawn(
    file: string,
    args: ReadonlyArray<string>,
    options: {
      readonly cwd: string
      readonly env: Readonly<Record<string, string>>
      readonly detached: true
      readonly stdio: readonly ["ignore", "pipe", "pipe"]
    },
  ): ChildProcess

  /**
   * Starts the holder of a test run as the leader of a new session and
   * process group (`detached`), whose id is its pid (dogfood-10 ruling 5).
   * Stdin reads from /dev/null, stdout and stderr are the open file
   * descriptor given twice, and fd 3 is a socket to the parent. `env` is
   * the holder's entire environment.
   */
  export function spawn(
    file: string,
    args: ReadonlyArray<string>,
    options: {
      readonly cwd: string
      readonly env: Readonly<Record<string, string>>
      readonly detached: true
      readonly stdio: readonly ["ignore", number, number, "pipe"]
    },
  ): HolderChild

  /**
   * Starts a test command inside the caller's own process group (no
   * `detached`), with stdin from /dev/null and the caller's descriptors
   * given as its stdout and stderr (dogfood-10 ruling 5). A fourth
   * descriptor, when given, becomes the command's fd 3 in place of
   * whatever the caller holds there: the holder gives /dev/null, so its
   * report channel never reaches the command (the coordinator's ruling R5;
   * review 3, F4). `env` is the command's entire environment; `file` is
   * resolved on its PATH.
   */
  export function spawn(
    file: string,
    args: ReadonlyArray<string>,
    options: {
      readonly cwd: string
      readonly env: Readonly<Record<string, string>>
      readonly stdio: readonly ["ignore", number, number] | readonly ["ignore", number, number, number]
    },
  ): GroupChild
}

declare module "node:net" {
  /**
   * A socket over a descriptor the process inherited: the holder's fd 3
   * to `tl-test` (dogfood-10 ruling 5). Only the members the holder uses.
   */
  export class Socket {
    /**
     * Wraps the inherited descriptor `fd`: the holder's fd 3, for reading
     * and writing, or `tl-test`'s stdout, for writing only (`readable:
     * false`), as Node wraps its own `process.stdout`, which puts the
     * descriptor in nonblocking mode and writes from the event loop (the
     * owner's ruling R4(b)). Throws when `fd` is not a pipe or a socket,
     * such as a regular file or a terminal.
     */
    constructor(options: { readonly fd: number; readonly readable: boolean; readonly writable: true })
    /** Delivers what arrives as UTF-8 text rather than bytes. */
    setEncoding(encoding: "utf8"): Socket
    /** Calls `listener` with each chunk of text as it arrives, in order. */
    on(event: "data", listener: (chunk: string) => void): Socket
    /** Emitted on a failure of the socket, and once it has closed, as when `tl-test` died. */
    on(event: "error" | "close", listener: () => void): Socket
    /**
     * Queues `text` to be sent, as UTF-8; false when the buffer is full.
     * With `callback`, calls it once `text` was written to the
     * descriptor, with no error, or with the error that stopped it, such
     * as EPIPE; never while the reader does not drain (ruling R4(b)).
     */
    write(text: string, callback?: (error?: { readonly message: string } | null) => void): boolean
  }
}

declare module "node:crypto" {
  /** A running digest; feed it with {@link Hash.update}, then read it once with {@link Hash.digest}. */
  export interface Hash {
    /** Adds `data` to the digest: bytes as they are, a string as its UTF-8 bytes. Returns the same digest. */
    update(data: string | Uint8Array): Hash
    /** The finished digest's raw bytes; the digest cannot be updated after. */
    digest(): Uint8Array
    /** The finished digest as lower-case hexadecimal. */
    digest(encoding: "hex"): string
  }
  /**
   * Starts a digest with the platform's implementation of `algorithm`:
   * "sha1" for git's blob ids (plan A2), "sha256" for state-file hashes
   * (plan A1).
   */
  export function createHash(algorithm: "sha1" | "sha256"): Hash
}

declare module "node:util" {
  /**
   * The WHATWG text decoder. With `fatal: true` {@link TextDecoder.decode}
   * throws a TypeError on bytes that are not valid UTF-8 instead of
   * replacing them with U+FFFD; with `ignoreBOM: true` a leading byte order
   * mark is kept as U+FEFF instead of being dropped.
   */
  export class TextDecoder {
    /**
     * With `fatal: false`, the lenient decoder `tl-test` reads its
     * output's tail with (dogfood-10 ruling 12): bytes that are not UTF-8
     * become U+FFFD.
     */
    constructor(label: "utf-8", options: { readonly fatal: boolean; readonly ignoreBOM: true })
    /** The text of `bytes`; throws as the constructor's options say. */
    decode(bytes: Uint8Array): string
  }
  /** The WHATWG text encoder, for the bytes `tl-test` writes to stdout (dogfood-10 ruling 12). */
  export class TextEncoder {
    /** The UTF-8 bytes of `text`. */
    encode(text: string): Uint8Array
  }
}

declare module "node:path" {
  /** The directory part of `path`: everything before its last segment. */
  export function dirname(path: string): string
}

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
  /** The absolute path with every symbolic link resolved; throws when it cannot be resolved. */
  export function realpathSync(path: string): string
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
    /** The number of hard links to the entry, as st_nlink: 1 for a file no other path names. */
    readonly nlink: number
    /** The numeric id of the entry's owner. */
    readonly uid: number
  }
  /**
   * The names of the entries of the directory at `path`, without `.` and
   * `..`, as raw bytes, undecoded, in no particular order. Throws when the
   * directory cannot be read.
   */
  export function readdirSync(path: string, options: { readonly encoding: "buffer" }): ReadonlyArray<Uint8Array>
  /** Reads the whole file at `path` as UTF-8 text; throws when it cannot be read. */
  export function readFileSync(path: string, encoding: "utf8"): string
  /**
   * Reads the whole file at a path, or from an open file descriptor, as
   * raw bytes with no decoding; throws when it cannot be read.
   */
  export function readFileSync(file: string | number): Uint8Array
  /**
   * The text of the symbolic link at `path`, as raw bytes, without
   * following it: the target is never opened or inspected. Throws when
   * `path` is not a link (EINVAL) or cannot be read.
   */
  export function readlinkSync(path: string, options: { readonly encoding: "buffer" }): Uint8Array
  /**
   * Opens `path` and returns its file descriptor. `flags` is either the
   * open(2) flags as a number (from {@link constants}), which fails with
   * `code` ELOOP when O_NOFOLLOW meets a symbolic link, or a mode string:
   * `"a"` to append, creating the file; `"w"` to write, creating or
   * truncating it; `"r"` to read, as for a directory to be flushed.
   * Throws when it cannot.
   */
  export function openSync(path: string, flags: number | "a" | "w" | "r"): number
  /**
   * Opens `path` as {@link openSync} does, creating it, when it is
   * created, with permission bits `mode` less the process umask; an
   * existing file keeps its mode. With O_CREAT and O_EXCL in numeric
   * `flags`, it fails with `code` EEXIST when anything is at `path`.
   */
  export function openSync(path: string, flags: number | "w", mode: number): number
  /** Sets the permission bits of the open file descriptor's file to `mode` (fchmod(2)). Throws on failure. */
  export function fchmodSync(descriptor: number, mode: number): void
  /** The status of an open file descriptor, which cannot be a link. Throws when it cannot be read. */
  export function fstatSync(descriptor: number): {
    /** Whether the descriptor is a regular file. */
    isFile(): boolean
    /** The file's type and permission bits, as st_mode. */
    readonly mode: number
    /** The file's size in bytes, for the tail `tl-test` reads (dogfood-10 ruling 12). */
    readonly size: number
  }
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
    /** Open for reading and writing: `tl-test`'s output file (dogfood-10 ruling 12). */
    readonly O_RDWR: number
    /** Create the file when nothing is at the path. */
    readonly O_CREAT: number
    /** With O_CREAT, fail with EEXIST when anything is at the path. */
    readonly O_EXCL: number
    /** For `accessSync`: execute permission (dogfood-11 ruling 7). */
    readonly X_OK: number
  }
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
  /**
   * Writes `length` bytes of `buffer` from `offset` to the descriptor and
   * returns how many were written, which may be fewer. Throws on failure.
   */
  export function writeSync(fd: number, buffer: Uint8Array, offset: number, length: number): number
  /** Flushes the descriptor's data and metadata to storage (fsync(2)). Throws on failure. */
  export function fsyncSync(fd: number): void
  /**
   * Renames `oldPath` to `newPath`, replacing a file there, in one step
   * (rename(2)) when both are on one file system. Throws on failure.
   */
  export function renameSync(oldPath: string, newPath: string): void
}
