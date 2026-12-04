// One word of a line the owner copies into a POSIX shell (dogfood-9
// finding F1): text made only of characters no shell treats specially is
// written as it is, so an ordinary path reads as the owner would type it;
// anything else, a space, an apostrophe or a shell metacharacter, is put
// in single quotes, with each apostrophe written as `'\''`. Inside single
// quotes a POSIX shell interprets nothing, so the word reaches the
// command as one argument, byte for byte.
import { String } from "effect"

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

/**
 * `text` as one shell word: unchanged when it holds only characters a
 * shell does not interpret, otherwise single-quoted with each apostrophe
 * escaped. The empty text is `''`.
 */
export const shellWord = (text: string): string =>
  plainWord.test(text)
    ? text
    : singleQuote + escapeApostrophes(text) + singleQuote

/** `text` with each apostrophe closed, escaped and reopened. */
const escapeApostrophes = (text: string): string =>
  String.replaceAll(singleQuote, quotedApostrophe)(text)
