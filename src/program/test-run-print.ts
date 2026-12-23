// What `tl-test` prints: the tail, a refusal's hint, then the result line,
// within one deadline, with the verdict read only after the tail and the
// hint were taken.
import { Duration, Effect, MutableRef, Option, String } from "effect"
import {
  printedLine,
  printedTail,
  type TestVerdict,
  unlessInterrupted,
  unprintedExitCode,
} from "../features/test-outcome.ts"
import { printDeadlineSeconds, type TextSink } from "../runtime/test-stdout.ts"

/**
 * What `tl-test` prints: the name it gives, the output's tail, and the
 * verdict as the run left it, which an interruption before the result
 * line can still replace (rulings 7 and 8).
 */
export interface Printed {
  readonly name: Option.Option<string>
  readonly tail: string
  /**
   * The line printed after the tail and before the result line: a
   * `no-pattern-match` refusal's patterns (dogfood-32 ruling 3); none for
   * every other run.
   */
  readonly hint: Option.Option<string>
  readonly verdict: TestVerdict
}

/**
 * Prints the tail, then the result line, through `sink`, and returns the
 * exit code (A9, rulings 7, 8 and 12; the owner's rulings R4(a) and (b)).
 * The verdict is read only after stdout took the whole tail: an
 * interruption recorded in `received` before then, even one that came
 * while stdout was full, turns it into INTERRUPTED, exit 6 (correction 3,
 * F3). The whole print has one deadline, {@link printDeadlineSeconds};
 * when it passes, or a write fails for good, the code is
 * {@link unprintedExitCode}, never the outcome's (F1). Never fails.
 */
export const printRun = (
  sink: TextSink,
  printed: Printed,
  received: MutableRef.MutableRef<Option.Option<string>>,
): Effect.Effect<number> =>
  Effect.map(
    Effect.timeoutOption(
      Effect.option(printedParts(sink, printed, received)),
      Duration.seconds(printDeadlineSeconds),
    ),
    (delivered) =>
      Option.getOrElse(Option.flatten(delivered), () => unprintedExitCode),
  )

/**
 * Writes the tail and the hint in one write, reads the verdict as it now
 * stands, writes its line, and gives its code.
 */
const printedParts = (
  sink: TextSink,
  printed: Printed,
  received: MutableRef.MutableRef<Option.Option<string>>,
) =>
  Effect.gen(function* () {
    yield* sink(`${printedTail(printed.tail)}${printedHint(printed.hint)}`)
    const verdict = unlessInterrupted(
      printed.name,
      MutableRef.get(received),
      printed.verdict,
    )
    yield* sink(printedLine(verdict))
    return verdict.exitCode
  })

/** The hint with its line break; empty without one. */
const printedHint = (hint: Option.Option<string>): string =>
  Option.match(hint, {
    onNone: () => String.empty,
    onSome: (line) => `${line}\n`,
  })
