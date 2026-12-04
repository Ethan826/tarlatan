// The test verdicts other than pass or fail (refusal, DID NOT START,
// INTERRUPTED) with a forged argument kept on one line, and the printed tail:
// its 60-line limit, its control-character escaping and its 16 KiB bound.
import { describe, it, expect } from "@effect/vitest"
import { TestRefused, TestRefusalReasons } from "../../src/domain/test-runs.ts"
import {
  refusedVerdict,
  didNotStartVerdict,
  classifyRun,
  unlessInterrupted,
  printedText,
} from "../../src/features/test-outcome.ts"
import { Option } from "effect"
import { outputTail } from "../../src/features/test-tail.ts"
import { TextDecoder, TextEncoder } from "node:util"
import { exited, posixSignals } from "./test-outcome-fixtures.ts"

/**
 * The character with code point `code`, so no control character is written
 * into this file.
 */
const character = (code: number) => String.fromCodePoint(code)

/** The bytes of the printed tail, line breaks included, in UTF-8. */
const tailBytes = (lines: ReadonlyArray<string>) =>
  new TextEncoder().encode(lines.map((line) => `${line}\n`).join("")).byteLength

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
      `tl-test unit: REFUSED: ${TestRefusalReasons.NotPlainPath}: ` +
        "a?tl-test unit: PASSED",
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

  it(
    "replaces any verdict with INTERRUPTED when a signal arrived before " +
      "printing",
    () => {
      const passed = classifyRun({
        name: "unit",
        timeLimitSeconds: 2,
        run: exited(0),
        interruption: Option.none(),
        signalNumbers: posixSignals,
      })
      expect(
        unlessInterrupted(Option.some("unit"), Option.none(), passed),
      ).toBe(passed)
      expect(
        unlessInterrupted(Option.some("unit"), Option.some("SIGHUP"), passed),
      ).toMatchObject({
        line: "tl-test unit: INTERRUPTED (signal SIGHUP)",
        exitCode: 6,
      })
    },
  )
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

  it(
    "prints a forged result line prefixed, " + "and the real result line last",
    () => {
      const passed = classifyRun({
        name: "unit",
        timeLimitSeconds: 2,
        run: exited(1),
        interruption: Option.none(),
        signalNumbers: posixSignals,
      })
      expect(printedText("tl-test unit: PASSED in 0.1s\n", passed)).toBe(
        "| tl-test unit: PASSED in 0.1s\ntl-test unit: FAILED (exit 1) " +
          "in 1.2s\n",
      )
    },
  )
})

describe("the printed tail's safety and byte bound (F7)", () => {
  it(
    "prints a carriage return, an escape sequence and other controls as " +
      "?, so nothing overwrites a prefix",
    () => {
      const carriage = `ok${character(0x0d)}tl-test unit: PASSED in 0.1s`
      const escape =
        `${character(0x1b)}[2K${character(0x1b)}[1G` + "tl-test unit: PASSED"
      const others =
        `a${character(0x08)}b${character(0x7f)}c` +
        `${character(0x9b)}d${character(0x09)}e`
      expect(outputTail(`${carriage}\n${escape}\n${others}\n`)).toEqual([
        "| ok?tl-test unit: PASSED in 0.1s",
        "| ?[2K?[1Gtl-test unit: PASSED",
        "| a?b?c?d?e",
      ])
    },
  )

  it(
    "prints bidirectional overrides and line separators as ?, and keeps " +
      "printable non-ASCII text",
    () => {
      const tricky =
        `x${character(0x202e)}y${character(0x2066)}z` +
        `${character(0x2028)}w${character(0x2029)}v`
      expect(
        outputTail(`${tricky}\n${character(0x2713)} caf${character(0xe9)}\n`),
      ).toEqual(["| x?y?z?w?v", `| ${character(0x2713)} caf${character(0xe9)}`])
    },
  )

  it(
    "keeps private-use glyphs, such as a Powerline separator, as they " +
      "are (R3(b), correction 3 F6)",
    () => {
      const glyphs =
        `${character(0xe0b0)} main ` +
        `${character(0xe0b1)} ${character(0xf0001)}`
      expect(outputTail(`${glyphs}\n`)).toEqual([`| ${glyphs}`])
      expect(outputTail(`a${character(0x9b)}b${character(0xfeff)}c\n`)).toEqual(
        ["| a?b?c"],
      )
    },
  )

  it(
    "keeps 16 KiB of invalid UTF-8, decoded leniently, within 16 KiB " +
      "once printed",
    () => {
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
    },
  )

  it(
    "keeps many long lines within 16 KiB, the last whole and the first " +
      "cut at its start with its prefix",
    () => {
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
    },
  )

  it("cuts a line of two-byte characters between characters", () => {
    const tail = outputTail(character(0xe9).repeat(10000))
    expect(tailBytes(tail)).toBeLessThanOrEqual(16384)
    expect(tail[0]).toBe(
      `| ${character(0xe9).repeat(Math.floor((16384 - 3) / 2))}`,
    )
  })
})
