// The words of a result line: the lead, the printable argument, the elapsed
// seconds and the signal names, apart from choosing the verdict they go in.
import { Array as Arr, Option, Record, String, pipe } from "effect"
import type { RunEnded } from "../domain/test-runs.ts"

/**
 * Milliseconds in a second, for the elapsed time printed to one decimal place.
 */
export const millisPerSecond = 1000

/** A shell's exit status for a death by signal n is 128 plus n (A11). */
export const signalExitOffset = 128

/**
 * Characters shown as they are in a result line: printable ASCII; anything else
 * prints as `?`.
 */
export const unprintable = /[^ -~]/gu

/**
 * ", possibly SIGKILL" and the like for an exit status above 128; nothing
 * otherwise.
 */
export const possibly = (
  signalNumbers: Record.ReadonlyRecord<string, number>,
  code: number,
): string =>
  code > signalExitOffset
    ? `, possibly ${signalName(signalNumbers, code - signalExitOffset)}`
    : ""

/**
 * The platform's name for signal number `signal`, the first in
 * `signalNumbers`' order when two names share it, or "signal <n>" when
 * none has it.
 */
export const signalName = (
  signalNumbers: Record.ReadonlyRecord<string, number>,
  signal: number,
): string =>
  pipe(
    Arr.findFirst(Record.toEntries(signalNumbers), numbered(signal)),
    Option.map(nameOf),
    Option.getOrElse(() => `signal ${signal.toString()}`),
  )

/** Whether a name and number pair has the number `signal`. */
export const numbered =
  (signal: number) =>
  ([, number]: readonly [string, number]): boolean =>
    number === signal

/** The name of a name and number pair. */
export const nameOf = ([name]: readonly [string, number]): string => name

/** The run's elapsed time in seconds, to one decimal place. */
export const seconds = (ended: RunEnded): string =>
  (ended.elapsedMillis / millisPerSecond).toFixed(1)

/**
 * The words a result line begins with: `tl-test <name>:`, or `tl-test:` when no
 * name was given.
 */
export const lead = (name: Option.Option<string>): string =>
  Option.match(name, {
    onNone: () => "tl-test:",
    onSome: (given) => `tl-test ${shown(given)}:`,
  })

/** ": <argument>" for a refusal that concerns one; nothing otherwise. */
export const argumentNote = (argument: string): string =>
  String.isEmpty(argument) ? "" : `: ${shown(argument)}`

/**
 * Text as a result line shows it, every character outside printable ASCII as
 * `?`, so it stays one line.
 */
export const shown = (text: string): string =>
  pipe(text, String.replace(unprintable, "?"))
