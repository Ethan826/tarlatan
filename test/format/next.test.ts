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
import { Array as Arr, String as Str } from "effect"
import { reversiblyPrintable } from "../../src/domain/printable.ts"
import { renderNext } from "../../src/format/next.ts"
import { unprintableMark } from "../../src/format/next-findings.ts"
import { shellArguments } from "../program/shell-arguments.ts"
import {
  quotedId,
  replacementId,
  severity,
  handoff,
  findingIds,
  summary,
  holdsNoUnsafe,
} from "./next-fixtures.ts"

/** The pattern of one escape in the printed text: a doubled backslash, or a
 * code point in braces. */
const printedEscape = /\\\\|\\u\{([0-9a-f]+)\}/gu

/** The text `printed` reads back to, each escape undone: the inverse the
 * printed form promises. */
const readBack = (printed: string): string =>
  printed.replace(printedEscape, (_whole: string, hex: string | undefined) =>
    hex === undefined ? "\\" : String.fromCodePoint(Number.parseInt(hex, 16)),
  )

/** What starts an offered `overrule` line of the review. */
const offeredPrefix = "overrule op-4:"

/** The `overrule` arguments the text offers: the word of each `overrule` line
 * naming the review. */
const offeredArguments = (text: string): ReadonlyArray<string> =>
  Arr.map(
    Arr.filter(Str.split(text, "\n"), Str.startsWith(offeredPrefix)),
    (line) => line.slice("overrule ".length, line.lastIndexOf(": ")),
  )

describe("renderNext with unsafe characters in the values", () => {
  it("prints each as its code point, one item per line, no escape", () => {
    const text = renderNext(summary)
    expect(Str.split(text, "\n")).toEqual([
      "state: AwaitingHandoff",
      "session: s-1 tranche t-1",
      "last attempt: reviewer op-4 Success usable",
      "rounds: 0 used of 2, 2 remaining",
      "awaited review: op-4",
      `finding op-4:F1\\u{a}injected: allowed \\u{1b}[31mmajor\\u{1b}[0m ` +
        `open ${unprintableMark}`,
      `finding op-4:F1?injected: allowed minor open ${unprintableMark}`,
      `finding op-4:F1\\\\u{a}injected: allowed minor open ${unprintableMark}`,
      `finding op-4:F"2" minor open ${unprintableMark}`,
      `finding op-4:F\\u{d800} minor open ${unprintableMark}`,
      `finding op-4:${replacementId} minor open ${unprintableMark}`,
      "finding op-4:F2 minor open",
      "handoff: /state/hand\\u{2028}off\\u{202e}\\\\x.md",
      "judged presuming the lock, --attest, setup, settling, file reads, " +
        "preparation and admission; the snapshot checks undecided",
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

  it(
    "offers as an overrule argument only an id made of A-Z a-z 0-9 . _ " + "-",
    () => {
      const offered = offeredArguments(renderNext(summary))
      expect(offered).toEqual(["op-4:F2"])
      expect(
        Arr.every(offered, (word) =>
          /^[A-Za-z0-9._-]+:[A-Za-z0-9._-]+$/u.test(word),
        ),
      ).toBe(true)
    },
  )

  it(
    'offers a word a shell passes on as the one argument, which F"2" would ' +
      "not be",
    () => {
      const offered = offeredArguments(renderNext(summary))
      expect(Arr.map(offered, shellArguments)).toEqual(
        Arr.map(offered, (word) => [word]),
      )
      expect(shellArguments(`op-4:${quotedId}`)).toEqual(["op-4:F2"])
    },
  )

  it(
    "prints two finding ids of one review differently, and each reads back " +
      "to itself",
    () => {
      const shown = Arr.map(findingIds, reversiblyPrintable)
      expect(new Set(shown).size).toBe(findingIds.length)
      expect(Arr.map(shown, readBack)).toEqual(findingIds)
      expect(readBack(reversiblyPrintable(handoff))).toBe(handoff)
      expect(readBack(reversiblyPrintable(severity))).toBe(severity)
    },
  )
})
