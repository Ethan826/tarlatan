// The shapes of a `tl-test` run's group: the interruption watch every
// event arrives through, and the one run to start. test-group.ts holds the
// `process` access that fills them.
import type { Array as Arr, MutableRef, Option, Queue } from "effect"
import type { RunEvent } from "./test-events.ts"

/**
 * The interruption watch, installed for the whole of `tl-test`'s work
 * and removed after the result line is printed: the first signal
 * received, if any, and the queue every event of the run arrives on.
 */
export interface RunWatch {
  /** The first interrupting signal `tl-test` received, if any. */
  readonly received: MutableRef.MutableRef<Option.Option<string>>
  /** Every event of the run, in order of arrival, signals included. */
  readonly events: Queue.Queue<RunEvent>
  /**
   * The handler registered for each interrupting signal, removed when the scope
   * closes.
   */
  readonly listener: (signal: string) => void
}

/**
 * One run to start: Node's absolute path and the holder's script, the
 * command's argv (program first), directory and whole environment, the
 * run's directory, the output file's descriptor, the time limit and the
 * two graces, in seconds, each at most 10 (ruling 6).
 */
export interface GroupStart {
  readonly node: string
  readonly holderScript: string
  readonly argv: Arr.NonEmptyReadonlyArray<string>
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  readonly runDirectory: string
  readonly outputDescriptor: number
  readonly timeLimitSeconds: number
  readonly graceAfterExitSeconds: number
  readonly graceAtEndSeconds: number
}

/**
 * A started holder: its pid when it has one, whether Node has reported its
 * exit, and the send of the run's request over its channel, which starts
 * the command (false when it was not sent at once, or there is no
 * channel).
 */
export interface StartedHolder {
  readonly pid: Option.Option<number>
  readonly exited: MutableRef.MutableRef<boolean>
  /**
   * Sends the run's request over the channel, which starts the command;
   * called only after the start is recorded (dogfood-26 ruling 5).
   */
  readonly send: (request: string) => boolean
}
