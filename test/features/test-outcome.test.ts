// A run's verdict and what `tl-test` prints (C7, A9, A11; dogfood-10
// rulings 7 and 12), on values built by hand: the outcome, the result line
// exactly as the design's table has it, the exit code, the interruption's
// precedence, both orders of the race at the limit, and the tail's cut,
// its unsafe characters and its byte bound (review finding F7).
import { describe, it, expect } from "@effect/vitest"
import {
  RunEnded,
  CommandSignaled,
  RunHolderDied,
  RunStoppedAtLimit,
  CommandExited,
  RunGroupSurvived,
  RunStoppedForInterruption,
  type EndedRun,
} from "../../src/domain/test-holder.ts"
import { Option } from "effect"
import { classifyRun } from "../../src/features/test-outcome.ts"
import { exited, posixSignals } from "./test-outcome-fixtures.ts"

const classifyWith = (
  signalNumbers: Readonly<Record<string, number>>,
  run: EndedRun,
) => {
  const verdict = classifyRun({
    name: "unit",
    timeLimitSeconds: 2,
    run,
    interruption: Option.none(),
    signalNumbers,
  })
  return [verdict.line, verdict.exitCode]
}

const classify = (
  run: EndedRun,
  interruption: Option.Option<string> = Option.none(),
) => {
  const verdict = classifyRun({
    name: "unit",
    timeLimitSeconds: 2,
    run,
    interruption,
    signalNumbers: posixSignals,
  })
  return [verdict.line, verdict.exitCode]
}

describe("classifyRun (C7)", () => {
  it("passes exit 0 with the elapsed seconds to one decimal place", () => {
    expect(classify(exited(0))).toEqual(["tl-test unit: PASSED in 1.2s", 0])
    expect(classify(exited(0, 2000))).toEqual([
      "tl-test unit: PASSED in 2.0s",
      0,
    ])
  })

  it("fails a non-zero exit", () => {
    expect(classify(exited(3))).toEqual([
      "tl-test unit: FAILED (exit 3) in 1.2s",
      1,
    ])
  })

  it("notes the signal an exit above 128 may stand for (A11)", () => {
    expect(classify(exited(137))).toEqual([
      "tl-test unit: FAILED (exit 137, possibly SIGKILL) in 1.2s",
      1,
    ])
    expect(classify(exited(143))).toEqual([
      "tl-test unit: FAILED (exit 143, possibly SIGTERM) in 1.2s",
      1,
    ])
    expect(classify(exited(138))).toEqual([
      "tl-test unit: FAILED (exit 138, possibly signal 10) in 1.2s",
      1,
    ])
    expect(classify(exited(128))).toEqual([
      "tl-test unit: FAILED (exit 128) in 1.2s",
      1,
    ])
  })

  it(
    "names a signal by the platform's mapping, not by a fixed table (F5 " +
      "of correction 2)",
    () => {
      expect(
        classifyWith({ ...posixSignals, SIGXCPU: 24 }, exited(152)),
      ).toEqual([
        "tl-test unit: FAILED (exit 152, possibly SIGXCPU) in 1.2s",
        1,
      ])
      expect(
        classifyWith({ ...posixSignals, SIGBUS: 10 }, exited(138)),
      ).toEqual(["tl-test unit: FAILED (exit 138, possibly SIGBUS) in 1.2s", 1])
      expect(
        classifyWith({ ...posixSignals, SIGUSR1: 10 }, exited(138)),
      ).toEqual([
        "tl-test unit: FAILED (exit 138, possibly SIGUSR1) in 1.2s",
        1,
      ])
      expect(classify(exited(134))).toEqual([
        "tl-test unit: FAILED (exit 134, possibly SIGABRT) in 1.2s",
        1,
      ])
      expect(classifyWith({}, exited(137))).toEqual([
        "tl-test unit: FAILED (exit 137, possibly signal 9) in 1.2s",
        1,
      ])
    },
  )

  it(
    "kills a command that died by a signal tl-test did not send, its own " +
      "SIGTERM included",
    () => {
      const signaled = new RunEnded({
        end: new CommandSignaled({ signal: "SIGTERM" }),
        limitSignalFirst: false,
        elapsedMillis: 10,
      })
      expect(classify(signaled)).toEqual([
        "tl-test unit: KILLED (signal SIGTERM)",
        2,
      ])
    },
  )

  it("names the holder when fd 3 closed with no end report", () => {
    expect(classify(new RunHolderDied())).toEqual([
      "tl-test unit: KILLED (the run's holder died before reporting)",
      2,
    ])
  })

  it(
    "times out when the limit's SIGTERM came first, whatever the command " +
      "then did",
    () => {
      expect(
        classify(new RunStoppedAtLimit({ limitSignalSent: true })),
      ).toEqual(["tl-test unit: TIMED OUT after 2s", 3])
      const endedAfterSignal = (end: CommandExited | CommandSignaled) =>
        new RunEnded({ end, limitSignalFirst: true, elapsedMillis: 2000 })
      expect(
        classify(endedAfterSignal(new CommandExited({ code: 0 }))),
      ).toEqual(["tl-test unit: TIMED OUT after 2s", 3])
      expect(
        classify(endedAfterSignal(new CommandSignaled({ signal: "SIGTERM" }))),
      ).toEqual(["tl-test unit: TIMED OUT after 2s", 3])
    },
  )

  it(
    "does not time out when the limit's " + "SIGTERM could not be sent (F1)",
    () => {
      expect(
        classify(new RunStoppedAtLimit({ limitSignalSent: false })),
      ).toEqual([
        "tl-test unit: KILLED (the run's holder died before reporting)",
        2,
      ])
    },
  )

  it(
    "gives no normal verdict when the holder's exit was never confirmed " +
      "(F2)",
    () => {
      expect(classify(new RunGroupSurvived())).toEqual([
        "tl-test unit: KILLED (the run's group did not end after SIGKILL)",
        2,
      ])
    },
  )

  it(
    "does not time out when the end was learned before the limit's " +
      "SIGTERM (the other order)",
    () => {
      expect(classify(exited(0, 2000))).toEqual([
        "tl-test unit: PASSED in 2.0s",
        0,
      ])
      const signaledFirst = new RunEnded({
        end: new CommandSignaled({ signal: "SIGTERM" }),
        limitSignalFirst: false,
        elapsedMillis: 2000,
      })
      expect(classify(signaledFirst)).toEqual([
        "tl-test unit: KILLED (signal SIGTERM)",
        2,
      ])
    },
  )

  it("puts INTERRUPTED before every other outcome", () => {
    const interrupted = ["tl-test unit: INTERRUPTED (signal SIGINT)", 6]
    expect(classify(exited(0), Option.some("SIGINT"))).toEqual(interrupted)
    expect(
      classify(
        new RunStoppedAtLimit({ limitSignalSent: true }),
        Option.some("SIGINT"),
      ),
    ).toEqual(interrupted)
    expect(classify(new RunHolderDied(), Option.some("SIGINT"))).toEqual(
      interrupted,
    )
    expect(classify(new RunGroupSurvived(), Option.some("SIGINT"))).toEqual(
      interrupted,
    )
    expect(
      classify(new RunStoppedForInterruption({ signal: "SIGINT" })),
    ).toEqual(interrupted)
  })
})
