// The project installs no Node or Bun type package; this declares the
// members of the `process` global (Bun 1.3.6, Node 26) that tarlatan's
// four `process` modules use, and nothing else (owner ruling on A1,
// 2026-11-19; dogfood-10 ruling 9): `argv`, `env` and `exit` for the
// CLI's entry, src/facade/main.ts, and `tl-test`'s, src/facade/tl-test.ts;
// `kill`, `pid`, `on` and `off` for src/runtime/test-group.ts; and `kill`,
// `pid`, `on`, `argv` and `exit` for src/runtime/test-holder.ts, whose
// `on` takes every signal it ignores (review finding F1 of correction 2),
// the fault signals excepted (the owner's ruling R4(c)). The
// process gate (test/runtime/git-process-gate.test.ts) still forbids
// every reference to `process` outside those four modules, and each
// member outside its module's list, so this declaration widens what
// compiles, not what passes. The gate does not count the name declared
// below as a reference (owner ruling, 2026-11-20), but it counts every
// use of it, in this file as anywhere else.
// The test-only declaration in test/runtime/bun-spawn.d.ts adds
// `execPath` to {@link Process} by interface merging and declares no
// second `process`.

/**
 * The signals `tl-test` handles and the holder ignores (dogfood-10 rulings 5
 * and 8).
 */
type HandledSignal = "SIGTERM" | "SIGINT" | "SIGHUP"

/**
 * Every catchable signal whose default action ends or stops a process,
 * on macOS or Linux, except the fault signals SIGSEGV, SIGBUS, SIGFPE and
 * SIGILL, which keep their default (the owner's ruling R4(c)): the
 * holder ignores each, so a command that signals its own group with one
 * cannot end the holder (dogfood-10 ruling 5, review finding F1 of
 * correction 2). A name the platform lacks is an ordinary event to Node,
 * never raised.
 */
type HolderIgnoredSignal =
  | HandledSignal
  | "SIGQUIT"
  | "SIGTRAP"
  | "SIGABRT"
  | "SIGUSR1"
  | "SIGUSR2"
  | "SIGPIPE"
  | "SIGALRM"
  | "SIGSTKFLT"
  | "SIGTSTP"
  | "SIGTTIN"
  | "SIGTTOU"
  | "SIGXCPU"
  | "SIGXFSZ"
  | "SIGVTALRM"
  | "SIGPROF"
  | "SIGIO"
  | "SIGPOLL"
  | "SIGPWR"
  | "SIGSYS"
  | "SIGEMT"
  | "SIGLOST"

/** The parts of the `process` global that tarlatan declares. */
interface Process {
  /**
   * The runtime's executable, the script's path, then the script's
   * arguments: for `bun src/facade/main.ts --config <path> status`, the
   * owner's words start at index 2.
   */
  readonly argv: ReadonlyArray<string>
  /**
   * The process environment, by variable name; a child started without
   * an environment of its own inherits it.
   */
  readonly env: Record<string, string>
  /** Ends the process at once with exit status `code`; never returns. */
  exit(code: number): never
  /** This process's pid; the holder's is its group's id. */
  readonly pid: number
  /**
   * Sends `signal` to process `pid`, or to the process group `-pid` when
   * `pid` is negative. Throws when nothing matches (ESRCH) or the signal
   * is not permitted. Only `killGroup` in test-group.ts calls it.
   */
  kill(pid: number, signal: "SIGTERM" | "SIGKILL"): true
}

// The signal listeners of `Process`, merged into it.
interface Process {
  /**
   * Calls `listener` with the signal's name each time `signal` arrives, instead
   * of Node's default action.
   */
  on(signal: HandledSignal, listener: (signal: string) => void): Process
  /**
   * The holder's form of {@link Process.on}: `listener` runs instead of
   * the signal's default action, so a listener that does nothing keeps
   * the process alive and running through it.
   */
  on(signal: HolderIgnoredSignal, listener: () => void): Process
  /**
   * Removes a listener {@link Process.on} added; with none left, Node's default
   * action returns.
   */
  off(signal: HandledSignal, listener: (signal: string) => void): Process
}

/** The `process` global of Bun and Node, limited to {@link Process}. */
declare const process: Process
