// The output's tail as `tl-test` prints it (design, "The runner,
// `tl-test`", step 6; A9; dogfood-10 ruling 12; review finding F7). Pure:
// Runtime hands over the output's last bytes, already decoded leniently;
// this module keeps the last lines, prints every unsafe character as `?`,
// prefixes each line `| ` and holds the whole within the byte limit.
// Split from test-outcome.ts (review finding F11).
import { Array as Arr, Number, Option, String, pipe } from "effect"
import { testLimits } from "../domain/test-runs.ts"

/**
 * Characters an output line may not carry to the terminal (A9, F7; the
 * owner's ruling R3(b)): every control character (Cc: carriage return,
 * escape and the rest of C0, DEL and C1), every format character (Cf,
 * such as the bidirectional overrides and isolates), and the line and
 * paragraph separators (Zl, Zp). Each prints as `?`, so no output can
 * move the cursor over its prefix or a result line. Printable non-ASCII
 * text stays as it is, private-use glyphs such as a prompt's Powerline
 * symbols included (correction 3, F6).
 */
const unsafeInOutput = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu

/** The character an unsafe one prints as. */
const replacement = "?"

/** The prefix of each line of output `tl-test` prints, so no output line reads as a verdict (A9). */
const outputPrefix = "| "

/** What each printed output line adds to its text, in bytes: the prefix and the line break, both ASCII. */
const lineOverheadBytes = String.length(outputPrefix) + 1

/** The first code point UTF-8 writes in two bytes. */
const twoByteStart = 0x80

/** The first code point UTF-8 writes in three bytes. */
const threeByteStart = 0x800

/** The first code point UTF-8 writes in four bytes. */
const fourByteStart = 0x10000

/** The code points from which UTF-8 needs one more byte. */
const longerFrom: ReadonlyArray<number> = [twoByteStart, threeByteStart, fourByteStart]

/**
 * The output's tail as printed (A9, design step 6, F7): the last
 * `testLimits.tailLines` lines of `text`, each with every unsafe character
 * as `?` and prefixed `| `, and together, line breaks included, at most
 * `testLimits.tailBytes` bytes of UTF-8. The first line kept may be cut
 * at its start, and still has its prefix. A final line break ends the
 * last line and adds no empty line.
 */
export const outputTail = (text: string): ReadonlyArray<string> =>
  pipe(
    String.split(text, "\n"),
    withoutFinalEmpty,
    Arr.takeRight(testLimits.tailLines),
    Arr.map(safeLine),
    withinBytes(testLimits.tailBytes),
    Arr.map(prefixed),
  )

/** The lines of `text` without the empty one a final line break leaves. */
const withoutFinalEmpty = (lines: Arr.NonEmptyReadonlyArray<string>): ReadonlyArray<string> =>
  String.isEmpty(Arr.lastNonEmpty(lines)) ? Arr.initNonEmpty(lines) : lines

/** One output line with every unsafe character as `?` (F7). */
const safeLine = (line: string): string => pipe(line, String.replace(unsafeInOutput, replacement))

/**
 * The last of `lines` whose printed bytes, prefix and line break
 * included, fit `budget`: whole lines from the end, then as much of the
 * end of the line before them as still fits, when any of it does.
 */
const withinBytes =
  (budget: number) =>
  (lines: ReadonlyArray<string>): ReadonlyArray<string> => {
    const costs = Arr.map(Arr.reverse(lines), (line) => byteLength(line) + lineOverheadBytes)
    const whole = countWithin(costs, budget)
    const kept = Arr.takeRight(lines, whole)
    const left = budget - Number.sumAll(Arr.take(costs, whole)) - lineOverheadBytes
    return pipe(
      Arr.get(lines, Arr.length(lines) - whole - 1),
      Option.map((line) => lastBytes(line, left)),
      Option.filter(String.isNonEmpty),
      Option.match({ onNone: () => kept, onSome: (cut) => Arr.prepend(kept, cut) }),
    )
  }

/** The end of `line` that fits `budget` bytes of UTF-8, cut between characters; empty when none fits. */
const lastBytes = (line: string, budget: number): string => {
  const characters = Arr.fromIterable(line)
  const count = countWithin(Arr.map(Arr.reverse(characters), characterBytes), budget)
  return Arr.join(Arr.takeRight(characters, count), "")
}

/** How many of `costs`, from the first, fit together within `budget`. */
const countWithin = (costs: ReadonlyArray<number>, budget: number): number =>
  Arr.length(Arr.takeWhile(Arr.drop(Arr.scan(costs, 0, addCost), 1), (total) => total <= budget))

/** A running total plus one more cost. */
const addCost = (total: number, cost: number): number => total + cost

/** The bytes of `text` in UTF-8. */
const byteLength = (text: string): number => Number.sumAll(Arr.map(Arr.fromIterable(text), characterBytes))

/** The bytes of one character in UTF-8: one, plus one for each start its code point reaches. */
const characterBytes = (character: string): number =>
  pipe(
    String.codePointAt(0)(character),
    Option.map((code) => 1 + Arr.length(Arr.filter(longerFrom, (start) => code >= start))),
    Option.getOrElse(() => 1),
  )

/** One output line as printed, prefixed `| ` (A9). */
const prefixed = (line: string): string => `${outputPrefix}${line}`
