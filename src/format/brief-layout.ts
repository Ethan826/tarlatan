// The layout helpers the briefs share: the line and paragraph breaks, the
// empty-file mark, headings and trimmed file text. Apart so that the rulings
// section and the briefs can both use them.
import { Array, Formatter, String } from "effect"

/** What a brief says in place of a file that is empty. */
const emptyText = "(empty)"

/** What separates the lines of a paragraph. */
export const lineBreak = "\n"

/** What separates a brief's paragraphs: one blank line. */
export const paragraphBreak = "\n\n"

/** Paragraphs joined by blank lines, ending in one newline. */
export const brief = (paragraphs: ReadonlyArray<string>) =>
  `${Array.join(paragraphs, paragraphBreak)}${lineBreak}`

/** A second-level heading and its body. */
export const section = (heading: string, body: string) =>
  `## ${heading}${paragraphBreak}${body}`

/** A file's contents without trailing whitespace, or a mark if empty. */
export const fileText = (contents: string) =>
  String.isEmpty(String.trimEnd(contents))
    ? emptyText
    : String.trimEnd(contents)

/** A path as a JSON string. */
export const quoted = (path: string) => Formatter.formatJson(path)
