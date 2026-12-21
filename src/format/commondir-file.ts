// Decoder for a linked worktree's `commondir` file (gitrepository-layout(5);
// dogfood-8a2 review F4A): the path of the repository's common git
// directory, absolute or relative to the worktree's git directory. Git
// 2.50.1 finds the files backend's refs through this file even when
// `GIT_COMMON_DIR` is set, so the keeper reads it before any deletion. Git
// drops every trailing newline and carriage return and nothing else, and
// refuses a file left empty; this decoder does the same.
import { Combiner, Iterable, Option, String } from "effect"

/** The line ends git drops from the end of the file. */
const newline = "\n"
const carriageReturn = "\r"

/** The length of one line end. */
const lineEndLength = 1

/**
 * Decodes the `commondir` file's text to the path it names, as written:
 * absolute, or relative to the worktree's git directory, which the caller
 * resolves. None when nothing is left after the trailing line ends, which
 * git refuses too.
 */
export const decodeCommonDirFile = (text: string): Option.Option<string> => {
  const path = withoutLineEnds(text)
  return String.isEmpty(path) ? Option.none() : Option.some(path)
}

/**
 * `text` with every trailing newline and carriage return removed, as git reads
 * the file.
 */
const withoutLineEnds = (text: string): string =>
  String.slice(
    0,
    Iterable.reduce(
      Iterable.unfold(String.length(text), previousEnd(text)),
      String.length(text),
      Combiner.last<number>().combine,
    ),
  )(text)

/** Moves past one trailing line end, without copying the remaining text. */
const previousEnd = (text: string) => (end: number) => {
  const previous = end - lineEndLength
  const character = String.charAt(previous)(text)
  return Option.map(
    Option.liftPredicate(previous, () =>
      Option.exists(
        character,
        (value) => value === newline || value === carriageReturn,
      ),
    ),
    (index) => [index, index] as const,
  )
}
