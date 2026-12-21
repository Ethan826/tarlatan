// `renderNext` with unsafe characters: a lone surrogate and U+FFFD print
// differently, the next tests' sources are ASCII, a missing state's paths are
// printed safely, and `--json` keeps the original values.
// Split from next.test.ts; its full header is in next.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String as Str } from "effect"
import { readFileSync } from "node:fs"
import { TextDecoder, TextEncoder } from "node:util"
import {
  JudgedCommand,
  NextAllowed,
  NextStateMissing,
  NextSummary,
} from "../../src/domain/next.ts"
import { AddTaskRuling } from "../../src/domain/session-commands.ts"
import { reversiblyPrintable } from "../../src/domain/printable.ts"
import { NextReportJson, renderNext } from "../../src/format/next.ts"
import {
  escape,
  reviewOp,
  brokenId,
  surrogateId,
  replacementId,
  severity,
  findingIds,
  summary,
  holdsNoUnsafe,
} from "./next-fixtures.ts"

const utf8 = new TextEncoder()

/** The awaited review's qualified ids in `report`, none for a missing state or
 * no review. */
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

/** The characters of `source` beyond ASCII, which a raw unsafe character in a
 * test's source would be (R4). */
const beyondAscii = (source: string): ReadonlyArray<string> =>
  Arr.filter(
    Array.from(source),
    (character) => (character.codePointAt(0) ?? 0) > asciiMax,
  )

/** UTF-8 bytes read back as text, refusing any byte sequence that is not UTF-8.
 * */
const fromUtf8 = (bytes: Uint8Array): string =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)

describe("renderNext with unsafe characters in the values", () => {
  it(
    "prints the lone surrogate and U+FFFD differently as UTF-8 bytes, which " +
      "their raw text would not",
    () => {
      const bytes = (text: string) => Array.from(utf8.encode(text))
      expect(bytes(surrogateId)).toEqual(bytes(replacementId))
      expect(bytes(reversiblyPrintable(surrogateId))).not.toEqual(
        bytes(reversiblyPrintable(replacementId)),
      )
      const text = renderNext(summary)
      expect(fromUtf8(utf8.encode(text))).toBe(text)
    },
  )

  it(
    "is written in ASCII, each unsafe character as an escape (R4, review 5 " +
      "F3)",
    () => {
      const sources = [
        `${import.meta.dirname}/next.test.ts`,
        `${import.meta.dirname}/../program/next-unprintable.test.ts`,
        `${import.meta.dirname}/../features/next.test.ts`,
      ]
      expect(
        Arr.map(sources, (path) => beyondAscii(readFileSync(path, "utf8"))),
      ).toEqual([[], [], []])
    },
  )

  it("prints a missing state's paths safely", () => {
    const text = renderNext(
      new NextStateMissing({
        stateDir: `/state${escape}]0;x`,
        logPath: "/state\n/log.sqlite",
        lines: [
          new JudgedCommand({
            command: new AddTaskRuling(),
            verdict: new NextAllowed(),
          }),
        ],
      }),
    )
    expect(Str.split(text, "\n")).toEqual([
      "state: missing; no project log at /state\\u{a}/log.sqlite",
      "state directory: /state\\u{1b}]0;x",
      "judged presuming the lock, --attest, setup, settling, file reads, " +
        "preparation and admission; the snapshot checks undecided",
      "task ruling add --task <task file>: allowed",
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
      const qualifiedId = (id: string) => `${reviewOp}:${id}`
      expect(qualifiedIdsOf(decodedThroughUtf8)).toEqual(
        Arr.map(findingIds, qualifiedId),
      )
    }),
  )
})
