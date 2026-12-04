// The project installs no Node type package; this declares the parts of Bun's
// Node-compatible `node:child_process` and `node:fs` that the Runtime layer
// uses (Bun 1.3.6): `statSync`, `realpathSync`, and `lstatSync` and
// `readFileSync` for the attribute check (plan B11c), and for the snapshot
// (plan A2) the reads of a worktree entry that never follow a link, the
// preflight's directory listing (review finding B08), the temporary index
// directory and `node:crypto`'s SHA-1. git's output is read as raw bytes and
// decoded with `node:util`'s strict UTF-8 decoder (review finding B17). For the
// assisted cycle (plan A1): `spawn` for a client process, the file calls of the
// atomic state-file publish, `createHash` from `node:crypto` and `dirname` from
// `node:path`. Since dogfood-15 `spawn` also starts git, `ps` and the version
// read, and `execFile` is not declared (owner ruling 1): its output bound
// signals the child. `spawn` takes the child's whole environment, required, so
// no call inherits the parent's, and its child type declares no `kill`, so
// Runtime has no typed way to signal a process (plan "Global constraints"). For
// `tl-test` (dogfood-10 ruling 9): a `spawn` overload for the holder, a new
// group with a fourth descriptor, its `stdio` and its `exit` event (the
// confirmation that it is gone), one for a command in the caller's group with
// stdio ["ignore", fd, fd] and its `exit` event, `node:net`'s `Socket` over the
// holder's fd 3, the reads of the output file's tail through the descriptor
// held (`fstatSync`'s size, `readSync`, a lenient `TextDecoder`), `lstatSync`
// without throwing for a missing entry, `O_RDWR`, and `TextEncoder` for stdout.
// No child type gains `kill`. Correction 3: a fourth descriptor for the
// command, its fd 3 on /dev/null (ruling R5), and `Socket` over stdout written
// with a callback, so the print's deadline can pass (ruling R4(b)).
declare module "node:child_process" {
  /** A child's piped stdout or stderr. */
  export interface ChildOutput {
    /** Calls `listener` with each chunk of bytes as it arrives, in order. */
    on(event: "data", listener: (chunk: Uint8Array) => void): unknown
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
}

declare module "node:child_process" {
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
  }
}

declare module "node:child_process" {
  export interface ChildProcess {
    /**
     * Emitted when the child could not be started, such as ENOENT for the file
     * or the directory.
     */
    on(
      event: "error",
      listener: (error: { readonly message: string }) => void,
    ): unknown
    /**
     * Emitted after the child has ended and its stdout and stderr have
     * closed: the exit code, or null and the name of the signal that ended
     * it.
     */
    on(
      event: "close",
      listener: (code: number | null, signal: string | null) => void,
    ): unknown
  }
}

declare module "node:child_process" {
  /**
   * The holder of a test run (dogfood-10 ruling 5), started by the
   * overload of {@link spawn} with a fourth descriptor. `kill` is absent.
   */
  export interface HolderChild {
    /**
     * The holder's pid, which is its group's id; undefined when it could not be
     * started.
     */
    readonly pid: number | undefined
    /**
     * Its stdio as the parent holds it: nothing for 0 to 2, and fd 3's socket.
     */
    readonly stdio: readonly [null, null, null, ReportChannel | null]
    /**
     * Emitted when the holder could not be started, such as ENOENT for Node's
     * path.
     */
    on(
      event: "error",
      listener: (error: { readonly message: string }) => void,
    ): unknown
    /**
     * Emitted once Node has reaped the holder: from then on its pid may be
     * reused, so its group is never signaled again (review finding F2).
     */
    on(event: "exit", listener: () => void): unknown
  }
}

declare module "node:child_process" {
  /**
   * A test command started by the holder inside the holder's own group
   * (dogfood-10 ruling 5). `kill` is absent.
   */
  export interface GroupChild {
    /** The command's pid; undefined when it could not be started. */
    readonly pid: number | undefined
    /** Emitted once the command has started. */
    on(event: "spawn", listener: () => void): unknown
    /**
     * Emitted when the command could not be started, such as ENOENT for its
     * program.
     */
    on(
      event: "error",
      listener: (error: { readonly message: string }) => void,
    ): unknown
    /**
     * Emitted when the command ends: its exit code, or null and the name of the
     * signal that ended it.
     */
    on(
      event: "exit",
      listener: (code: number | null, signal: string | null) => void,
    ): unknown
  }
}

declare module "node:child_process" {
  /**
   * Starts `file` with `args` (no shell) in `cwd`. `env` is the child's
   * entire environment, and `file` is resolved on its PATH. With
   * `detached: true` the child is the leader of a new session and process
   * group, whose id is its pid, as a client is; without it the child stays
   * in tarlatan's process group, as git, `ps` and the version read do
   * (dogfood-15, owner ruling 2). Stdin reads from /dev/null; stdout and
   * stderr are piped. The child is not killed when the parent exits.
   * Options such as `timeout`, `killSignal` or `maxBuffer`, which would
   * signal the child, are not declared, and the process gate forbids them.
   */
  export function spawn(
    file: string,
    args: ReadonlyArray<string>,
    options: {
      readonly cwd: string
      readonly env: Readonly<Record<string, string>>
      readonly detached?: true
      readonly stdio: readonly ["ignore", "pipe", "pipe"]
    },
  ): ChildProcess
}

declare module "node:child_process" {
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
}

declare module "node:child_process" {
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
      readonly stdio:
        | readonly ["ignore", number, number]
        | readonly ["ignore", number, number, number]
    },
  ): GroupChild
}
