// The refusals of one blob's lines (option A): which lines of a read
// attributes blob may stand, apart from how the blob was read.
import { Array as Arr, Option, String } from "effect"
import {
  type AttributeAllowance,
  type AttributeRefusal,
  type GitResult,
  type TreeEntry,
  AttributeRefusalReasons,
  AttributeSources,
} from "../domain/attributes.ts"
import { refusal, entryFailure, exitDetail } from "./attribute-refusals.ts"

/** The file name git reads attributes from in a tree. */
export const attributesFileName = ".gitattributes"

/** `git cat-file`'s exit code when it printed the blob. */
export const blobPrinted = 0

/** The separator git splits an attributes file into lines at. */
export const lineSeparator = "\n"

/** The mark that starts a comment line. */
export const commentMark = "#"

/** A blank line: only spaces and tabs, then at most one CR at its end. */
export const blankLine = /^[ \t]*\r?$/

/** The CR of a `\r\n` terminator, left at the end of a line split at `\n`. */
export const terminatorCarriageReturn = /\r$/

/**
 * The lines an entry may hold besides blank and comment lines: the allowance's
 * in the root file, none elsewhere.
 */
export const allowedIn = (
  entry: TreeEntry,
  allowance: AttributeAllowance,
): ReadonlyArray<string> =>
  entry.path === attributesFileName ? allowance.rootLines : []

/**
 * A read blob's refusals: a failed `cat-file`, or each line with content that
 * is not allowed.
 */
export const blobRefusals =
  (entry: TreeEntry, allowed: ReadonlyArray<string>) =>
  (blob: GitResult): ReadonlyArray<AttributeRefusal> =>
    blob.exitCode === blobPrinted
      ? linesRefusals(
          entry.path,
          allowed,
          String.split(blob.stdout, lineSeparator),
        )
      : [
          entryFailure(
            entry,
            AttributeRefusalReasons.ReadFailed,
            exitDetail(blob),
          ),
        ]

/**
 * The refusals of a blob's lines, split at `\n`: every line but the last ended
 * with a `\n`.
 */
export const linesRefusals = (
  path: string,
  allowed: ReadonlyArray<string>,
  lines: ReadonlyArray<string>,
) => {
  const lastIndex = Arr.length(lines) - 1
  const lineRefusals = (
    line: string,
    index: number,
  ): ReadonlyArray<AttributeRefusal> =>
    isInert(line) ||
    Arr.contains(allowed, withoutTerminator(line, index < lastIndex))
      ? []
      : [
          refusal(
            AttributeSources.Tree,
            AttributeRefusalReasons.Content,
            Option.some(path),
            Option.some(index + 1),
            line,
          ),
        ]
  return Arr.flatMap(lines, lineRefusals)
}

/**
 * A line split at `\n` without its terminator: a terminated line loses one
 * final CR, a last line nothing.
 */
export const withoutTerminator = (line: string, terminated: boolean): string =>
  terminated ? String.replace(terminatorCarriageReturn, "")(line) : line

/**
 * Whether a line declares nothing under option A: blank, or a comment from its
 * first character.
 */
export const isInert = (line: string): boolean =>
  blankLine.test(line) || String.startsWith(commentMark)(line)
