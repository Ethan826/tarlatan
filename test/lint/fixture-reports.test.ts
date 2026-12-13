// Dogfood-39 ruling 1 (task review F3): the fixture runner excuses a
// message with no rule only when a manifest entry expects that warning, by
// its message, on that line; every other null-rule message, a parse error
// or a directive warning on another line or in another file, is still
// reported. A report with an expected severity counts only at that
// severity. Counterexamples: a runner that ignores every null-rule
// message; one that excuses a warning by message alone; a warning taken
// for the error it should be. A guard on the runner, which lives in test/:
// it needs no base stub and passes at the base with this tree's test/; the
// runner mutation (`parseErrorsIn` excusing every null-rule message) fails
// its second to tenth cases. Review mxkrxfls-eur4wz F2 adds the sixth to
// tenth: an entry must give the warning's message and severity as well as
// its line; the earlier runner, which took any null-rule entry with a line,
// fails the sixth, seventh, eighth and ninth. Review mxksspmz-7gh8p1 F1 adds
// the eleventh and twelfth, and two isReported cases: a null-rule entry must
// give the warning's whole message; substring matching (the suffix-only
// mutant) fails the eleventh and the third isReported case. The twelfth is
// a guard: a full entry for one directive does not excuse another.
import { describe, expect, it } from "@effect/vitest"
import type { Expected } from "./fixture-expectations.ts"
import {
  type Found,
  isReported,
  type Linted,
  type Manifest,
  parseErrorsIn,
} from "./fixture-reports.ts"

const notice =
  "'/* eslint-disable no-restricted-syntax */' has no effect because you " +
  "have 'noInlineConfig' setting in your config."

/** A message with no rule, a warning, at `line`. */
const noticeAt = (line: number, message = notice): Found => ({
  ruleId: null,
  message,
  line,
  severity: 1,
})

/** The manifest entry expecting the notice at line 3 of `a.ts`. */
const expectedAt3: Expected = {
  ruleId: null,
  message: notice,
  line: 3,
  severity: 1,
}

const manifest = { "a.ts": [expectedAt3] }

/** `messages` as the lint of `file` alone. */
const lintOf = (file: string, messages: ReadonlyArray<Found>): Linted => ({
  [file]: { messages },
})

describe("parseErrorsIn", () => {
  it("excuses the expected notice on its designated line", () => {
    expect(parseErrorsIn(manifest, lintOf("a.ts", [noticeAt(3)]))).toEqual([])
  })

  it("reports the same notice on another line", () => {
    expect(parseErrorsIn(manifest, lintOf("a.ts", [noticeAt(4)]))).toEqual([
      `a.ts:4: ${notice}`,
    ])
  })

  it("reports the same notice in a file that expects none", () => {
    expect(parseErrorsIn(manifest, lintOf("b.ts", [noticeAt(3)]))).toEqual([
      `b.ts:3: ${notice}`,
    ])
  })

  it("reports a parse error on the designated line", () => {
    const parse = noticeAt(3, "Parsing error: ';' expected.")
    expect(parseErrorsIn(manifest, lintOf("a.ts", [parse]))).toEqual([
      "a.ts:3: Parsing error: ';' expected.",
    ])
  })

  it("excuses nothing for an entry with no line", () => {
    const lineless = { "a.ts": [{ ruleId: null, message: notice }] }
    expect(parseErrorsIn(lineless, lintOf("a.ts", [noticeAt(3)]))).toEqual([
      `a.ts:3: ${notice}`,
    ])
  })

  // Review mxkrxfls-eur4wz F2: an entry must designate the warning by its
  // message and severity as well as its line. Counterexample: a runner that
  // takes `{ ruleId: null, line: 3 }` and excuses a fatal parse error there.
  const fatal: Found = {
    ruleId: null,
    message: "Parsing error: ';' expected.",
    line: 3,
    severity: 2,
  }
  const lineOnly: Manifest = { "a.ts": [{ ruleId: null, line: 3 }] }

  it("excuses no parse error for an entry with a line alone", () => {
    expect(parseErrorsIn(lineOnly, lintOf("a.ts", [fatal]))).toEqual([
      "a.ts:3: Parsing error: ';' expected.",
    ])
  })

  it("excuses not even the notice for an entry with a line alone", () => {
    expect(parseErrorsIn(lineOnly, lintOf("a.ts", [noticeAt(3)]))).toEqual([
      `a.ts:3: ${notice}`,
    ])
  })

  it("excuses nothing for an entry with no severity", () => {
    const unrated = { "a.ts": [{ ruleId: null, message: notice, line: 3 }] }
    expect(parseErrorsIn(unrated, lintOf("a.ts", [noticeAt(3)]))).toEqual([
      `a.ts:3: ${notice}`,
    ])
  })

  it("does not excuse a parse error an entry names, even as a warning", () => {
    const named: Manifest = {
      "a.ts": [{ ...expectedAt3, message: fatal.message }],
    }
    const asWarning = { ...fatal, severity: 1 }
    expect(parseErrorsIn(named, lintOf("a.ts", [asWarning]))).toEqual([
      "a.ts:3: Parsing error: ';' expected.",
    ])
  })

  it("reports the notice at error severity on the designated line", () => {
    const asError = { ...noticeAt(3), severity: 2 }
    expect(parseErrorsIn(manifest, lintOf("a.ts", [asError]))).toEqual([
      `a.ts:3: ${notice}`,
    ])
  })

  // Review mxksspmz-7gh8p1 F1: a null-rule entry names the warning by its
  // whole message. Counterexample: substring matching, under which an entry
  // holding only ESLint's generic suffix excuses any directive ignored on
  // its line.
  const suffix =
    "has no effect because you have 'noInlineConfig' setting in your config."
  const suffixOnly: Manifest = {
    "a.ts": [{ ...expectedAt3, message: suffix }],
  }

  it("excuses nothing for an entry holding only the suffix", () => {
    expect(parseErrorsIn(suffixOnly, lintOf("a.ts", [noticeAt(3)]))).toEqual([
      `a.ts:3: ${notice}`,
    ])
  })

  it("excuses a directive only under an entry naming that directive", () => {
    const other =
      "'/* eslint no-console: \"off\" */' has no effect because you have " +
      "'noInlineConfig' setting in your config."
    expect(
      parseErrorsIn(manifest, lintOf("a.ts", [noticeAt(3, other)])),
    ).toEqual([`a.ts:3: ${other}`])
  })
})

describe("isReported", () => {
  const want: Expected = {
    ruleId: "no-restricted-syntax",
    message: "JSON",
    line: 4,
    severity: 2,
  }
  const found = (severity: number): Found => ({
    ruleId: "no-restricted-syntax",
    message: "JSON.parse throws.",
    line: 4,
    severity,
  })

  it("takes the report at the expected severity", () => {
    expect(isReported({ messages: [found(2)] }, want)).toBe(true)
  })

  it("does not take a warning for an expected error", () => {
    expect(isReported({ messages: [found(1)] }, want)).toBe(false)
  })

  it("does not take the notice for a suffix-only null-rule entry", () => {
    const suffixOnly: Expected = {
      ruleId: null,
      message: "setting in your config.",
      line: 3,
      severity: 1,
    }
    expect(isReported({ messages: [noticeAt(3)] }, suffixOnly)).toBe(false)
  })

  it("takes the notice for an entry naming its whole message", () => {
    expect(isReported({ messages: [noticeAt(3)] }, expectedAt3)).toBe(true)
  })
})
