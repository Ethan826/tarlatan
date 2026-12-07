// The scoped review brief's section, "Since the last review" (client
// selection design, "The scoped brief"; dogfood-23 owner ruling 11): the
// last reviewed tree and the tree under review, the paths changed between
// them, the findings in play with the owner's rulings on them, and what to
// do with them. Also the changed-path lines both of a review brief's path
// lists use. Program passes every value in; nothing here reads a file.
import { Array, Option } from "effect"
import type { Revision } from "../domain/ids.ts"
import type { Ruling } from "../domain/rulings.ts"
import {
  fileText,
  lineBreak,
  paragraphBreak,
  quoted,
  section,
} from "./brief-layout.ts"
import { rulingsText } from "./brief-rulings.ts"
import type { ChangedPath } from "./name-status.ts"

/**
 * What a scoped review's section is built from: the last reviewed tree
 * `sinceTree`, the tree under review `tree`, the paths that differ between
 * them, the findings in play as text, whether that text is the findings
 * file the last correction received (else the last review's recorded
 * findings), and the owner's rulings on them.
 */
export interface SinceLast {
  readonly sinceTree: Revision
  readonly tree: Revision
  readonly changedPaths: ReadonlyArray<ChangedPath>
  readonly findings: string
  readonly fromCorrection: boolean
  readonly rulings: ReadonlyArray<Ruling>
}

/** The line before a non-empty list of paths changed since the last review. */
const sinceIntroduction =
  "From `git diff-tree -r --name-status` between the two trees, each\n" +
  "path as a JSON string:"

/** What the section says when no path changed since the last review. */
const noChangeSince = "No path changed since the last review."

/** The line before the findings the last correction received. */
const correctionFindings = "The findings the last correction was given:"

/** The line before the last review's recorded findings. */
const reviewFindings = "The findings the last review recorded:"

/** The line before the owner's rulings on those findings. */
const rulingsIntroduction = "The owner's rulings on them:"

/** What the reviewer does with the section (design, "The scoped brief"). */
const sinceInstruction =
  "Check that each finding above is fixed or ruled on. Review the\n" +
  "changed paths and what they touch; read other files only to follow a\n" +
  "change. Report new findings in the same block as any other."

/** The section "Since the last review" for `since`. */
export const sinceLastSection = (since: SinceLast): string =>
  section(
    "Since the last review",
    Array.join(
      [
        treesLine(since.sinceTree, since.tree),
        pathsText(since.changedPaths),
        since.fromCorrection ? correctionFindings : reviewFindings,
        fileText(since.findings),
        rulingsIntroduction,
        rulingsText(since.rulings),
        sinceInstruction,
      ],
      paragraphBreak,
    ),
  )

/** One line per change. */
export const changeLines = (changes: ReadonlyArray<ChangedPath>) =>
  Array.join(Array.map(changes, changeLine), lineBreak)

/** Which tree the last review saw and which this review sees. */
const treesLine = (sinceTree: Revision, tree: Revision) =>
  `The last review was given tree ${sinceTree}. You review tree\n${tree}.`

/** The paths changed since the last review, or the statement of none. */
const pathsText = (changes: ReadonlyArray<ChangedPath>) =>
  Array.isReadonlyArrayNonEmpty(changes)
    ? `${sinceIntroduction}${paragraphBreak}${changeLines(changes)}`
    : noChangeSince

/** One change: its status, then its source and path for a rename or copy. */
const changeLine = (change: ChangedPath) =>
  Option.match(change.source, {
    onNone: () => `- ${change.status} ${quoted(change.path)}`,
    onSome: (source) =>
      `- ${change.status} ${quoted(source)} -> ${quoted(change.path)}`,
  })
