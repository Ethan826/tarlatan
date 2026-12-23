// Text made safe to print to a terminal (A9, F7; the owner's ruling
// R3(b); dogfood-14 review 2 F1, review 3 F2 and review 5 F1, F2). `tl-test`'s
// output tail and `next`'s text both print values that came from outside
// tarlatan (a test's output, a reviewer's finding ids and severities, a path),
// so both keep the same characters off the terminal. The tail replaces each
// with `?`; `next` writes each as an escape that reads back to the one
// character, since two finding ids must never print alike. Domain holds it
// because Format and Features both print with it, and Format may import only
// Domain.
import { Array as Arr, Formatter, Match, Option, String } from "effect"

/**
 * Characters a printed line may not carry to the terminal: every control
 * character (Cc: line feed, carriage return, escape and the rest of C0,
 * DEL and C1), every format character (Cf, such as the bidirectional
 * overrides and isolates), and the line and paragraph separators (Zl,
 * Zp), and a lone UTF-16 surrogate (Cs), which UTF-8 output writes as
 * U+FFFD and so would print alike with a real U+FFFD (dogfood-14 review
 * 5 F2). Printable non-ASCII text stays as it is, private-use glyphs
 * included (correction 3, F6).
 */
const unsafeInOutput = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/gu

/** One character of `unsafeInOutput`'s classes, tested alone. */
const unsafeCharacter = /^[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]$/u

/**
 * The only text a finding id may be made of for `next` to offer it as an
 * argument (the owner's ruling R8): one or more of A-Z, a-z, 0-9, `.`, `_`
 * and `-`, none of which a shell, an encoding or a terminal changes.
 */
const copyableAlphabet = /^[A-Za-z0-9._-]+$/u

/** The character an unsafe one prints as. */
export const unsafeReplacement = "?"

/**
 * What starts an escape in {@link reversiblyPrintable}'s text; itself printed
 * doubled.
 */
export const escapeMark = "\\"

/** The base of an escaped character's code point. */
const hexadecimal = 16

/** The hexadecimal digits of one JSON `\u` escape. */
const jsonEscapeDigits = 4

/**
 * `text` with every character that could move the cursor, start a new
 * line or reorder the text (see `unsafeInOutput`) printed as
 * {@link unsafeReplacement}, so a value can neither add a line nor
 * send an escape sequence.
 */
export const printable = (text: string): string =>
  String.replace(unsafeInOutput, unsafeReplacement)(text)

/**
 * `text` with the same characters kept off the terminal as
 * {@link printable} keeps off, each written instead as a backslash, `u`
 * and its code point in lower-case hexadecimal between braces (`\u{1b}`
 * for escape), and every backslash written doubled (dogfood-14 review 3
 * F2). The result holds no unsafe character and reads back to `text`
 * alone: two values print alike only when they are equal, so `F1` with a
 * line feed (printed `F1\u{a}`) and a literal `F1?` (printed `F1?`) never
 * print as one finding id. Text with neither prints as it is.
 */
export const reversiblyPrintable = (text: string): string =>
  String.ReducerConcat.combineAll(Arr.map(Arr.fromIterable(text), escaped))

/**
 * Whether `next` may offer finding id `text` as an `overrule` argument
 * (the owner's rulings R7 and R8): only when it is made entirely of A-Z,
 * a-z, 0-9, `.`, `_` and `-`. An allowlist, not a test of what prints:
 * pasted into a shell, sent through UTF-8 or shown by a terminal, such a
 * word reaches the CLI as the one value, where `F"2"` would reach it as
 * `F2` and a lone surrogate as U+FFFD (dogfood-14 review 5 F1, F2). Every
 * other id is shown escaped for reading and marked, with no argument.
 */
export const copyableArgument = (text: string): boolean =>
  copyableAlphabet.test(text)

/**
 * `text` as a JSON string literal that is safe to print as it is: the
 * JSON encoding, with every character {@link printable} keeps off the
 * terminal that the encoding leaves (DEL, C1, format characters, the line
 * and paragraph separators) written as JSON `\uXXXX` escapes of its UTF-16
 * code units. `JSON.parse` of the result gives back `text`; it holds no
 * unsafe character, so it is printed without {@link reversiblyPrintable},
 * which would double its escapes (finding F1 of review mx91kr17-de631f).
 */
export const printableJsonString = (text: string): string =>
  String.ReducerConcat.combineAll(
    Arr.map(Arr.fromIterable(Formatter.formatJson(text)), jsonEscaped),
  )

/**
 * One character of a JSON literal, written as `\u` escapes of its code units
 * when it is unsafe.
 */
const jsonEscaped = (character: string): string =>
  isUnsafe(character)
    ? String.ReducerConcat.combineAll(
        Arr.map(codeUnitsOf(character), codeUnitEscape),
      )
    : character

/** The UTF-16 code units of one character. */
const codeUnitsOf = (character: string): ReadonlyArray<number> =>
  Arr.makeBy(String.length(character), (index) => character.charCodeAt(index))

/** One UTF-16 code unit as a JSON escape, `\u007f` for DEL. */
const codeUnitEscape = (unit: number): string =>
  `${escapeMark}u${paddedHex(unit)}`

/** A code unit in hexadecimal, zero-padded to the JSON escape's digits. */
const paddedHex = (unit: number): string =>
  String.padStart(jsonEscapeDigits, "0")(unit.toString(hexadecimal))

/** One character as {@link reversiblyPrintable} prints it. */
const escaped = (character: string): string =>
  Match.value(character).pipe(
    Match.when(escapeMark, () => `${escapeMark}${escapeMark}`),
    Match.when(isUnsafe, codePointEscape),
    Match.orElse((kept) => kept),
  )

/**
 * Whether one character is one {@link printable} replaces: a character
 * that could move the cursor, start a new line or reorder the text.
 */
export const isUnsafe = (character: string): boolean =>
  unsafeCharacter.test(character)

/** One character written as its code point, `\u{1b}` for escape. */
const codePointEscape = (character: string): string =>
  `${escapeMark}u{${codePointOf(character).toString(hexadecimal)}}`

/** The code point of a character's first position; 0 for an empty string. */
const codePointOf = (character: string): number =>
  Option.getOrElse(Option.fromNullishOr(character.codePointAt(0)), () => 0)
