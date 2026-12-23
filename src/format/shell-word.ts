// One word of a line the owner copies into a POSIX shell (dogfood-9
// finding F1): text made only of characters no shell treats specially is
// written as it is, so an ordinary path reads as the owner would type it;
// anything else, a space, an apostrophe or a shell metacharacter, is put
// in single quotes, with each apostrophe written as `'\''`. Inside single
// quotes a POSIX shell interprets nothing, so the word reaches the
// command as one argument, byte for byte.
//
// A word that must also stay on one line, such as a path in an incomplete
// review's notice (F1 of review mxg5wfhv-semdxg), cannot carry a line feed
// inside single quotes. When it holds a character Domain's `printable`
// keeps off a line, it is written in ANSI-C quotes instead, `$'...'`,
// which bash, zsh and ksh read and POSIX.1-2024 specifies: each such
// character as `\xHH` escapes of its UTF-8 bytes, each backslash and
// apostrophe escaped with a backslash.
import { Array as Arr, Match, Result, String } from "effect"
import { isUnsafe } from "../domain/printable.ts"

/**
 * Text that needs no quoting: letters, digits and `_@%+=:,./-`, at least one.
 */
const plainWord = /^[A-Za-z0-9_@%+=:,./-]+$/u

/** The single quote that opens and closes a quoted word. */
const singleQuote = "'"

/**
 * An apostrophe inside a quoted word: close the quotes, an escaped quote, open
 * them again.
 */
const quotedApostrophe = "'\\''"

/** What opens an ANSI-C quoted word; a single quote closes it. */
const ansiCOpening = "$'"

/** What starts an escape inside ANSI-C quotes. */
const ansiCEscape = "\\"

/** The characters ANSI-C quotes need escaped besides the unsafe ones. */
const ansiCSpecial: ReadonlyArray<string> = [ansiCEscape, singleQuote]

/** What starts one byte in `encodeURIComponent`'s output. */
const percent = "%"

/** U+FFFD's UTF-8 bytes as `encodeURIComponent` writes them. */
const replacementBytes = "%EF%BF%BD"

/**
 * `text` as one shell word: unchanged when it holds only characters a
 * shell does not interpret, otherwise single-quoted with each apostrophe
 * escaped. The empty text is `''`.
 */
export const shellWord = (text: string): string =>
  plainWord.test(text)
    ? text
    : `${singleQuote}${escapeApostrophes(text)}${singleQuote}`

/**
 * `text` as one shell word on one line: as {@link shellWord} when it holds
 * no character Domain's `printable` keeps off a line; otherwise in ANSI-C
 * quotes, each such character written as `\xHH` escapes of its UTF-8
 * bytes and each backslash and apostrophe escaped, so bash or zsh reads
 * it back as `text`. A lone UTF-16 surrogate, which no file name decoded
 * from bytes holds, is written as U+FFFD's bytes.
 */
export const oneLineShellWord = (text: string): string =>
  Arr.some(Arr.fromIterable(text), isUnsafe)
    ? `${ansiCOpening}${ansiCEscaped(text)}${singleQuote}`
    : shellWord(text)

/** `text` with each apostrophe closed, escaped and reopened. */
const escapeApostrophes = (text: string): string =>
  String.replaceAll(singleQuote, quotedApostrophe)(text)

/** `text` with each character escaped as ANSI-C quotes need. */
const ansiCEscaped = (text: string): string =>
  String.ReducerConcat.combineAll(
    Arr.map(Arr.fromIterable(text), ansiCCharacter),
  )

/** One character as ANSI-C quotes hold it. */
const ansiCCharacter = (character: string): string =>
  Match.value(character).pipe(
    Match.when(isUnsafe, byteEscapes),
    Match.when(isAnsiCSpecial, (special) => `${ansiCEscape}${special}`),
    Match.orElse((kept) => kept),
  )

/** Whether a character is a backslash or an apostrophe. */
const isAnsiCSpecial = (character: string): boolean =>
  Arr.contains(ansiCSpecial, character)

/**
 * One character as `\xHH` escapes of its UTF-8 bytes: the language's own
 * `encodeURIComponent` writes each byte of an unsafe character as `%HH`,
 * since none is unreserved; it throws for a lone surrogate, which is
 * written as U+FFFD's bytes.
 */
const byteEscapes = (character: string): string =>
  String.replaceAll(
    percent,
    `${ansiCEscape}x`,
  )(
    Result.getOrElse(
      Result.try(() => encodeURIComponent(character)),
      () => replacementBytes,
    ),
  )
