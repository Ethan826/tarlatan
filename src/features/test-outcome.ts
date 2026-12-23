// A run's verdict and what `tl-test` prints (design, "The runner,
// `tl-test`", step 6; C7, A9, A11; dogfood-10 rulings 7, 8 and 12). Pure:
// Runtime reports how the run ended and hands over the output's last
// bytes, already decoded; this module chooses the outcome, writes the
// result line exactly as the design's table has it, and puts it after the
// tail test-tail.ts renders.
import { Array as Arr, Match, Option, Record, String } from "effect"
import {
  type TestOutcome,
  TestOutcomes,
  type TestRefused,
  outcomeExitCode,
} from "../domain/test-runs.ts"
import { type EndedRun, type RunEnded } from "../domain/test-holder.ts"
import { outputTail } from "./test-tail.ts"
import {
  possibly,
  seconds,
  lead,
  argumentNote,
  shown,
} from "./test-verdict-text.ts"

/**
 * A run's verdict: its outcome, the result line `tl-test` prints last, and its
 * exit code.
 */
export interface TestVerdict {
  readonly outcome: TestOutcome
  readonly line: string
  readonly exitCode: number
}

/**
 * What a run's verdict is chosen from: the command's name, its time
 * limit in seconds, how the run ended, the signal that interrupted
 * `tl-test`, if one did before the outcome was printed, and the
 * platform's signal numbers by name, as Node's `os.constants.signals`
 * gives them, for naming the signal an exit status above 128 may stand
 * for (A11, review finding F5 of correction 2).
 */
export interface RunToClassify {
  readonly name: string
  readonly timeLimitSeconds: number
  readonly run: EndedRun
  readonly interruption: Option.Option<string>
  readonly signalNumbers: Record.ReadonlyRecord<string, number>
}

/**
 * The exit code when the result line could not be delivered to stdout
 * (the owner's ruling R4(a) and (b)): a write failed with an error other
 * than a temporary EAGAIN, EWOULDBLOCK or EINTR, or stdout did not take
 * the whole print within its deadline. Sysexits' EX_IOERR, outside the
 * outcomes' 0 to 6, so a caller never reads an outcome whose line was
 * dropped.
 */
export const unprintedExitCode = 74

/**
 * Chooses a run's outcome (C7, dogfood-10 ruling 7). INTERRUPTED comes
 * first, whatever else happened. TIMED OUT when `tl-test`'s limit SIGTERM
 * was sent before it learned of the end; when it could not be sent, the
 * holder was gone (review finding F1). KILLED, naming the holder, when
 * fd 3 closed with no end report; KILLED, naming the group, when the
 * holder's exit was never confirmed (F2). KILLED with the signal when the
 * command died by one `tl-test` did not send. PASSED for exit 0, even
 * though the group is killed afterward; FAILED otherwise.
 */
export const classifyRun = (input: RunToClassify): TestVerdict =>
  Option.match(interruptionOf(input), {
    onSome: (signal) => interruptedVerdict(Option.some(input.name), signal),
    onNone: () => endedVerdict(input),
  })

/**
 * The REFUSED verdict: the reason's value and the argument it concerns, exit 4.
 */
export const refusedVerdict = (
  name: Option.Option<string>,
  refused: TestRefused,
): TestVerdict =>
  verdict(
    TestOutcomes.Refused,
    `${lead(name)} REFUSED: ${refused.reason}${argumentNote(refused.argument)}`,
  )

/** The DID NOT START verdict with its reason, exit 5. */
export const didNotStartVerdict = (
  name: Option.Option<string>,
  reason: string,
): TestVerdict =>
  verdict(
    TestOutcomes.DidNotStart,
    `${lead(name)} DID NOT START: ${shown(reason)}`,
  )

/**
 * The INTERRUPTED verdict naming the signal `tl-test` received, exit 6 (A6,
 * dogfood-10 ruling 8).
 */
export const interruptedVerdict = (
  name: Option.Option<string>,
  signal: string,
): TestVerdict =>
  verdict(
    TestOutcomes.Interrupted,
    `${lead(name)} INTERRUPTED (signal ${shown(signal)})`,
  )

/**
 * `verdict`, unless `tl-test` was interrupted before printing it; then
 * INTERRUPTED, which takes precedence over every other outcome (ruling 7).
 */
export const unlessInterrupted = (
  name: Option.Option<string>,
  interruption: Option.Option<string>,
  verdict: TestVerdict,
): TestVerdict =>
  Option.match(interruption, {
    onNone: () => verdict,
    onSome: (signal) => interruptedVerdict(name, signal),
  })

/**
 * Everything `tl-test` prints: the tail as test-tail.ts renders it, then
 * the result line last, each ending in a line break (A9).
 */
export const printedText = (tail: string, result: TestVerdict): string =>
  `${printedTail(tail)}${printedLine(result)}`

/**
 * The first part of what `tl-test` prints: the tail as test-tail.ts
 * renders it, each line ending in a line break; empty for no output. It
 * is written before the verdict is final, so an interruption that comes
 * while stdout takes it still turns the verdict into INTERRUPTED
 * (rulings 7 and 8; correction 3, F3).
 */
export const printedTail = (tail: string): string =>
  String.ReducerConcat.combineAll(Arr.map(outputTail(tail), lineWithBreak))

/**
 * The last part of what `tl-test` prints: the result line and its line break
 * (A9).
 */
export const printedLine = (result: TestVerdict): string =>
  lineWithBreak(result.line)

/** A printed line with its line break. */
const lineWithBreak = (line: string): string => `${line}\n`

/**
 * The interruption: the signal `tl-test` received, or the one its run was
 * stopped for.
 */
const interruptionOf = (input: RunToClassify): Option.Option<string> =>
  Option.orElse(input.interruption, () =>
    Match.valueTags(input.run, {
      RunStoppedForInterruption: (stopped) => Option.some(stopped.signal),
      RunEnded: () => Option.none(),
      RunStoppedAtLimit: () => Option.none(),
      RunHolderDied: () => Option.none(),
      RunGroupSurvived: () => Option.none(),
    }),
  )

/** The verdict of a run `tl-test` was not interrupted during. */
const endedVerdict = (input: RunToClassify): TestVerdict =>
  Match.valueTags(input.run, {
    RunEnded: (ended) =>
      ended.limitSignalFirst ? timedOut(input) : commandVerdict(input, ended),
    RunStoppedAtLimit: (stopped) =>
      stopped.limitSignalSent ? timedOut(input) : holderDied(input.name),
    RunStoppedForInterruption: (stopped) =>
      interruptedVerdict(Option.some(input.name), stopped.signal),
    RunHolderDied: () => holderDied(input.name),
    RunGroupSurvived: () =>
      verdict(
        TestOutcomes.Killed,
        String.ReducerConcat.combineAll([
          `${lead(Option.some(input.name))} KILLED `,
          "(the run's group did not end after SIGKILL)",
        ]),
      ),
  })

/** KILLED, naming the holder: it died before reporting an end (ruling 7). */
const holderDied = (name: string): TestVerdict =>
  verdict(
    TestOutcomes.Killed,
    String.ReducerConcat.combineAll([
      `${lead(Option.some(name))} KILLED `,
      "(the run's holder died before reporting)",
    ]),
  )

/** TIMED OUT after the command's limit, exit 3. */
const timedOut = (input: RunToClassify): TestVerdict =>
  verdict(
    TestOutcomes.TimedOut,
    String.ReducerConcat.combineAll([
      `${lead(Option.some(input.name))} TIMED OUT after `,
      `${input.timeLimitSeconds.toString()}s`,
    ]),
  )

/** PASSED, FAILED or KILLED from how the command itself ended. */
const commandVerdict = (input: RunToClassify, ended: RunEnded): TestVerdict =>
  Match.valueTags(ended.end, {
    CommandExited: (exited) =>
      exited.code === 0
        ? verdict(
            TestOutcomes.Passed,
            `${lead(Option.some(input.name))} PASSED in ${seconds(ended)}s`,
          )
        : failed(input, exited.code, ended),
    CommandSignaled: (signaled) =>
      verdict(
        TestOutcomes.Killed,
        String.ReducerConcat.combineAll([
          `${lead(Option.some(input.name))} KILLED `,
          `(signal ${shown(signaled.signal)})`,
        ]),
      ),
  })

/**
 * FAILED with the exit status, noting the signal it may stand for above 128
 * (A11).
 */
const failed = (
  input: RunToClassify,
  code: number,
  ended: RunEnded,
): TestVerdict =>
  verdict(
    TestOutcomes.Failed,
    String.ReducerConcat.combineAll([
      `${lead(Option.some(input.name))} FAILED `,
      `(exit ${code.toString()}${possibly(input.signalNumbers, code)}) `,
      `in ${seconds(ended)}s`,
    ]),
  )

/** A verdict for `outcome` with its line and its exit code. */
const verdict = (outcome: TestOutcome, line: string): TestVerdict => ({
  outcome,
  line,
  exitCode: outcomeExitCode(outcome),
})
