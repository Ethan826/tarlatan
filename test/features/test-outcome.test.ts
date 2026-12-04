// A run's verdict and what `tl-test` prints (C7, A9, A11; dogfood-10
// rulings 7 and 12), on values built by hand: the outcome, the result line
// exactly as the design's table has it, the exit code, the interruption's
// precedence, both orders of the race at the limit, and the tail's cut,
// its unsafe characters and its byte bound (review finding F7).
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { TextDecoder, TextEncoder } from "node:util"
import {
  CommandExited,
  CommandSignaled,
  type EndedRun,
  RunEnded,
  RunGroupSurvived,
  RunHolderDied,
  RunStoppedAtLimit,
  RunStoppedForInterruption,
  TestRefusalReasons,
  TestRefused,
} from "../../src/domain/test-runs.ts"
import {
  classifyRun,
  didNotStartVerdict,
  printedText,
  refusedVerdict,
  unlessInterrupted,
} from "../../src/features/test-outcome.ts"
import { outputTail } from "../../src/features/test-tail.ts"

/**
 * A platform's signal numbers by name, as Node's `os.constants.signals`
 * gives them (F5 of correction 2): POSIX's numbers that macOS and Linux
 * share, and no signal 10, so a number the platform lacks is printed as
 * a number. SIGIOT shares SIGABRT's 6 after it, as on Linux.
 */
const posixSignals = {
  SIGHUP: 1,
  SIGINT: 2,
  SIGQUIT: 3,
  SIGILL: 4,
  SIGTRAP: 5,
  SIGABRT: 6,
  SIGIOT: 6,
  SIGFPE: 8,
  SIGKILL: 9,
  SIGSEGV: 11,
  SIGPIPE: 13,
  SIGALRM: 14,
  SIGTERM: 15,
}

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

const exited = (code: number, elapsedMillis = 1234) =>
  new RunEnded({
    end: new CommandExited({ code }),
    limitSignalFirst: false,
    elapsedMillis,
  })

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

  it("names a signal by the platform's mapping, not by a fixed table (F5 of correction 2)", () => {
    expect(classifyWith({ ...posixSignals, SIGXCPU: 24 }, exited(152))).toEqual(
      ["tl-test unit: FAILED (exit 152, possibly SIGXCPU) in 1.2s", 1],
    )
    expect(classifyWith({ ...posixSignals, SIGBUS: 10 }, exited(138))).toEqual([
      "tl-test unit: FAILED (exit 138, possibly SIGBUS) in 1.2s",
      1,
    ])
    expect(classifyWith({ ...posixSignals, SIGUSR1: 10 }, exited(138))).toEqual(
      ["tl-test unit: FAILED (exit 138, possibly SIGUSR1) in 1.2s", 1],
    )
    expect(classify(exited(134))).toEqual([
      "tl-test unit: FAILED (exit 134, possibly SIGABRT) in 1.2s",
      1,
    ])
    expect(classifyWith({}, exited(137))).toEqual([
      "tl-test unit: FAILED (exit 137, possibly signal 9) in 1.2s",
      1,
    ])
  })

  it("kills a command that died by a signal tl-test did not send, its own SIGTERM included", () => {
    const signaled = new RunEnded({
      end: new CommandSignaled({ signal: "SIGTERM" }),
      limitSignalFirst: false,
      elapsedMillis: 10,
    })
    expect(classify(signaled)).toEqual([
      "tl-test unit: KILLED (signal SIGTERM)",
      2,
    ])
  })

  it("names the holder when fd 3 closed with no end report", () => {
    expect(classify(new RunHolderDied())).toEqual([
      "tl-test unit: KILLED (the run's holder died before reporting)",
      2,
    ])
  })

  it("times out when the limit's SIGTERM came first, whatever the command then did", () => {
    expect(classify(new RunStoppedAtLimit({ limitSignalSent: true }))).toEqual([
      "tl-test unit: TIMED OUT after 2s",
      3,
    ])
    const endedAfterSignal = (end: CommandExited | CommandSignaled) =>
      new RunEnded({ end, limitSignalFirst: true, elapsedMillis: 2000 })
    expect(classify(endedAfterSignal(new CommandExited({ code: 0 })))).toEqual([
      "tl-test unit: TIMED OUT after 2s",
      3,
    ])
    expect(
      classify(endedAfterSignal(new CommandSignaled({ signal: "SIGTERM" }))),
    ).toEqual(["tl-test unit: TIMED OUT after 2s", 3])
  })

  it("does not time out when the limit's SIGTERM could not be sent (F1)", () => {
    expect(classify(new RunStoppedAtLimit({ limitSignalSent: false }))).toEqual(
      ["tl-test unit: KILLED (the run's holder died before reporting)", 2],
    )
  })

  it("gives no normal verdict when the holder's exit was never confirmed (F2)", () => {
    expect(classify(new RunGroupSurvived())).toEqual([
      "tl-test unit: KILLED (the run's group did not end after SIGKILL)",
      2,
    ])
  })

  it("does not time out when the end was learned before the limit's SIGTERM (the other order)", () => {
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
  })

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

describe("the other verdicts", () => {
  it("prints a refusal's reason and argument, and none for no-files", () => {
    const refused = new TestRefused({
      reason: TestRefusalReasons.NotPlainPath,
      argument: "a//b",
    })
    expect(refusedVerdict(Option.some("unit"), refused)).toMatchObject({
      line: `tl-test unit: REFUSED: ${TestRefusalReasons.NotPlainPath}: a//b`,
      exitCode: 4,
    })
    const none = new TestRefused({
      reason: TestRefusalReasons.NoArguments,
      argument: "",
    })
    expect(refusedVerdict(Option.none(), none).line).toBe(
      `tl-test: REFUSED: ${TestRefusalReasons.NoArguments}`,
    )
  })

  it("keeps a forged argument on one line", () => {
    const refused = new TestRefused({
      reason: TestRefusalReasons.NotPlainPath,
      argument: "a\ntl-test unit: PASSED",
    })
    expect(refusedVerdict(Option.some("unit"), refused).line).toBe(
      `tl-test unit: REFUSED: ${TestRefusalReasons.NotPlainPath}: a?tl-test unit: PASSED`,
    )
  })

  it("prints DID NOT START with its reason, exit 5", () => {
    expect(
      didNotStartVerdict(Option.some("unit"), "the launch file cannot be read"),
    ).toMatchObject({
      line: "tl-test unit: DID NOT START: the launch file cannot be read",
      exitCode: 5,
    })
  })

  it("replaces any verdict with INTERRUPTED when a signal arrived before printing", () => {
    const passed = classifyRun({
      name: "unit",
      timeLimitSeconds: 2,
      run: exited(0),
      interruption: Option.none(),
      signalNumbers: posixSignals,
    })
    expect(unlessInterrupted(Option.some("unit"), Option.none(), passed)).toBe(
      passed,
    )
    expect(
      unlessInterrupted(Option.some("unit"), Option.some("SIGHUP"), passed),
    ).toMatchObject({
      line: "tl-test unit: INTERRUPTED (signal SIGHUP)",
      exitCode: 6,
    })
  })
})

describe("the printed tail (A9)", () => {
  it("prints exactly the last 60 of 100 lines, each prefixed", () => {
    const text =
      Array.from(
        { length: 100 },
        (_, index) => `line ${String(index + 1)}`,
      ).join("\n") + "\n"
    const tail = outputTail(text)
    expect(tail.length).toBe(60)
    expect(tail[0]).toBe("| line 41")
    expect(tail[59]).toBe("| line 100")
  })

  it("prints every line of a shorter output", () => {
    expect(outputTail("a\nb")).toEqual(["| a", "| b"])
    expect(outputTail("")).toEqual([])
  })

  it("prints a forged result line prefixed, and the real result line last", () => {
    const passed = classifyRun({
      name: "unit",
      timeLimitSeconds: 2,
      run: exited(1),
      interruption: Option.none(),
      signalNumbers: posixSignals,
    })
    expect(printedText("tl-test unit: PASSED in 0.1s\n", passed)).toBe(
      "| tl-test unit: PASSED in 0.1s\ntl-test unit: FAILED (exit 1) in 1.2s\n",
    )
  })
})

/** The character with code point `code`, so no control character is written into this file. */
const character = (code: number) => String.fromCodePoint(code)

/** The bytes of the printed tail, line breaks included, in UTF-8. */
const tailBytes = (lines: ReadonlyArray<string>) =>
  new TextEncoder().encode(lines.map((line) => `${line}\n`).join("")).byteLength

describe("the printed tail's safety and byte bound (F7)", () => {
  it("prints a carriage return, an escape sequence and other controls as ?, so nothing overwrites a prefix", () => {
    const carriage = `ok${character(0x0d)}tl-test unit: PASSED in 0.1s`
    const escape = `${character(0x1b)}[2K${character(0x1b)}[1Gtl-test unit: PASSED`
    const others = `a${character(0x08)}b${character(0x7f)}c${character(0x9b)}d${character(0x09)}e`
    expect(outputTail(`${carriage}\n${escape}\n${others}\n`)).toEqual([
      "| ok?tl-test unit: PASSED in 0.1s",
      "| ?[2K?[1Gtl-test unit: PASSED",
      "| a?b?c?d?e",
    ])
  })

  it("prints bidirectional overrides and line separators as ?, and keeps printable non-ASCII text", () => {
    const tricky = `x${character(0x202e)}y${character(0x2066)}z${character(0x2028)}w${character(0x2029)}v`
    expect(
      outputTail(`${tricky}\n${character(0x2713)} caf${character(0xe9)}\n`),
    ).toEqual(["| x?y?z?w?v", `| ${character(0x2713)} caf${character(0xe9)}`])
  })

  it("keeps private-use glyphs, such as a Powerline separator, as they are (R3(b), correction 3 F6)", () => {
    const glyphs = `${character(0xe0b0)} main ${character(0xe0b1)} ${character(0xf0001)}`
    expect(outputTail(`${glyphs}\n`)).toEqual([`| ${glyphs}`])
    expect(outputTail(`a${character(0x9b)}b${character(0xfeff)}c\n`)).toEqual([
      "| a?b?c",
    ])
  })

  it("keeps 16 KiB of invalid UTF-8, decoded leniently, within 16 KiB once printed", () => {
    const decoded = new TextDecoder("utf-8", {
      fatal: false,
      ignoreBOM: true,
    }).decode(new Uint8Array(16384).fill(0xff))
    expect(new TextEncoder().encode(decoded).byteLength).toBe(3 * 16384)
    const tail = outputTail(decoded)
    expect(tail).toHaveLength(1)
    expect(tail[0]?.startsWith("| ")).toBe(true)
    expect(tailBytes(tail)).toBeLessThanOrEqual(16384)
    expect(tailBytes(tail)).toBeGreaterThan(16384 - 4)
  })

  it("keeps many long lines within 16 KiB, the last whole and the first cut at its start with its prefix", () => {
    const lines = Array.from(
      { length: 60 },
      (_, index) => `${String(index).padStart(2, "0")}${"a".repeat(998)}`,
    )
    const tail = outputTail(`${lines.join("\n")}\n`)
    expect(tailBytes(tail)).toBe(16384)
    expect(tail[tail.length - 1]).toBe(`| ${lines[59] ?? ""}`)
    expect(tail.every((line) => line.startsWith("| "))).toBe(true)
    expect(tail.length).toBe(17)
    expect(tail[0]).toBe(`| ${"a".repeat(16384 - 16 * 1003 - 3)}`)
  })

  it("cuts a line of two-byte characters between characters", () => {
    const tail = outputTail(character(0xe9).repeat(10000))
    expect(tailBytes(tail)).toBeLessThanOrEqual(16384)
    expect(tail[0]).toBe(
      `| ${character(0xe9).repeat(Math.floor((16384 - 3) / 2))}`,
    )
  })
})
