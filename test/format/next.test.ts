// `next`'s text with values tarlatan does not control (dogfood-14 review 2
// F1, review 3 F2, review 4 F1, review 5 F1 to F3): a reviewer's finding id
// holding a line break, another finding id that is the literal text a lossy
// replacement would print for it, a third that is the literal text the
// escape prints for the first, one holding shell quotes (`F"2"`), one
// holding a lone surrogate and one holding U+FFFD, which UTF-8 output would
// print alike, a plain `F2`, a severity holding an escape sequence, and a
// path holding a line separator, a bidirectional override and a backslash.
// Each unsafe character prints as `\u{` its code point `}` and a backslash
// prints doubled, so the text keeps one item per line, sends no escape
// sequence, and reads back to each value: the finding ids print
// differently, also as UTF-8 bytes. Only an id made of A-Z a-z 0-9 . _ - is
// offered as an `overrule` argument; every other is marked (the owner's
// rulings R7 and R8), and the offered word reaches a shell's argv as it is.
// `--json` keeps the values as they were. A renderer that interpolated the
// values as they are fails the line count and the character checks; one
// that replaced them with `?` prints two ids alike; one that offered an id
// by whether it prints fails the overrule lines and the shell check. The
// unsafe characters are written as escapes, so this file is ASCII (R4).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String as Str } from "effect"
import { readFileSync } from "node:fs"
import { TextDecoder, TextEncoder } from "node:util"
import { OpId, TrancheId } from "../../src/domain/ids.ts"
import {
  JudgedCommand,
  NextAllowed,
  NextStateMissing,
  NextSummary,
} from "../../src/domain/next.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { reversiblyPrintable } from "../../src/domain/printable.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Overrule, SessionId } from "../../src/domain/session.ts"
import {
  NextReportJson,
  renderNext,
  unprintableMark,
} from "../../src/format/next.ts"
import { shellArguments } from "../program/shell-arguments.ts"

const escape = "\u{1b}"
const lineSeparator = "\u{2028}"
const rightToLeftOverride = "\u{202e}"
const loneSurrogate = "\u{d800}"
const replacementCharacter = "\u{fffd}"

const reviewOp = OpId.make("op-4")
const brokenId = "F1\ninjected: allowed"
const lookalikeId = "F1?injected: allowed"
const escapeLookalikeId = "F1\\u{a}injected: allowed"
const quotedId = 'F"2"'
const surrogateId = `F${loneSurrogate}`
const replacementId = `F${replacementCharacter}`
const plainId = "F2"
const severity = `${escape}[31mmajor${escape}[0m`
const handoff = `/state/hand${lineSeparator}off${rightToLeftOverride}\\x.md`

/** Every finding id of the review, in the order recorded. */
const findingIds = [
  brokenId,
  lookalikeId,
  escapeLookalikeId,
  quotedId,
  surrogateId,
  replacementId,
  plainId,
]

/** `overrule` of finding `findingId` of the review, judged allowed. */
const overruleLine = (findingId: string) =>
  new JudgedCommand({
    command: new Overrule({ findingId, reviewOpId: Option.some(reviewOp) }),
    verdict: new NextAllowed(),
  })

const summary = new NextSummary({
  state: "AwaitingHandoff",
  session: Option.some({
    sessionId: SessionId.make("s-1"),
    tranche: TrancheId.make("t-1"),
  }),
  lastAttempt: Option.some({
    role: Roles.Reviewer,
    opId: reviewOp,
    outcome: new Success(),
    usable: true,
  }),
  rounds: Option.some({ used: 0, limit: 2, remaining: 2 }),
  awaitedReview: Option.some({
    opId: reviewOp,
    findings: Arr.map(findingIds, (id) => ({
      qualifiedId: `${reviewOp}:${id}`,
      severity: id === brokenId ? severity : "minor",
      overruled: false,
    })),
  }),
  handoff: Option.some(handoff),
  findingsDraft: Option.none(),
  lines: Arr.map(findingIds, overruleLine),
})

/** Whether `text` holds none of the characters the renderer must escape. */
const holdsNoUnsafe = (text: string) =>
  !Arr.some(
    [escape, lineSeparator, rightToLeftOverride, "\r", loneSurrogate],
    (character) => Str.includes(character)(text),
  )

/** The pattern of one escape in the printed text: a doubled backslash, or a code point in braces. */
const printedEscape = /\\\\|\\u\{([0-9a-f]+)\}/gu

/** The text `printed` reads back to, each escape undone: the inverse the printed form promises. */
const readBack = (printed: string): string =>
  printed.replace(printedEscape, (_whole: string, hex: string | undefined) =>
    hex === undefined ? "\\" : String.fromCodePoint(Number.parseInt(hex, 16)),
  )

/** What starts an offered `overrule` line of the review. */
const offeredPrefix = "overrule op-4:"

/** The `overrule` arguments the text offers: the word of each `overrule` line naming the review. */
const offeredArguments = (text: string): ReadonlyArray<string> =>
  Arr.map(
    Arr.filter(Str.split(text, "\n"), Str.startsWith(offeredPrefix)),
    (line) => line.slice("overrule ".length, line.lastIndexOf(": ")),
  )

const utf8 = new TextEncoder()

/** The awaited review's qualified ids in `report`, none for a missing state or no review. */
const qualifiedIdsOf = (
  report: NextSummary | NextStateMissing,
): ReadonlyArray<string> =>
  Schema.is(NextSummary)(report)
    ? Arr.flatMap(Option.toArray(report.awaitedReview), (review) =>
        Arr.map(review.findings, (finding) => finding.qualifiedId),
      )
    : []

/** The highest ASCII code point. */
const asciiMax = 0x7f

/** The characters of `source` beyond ASCII, which a raw unsafe character in a test's source would be (R4). */
const beyondAscii = (source: string): ReadonlyArray<string> =>
  Arr.filter(
    Array.from(source),
    (character) => (character.codePointAt(0) ?? 0) > asciiMax,
  )

/** UTF-8 bytes read back as text, refusing any byte sequence that is not UTF-8. */
const fromUtf8 = (bytes: Uint8Array): string =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)

describe("renderNext with unsafe characters in the values", () => {
  it("prints each as its code point, one item per line, no escape", () => {
    const text = renderNext(summary)
    expect(Str.split(text, "\n")).toEqual([
      "state: AwaitingHandoff",
      "session: s-1 tranche t-1",
      "last attempt: reviewer op-4 Success usable",
      "rounds: 0 used of 2, 2 remaining",
      "awaited review: op-4",
      `finding op-4:F1\\u{a}injected: allowed \\u{1b}[31mmajor\\u{1b}[0m open ${unprintableMark}`,
      `finding op-4:F1?injected: allowed minor open ${unprintableMark}`,
      `finding op-4:F1\\\\u{a}injected: allowed minor open ${unprintableMark}`,
      `finding op-4:F"2" minor open ${unprintableMark}`,
      `finding op-4:F\\u{d800} minor open ${unprintableMark}`,
      `finding op-4:${replacementId} minor open ${unprintableMark}`,
      "finding op-4:F2 minor open",
      "handoff: /state/hand\\u{2028}off\\u{202e}\\\\x.md",
      "judged presuming the lock, --attest and a passing snapshot",
      `overrule ${unprintableMark}: allowed`,
      `overrule ${unprintableMark}: allowed`,
      `overrule ${unprintableMark}: allowed`,
      `overrule ${unprintableMark}: allowed`,
      `overrule ${unprintableMark}: allowed`,
      `overrule ${unprintableMark}: allowed`,
      "overrule op-4:F2: allowed",
    ])
    expect(holdsNoUnsafe(text)).toBe(true)
  })

  it("offers as an overrule argument only an id made of A-Z a-z 0-9 . _ -", () => {
    const offered = offeredArguments(renderNext(summary))
    expect(offered).toEqual(["op-4:F2"])
    expect(
      Arr.every(offered, (word) =>
        /^[A-Za-z0-9._-]+:[A-Za-z0-9._-]+$/u.test(word),
      ),
    ).toBe(true)
  })

  it('offers a word a shell passes on as the one argument, which F"2" would not be', () => {
    const offered = offeredArguments(renderNext(summary))
    expect(Arr.map(offered, shellArguments)).toEqual(
      Arr.map(offered, (word) => [word]),
    )
    expect(shellArguments(`op-4:${quotedId}`)).toEqual(["op-4:F2"])
  })

  it("prints two finding ids of one review differently, and each reads back to itself", () => {
    const shown = Arr.map(findingIds, reversiblyPrintable)
    expect(new Set(shown).size).toBe(findingIds.length)
    expect(Arr.map(shown, readBack)).toEqual(findingIds)
    expect(readBack(reversiblyPrintable(handoff))).toBe(handoff)
    expect(readBack(reversiblyPrintable(severity))).toBe(severity)
  })

  it("prints the lone surrogate and U+FFFD differently as UTF-8 bytes, which their raw text would not", () => {
    const bytes = (text: string) => Array.from(utf8.encode(text))
    expect(bytes(surrogateId)).toEqual(bytes(replacementId))
    expect(bytes(reversiblyPrintable(surrogateId))).not.toEqual(
      bytes(reversiblyPrintable(replacementId)),
    )
    const text = renderNext(summary)
    expect(fromUtf8(utf8.encode(text))).toBe(text)
  })

  it("is written in ASCII, each unsafe character as an escape (R4, review 5 F3)", () => {
    const sources = [
      `${import.meta.dirname}/next.test.ts`,
      `${import.meta.dirname}/../program/next-unprintable.test.ts`,
      `${import.meta.dirname}/../features/next.test.ts`,
    ]
    expect(
      Arr.map(sources, (path) => beyondAscii(readFileSync(path, "utf8"))),
    ).toEqual([[], [], []])
  })

  it("prints a missing state's paths safely", () => {
    const text = renderNext(
      new NextStateMissing({
        stateDir: `/state${escape}]0;x`,
        logPath: "/state\n/log.sqlite",
      }),
    )
    expect(Str.split(text, "\n")).toEqual([
      "state: missing; no project log at /state\\u{a}/log.sqlite",
      "state directory: /state\\u{1b}]0;x",
      "commands: none judged without a project log",
    ])
    expect(holdsNoUnsafe(text)).toBe(true)
  })

  it.effect("keeps the original values in --json", () =>
    Effect.gen(function* () {
      const asJson = Schema.fromJsonString(NextReportJson)
      const stringAsJson = Schema.encodeEffect(
        Schema.fromJsonString(Schema.String),
      )
      const text = yield* Schema.encodeEffect(asJson)(summary)
      expect(yield* Schema.decodeUnknownEffect(asJson)(text)).toEqual(summary)
      expect(text).toContain(`"severity":${yield* stringAsJson(severity)}`)
      expect(text).toContain(`"findingId":${yield* stringAsJson(brokenId)}`)
      const decodedThroughUtf8 = yield* Schema.decodeUnknownEffect(asJson)(
        fromUtf8(utf8.encode(text)),
      )
      expect(decodedThroughUtf8).toEqual(summary)
      expect(qualifiedIdsOf(decodedThroughUtf8)).toEqual(
        Arr.map(findingIds, (id) => `${reviewOp}:${id}`),
      )
    }),
  )
})
