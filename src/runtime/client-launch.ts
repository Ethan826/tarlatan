// The shapes of a client launch: what is started, the running client it
// becomes and the calls that write its raw file. spawn.ts starts the
// client, raw-output.ts writes the file, and Program reads these shapes.
import { type Array as Arr, type Effect, type Option, Schema } from "effect"
import type { Stream } from "effect"
import type {
  ClientExit,
  ClientStartFailed,
  StdoutLine,
} from "../domain/process.ts"

/**
 * The raw file could not be written or closed while the client ran. The
 * client was not stopped; the raw file may be incomplete.
 */
export class RawOutputFailed extends Schema.TaggedError<RawOutputFailed>()(
  "RawOutputFailed",
  {
    rawPath: Schema.String,
    reason: Schema.String,
  },
) {}

/**
 * One client to start: its argv (executable first), directory, whole
 * environment and raw file.
 */
export interface ClientLaunch {
  readonly argv: Arr.NonEmptyReadonlyArray<string>
  readonly cwd: string
  /**
   * The client's entire environment; build it with `clientEnvironment`
   * (decision P2).
   */
  readonly env: Readonly<Record<string, string>>
  /** The file every byte of output is appended to; created when missing. */
  readonly rawPath: string
  /**
   * Called once, synchronously, when the starter sees the client close (the
   * child's `close`, also after a failed start), before `exit` completes and
   * whether or not anything awaits it: the Runtime's report that the client
   * has exited (dogfood-33 ruling 2, review F1). None when nobody asks.
   */
  readonly onClose?: () => void
}

/** A started client. */
export interface RunningClient {
  readonly pid: number
  /** The client's process group: equal to `pid`, since it leads a new group. */
  readonly pgid: number
  /**
   * The leader's start time, read once after spawn; none when the read failed
   * or did not list it.
   */
  readonly leaderStartedAt: Option.Option<string>
  /**
   * Stdout as lines without their ends (`\n`, `\r\n` or `\r`), in order,
   * ending when stdout closes; each is strict UTF-8 text or an
   * `UndecodableLine` (stdout-lines.ts). Lines are buffered from spawn,
   * and the stream can be consumed once.
   */
  readonly lines: Stream.Stream<StdoutLine>
  /**
   * Completes once the leader has exited and its output is closed. Fails
   * with {@link RawOutputFailed} when the raw file could not be fully
   * written (a departure from the plan's signature, which has no error).
   */
  readonly exit: Effect.Effect<ClientExit, RawOutputFailed>
}

/**
 * Starts a client. Fails with {@link ClientStartFailed} when the raw file
 * cannot be opened or the client cannot be started; then nothing runs.
 */
export type StartClient = (
  launch: ClientLaunch,
) => Effect.Effect<RunningClient, ClientStartFailed>

/**
 * Reads one process's start time from a raw listing; Program passes Format's
 * `startTimeOf`.
 */
export type ReadStartTime = (
  listing: string,
  pid: number,
) => Option.Option<string>

/**
 * The raw file's calls, each throwing on failure: open for appending
 * (creating the file), append every byte of a chunk, close.
 */
export interface RawFileCalls {
  /** Opens `path` for appending, creating it, and returns the descriptor. */
  readonly open: (path: string) => number
  /** Appends every byte of `bytes`. */
  readonly append: (descriptor: number, bytes: Uint8Array) => void
  /** Closes the descriptor. */
  readonly close: (descriptor: number) => void
}
