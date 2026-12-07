// A hand edit logged between steps (shared session record design, section
// 2; dogfood-22 owner rulings 2 and 9): who logged it, the owner's note,
// the trees before and after, every path that changed with its status, and
// the published patch. Apart from the other event modules because it is
// the first event of format 5 and carries its own vocabularies.
import { Array as Arr, Option, Record, Schema, String, pipe } from "effect"
import { OpId, Revision } from "./ids.ts"
import { SessionId, Sha256 } from "./session.ts"
import { pathText } from "./session-event-fields.ts"

/**
 * Who logged a change: the owner, or the coordinator under its standing
 * authorization (design section 2). Left out of the closed-name lint list,
 * as `SpendDownEndCauses` is (dogfood-22 owner ruling 2).
 */
export const ChangeAuthors = {
  Owner: "owner",
  Coordinator: "coordinator",
} as const

/** Who logged a change; see {@link ChangeAuthors}. */
export const ChangeAuthor = Schema.Literals(Record.values(ChangeAuthors))
/** Who logged a change; see {@link ChangeAuthors}. */
export type ChangeAuthor = typeof ChangeAuthor.Type

/**
 * How one path differs between two trees (dogfood-22 owner ruling 2):
 * added, modified (contents, or contents and mode), deleted, its type
 * changed (a file turned into a link, say), or only its mode changed (an
 * executable bit set alone). git's own letters stay in the Format decoder
 * (`format/raw-diff.ts`).
 */
export const PathChangeStatuses = {
  Added: "Added",
  Modified: "Modified",
  Deleted: "Deleted",
  TypeChanged: "TypeChanged",
  ModeChanged: "ModeChanged",
} as const

/** How one path differs; see {@link PathChangeStatuses}. */
export const PathChangeStatus = Schema.Literals(
  Record.values(PathChangeStatuses),
)
/** How one path differs; see {@link PathChangeStatuses}. */
export type PathChangeStatus = typeof PathChangeStatus.Type

/** One path that differs between two trees, verbatim, and how it differs. */
export const PathChange = Schema.Struct({
  path: pathText,
  status: PathChangeStatus,
})
/** One differing path; see {@link PathChange}. */
export type PathChange = typeof PathChange.Type

/** The most code points a change's note may hold (dogfood-22 ruling 9). */
export const changeNoteMaxCodePoints = 500

/** The last code point of C0, the control characters U+0000 to U+001F. */
const lastC0 = 0x1f

/** DEL, U+007F. */
const deleteCodePoint = 0x7f

/** NEL, the next-line control, U+0085. */
const nextLineCodePoint = 0x85

/** The line separator, U+2028. */
const lineSeparatorCodePoint = 0x2028

/** The paragraph separator, U+2029. */
const paragraphSeparatorCodePoint = 0x2029

/**
 * The code points a note may not hold besides C0: DEL, NEL and the line
 * and paragraph separators, each of which would break the note's one line
 * (dogfood-22 owner ruling 9).
 */
const lineBreakingCodePoints: ReadonlyArray<number> = [
  deleteCodePoint,
  nextLineCodePoint,
  lineSeparatorCodePoint,
  paragraphSeparatorCodePoint,
]

/** A character that is not whitespace. */
const visibleCharacter = /\S/u

/**
 * The owner's reason for a change (dogfood-22 owner ruling 9): 1 to 500
 * code points, at least one of them not whitespace, and none of U+0000 to
 * U+001F, U+007F, U+0085, U+2028 or U+2029, so the note is one line. Kept
 * exactly as given, surrounding spaces included. The length counts code
 * points, so a supplementary character is one, not two UTF-16 units.
 */
export const ChangeNote = Schema.String.check(
  Schema.makeFilter((text: string) => isChangeNote(text), {
    expected:
      "a note of 1 to 500 code points, not all whitespace, on one line " +
      "with no control character",
  }),
)
/** A change's note; see {@link ChangeNote}. */
export type ChangeNote = typeof ChangeNote.Type

/**
 * `tl change` recorded a hand edit in session `sessionId` (design section
 * 2; dogfood-22 owner rulings 1 and 2): operation `opId`, logged `by` the
 * owner or the coordinator with `note`, from the session's current tree
 * `from` to the snapshot `to`, kept before this record on its
 * `KeptAtChange` ref. `paths` are every path that differs, in git's order,
 * and `patchFile` the published patch of `git diff-tree -r -p --binary
 * --no-renames <from> <to>`, whose SHA-256 is `patchDigest`. It makes `to`
 * the session's current tree. No release before format 5 decodes it, so
 * it raises a log at 1 to 4 to 5.
 */
export class ChangeRecorded extends Schema.TaggedClass<ChangeRecorded>()(
  "ChangeRecorded",
  {
    sessionId: SessionId,
    opId: OpId,
    by: ChangeAuthor,
    note: ChangeNote,
    from: Revision,
    to: Revision,
    paths: Schema.Array(PathChange),
    patchFile: pathText,
    patchDigest: Sha256,
  },
) {}

/**
 * A change logged since the review the session's reviewed tree comes from
 * (shared session record design, sections 5 and 6; dogfood-25 owner
 * rulings 6 and 7), as `status` and `close --finished` show it: its
 * operation, who logged it, the note, the paths with their status and the
 * patch's digest, in this order. The trees and the patch file stay in the
 * `ChangeRecorded` its `opId` names.
 */
export const PostReviewChange = Schema.Struct({
  opId: OpId,
  by: ChangeAuthor,
  note: ChangeNote,
  paths: Schema.Array(PathChange),
  patchDigest: Sha256,
})
/** A change logged since the review; see {@link PostReviewChange}. */
export type PostReviewChange = typeof PostReviewChange.Type

/**
 * The trees of one change logged since the review: its operation, the
 * tree it was logged from and the tree it was logged to, as its
 * `ChangeRecorded` holds them. The session keeps them beside the shown
 * changes so the rules compute the accepted set from the state alone
 * (dogfood-25 owner ruling 1, coordinator ruling R1).
 */
export const ChangeTrees = Schema.Struct({
  opId: OpId,
  from: Revision,
  to: Revision,
})
/** The trees of one change; see {@link ChangeTrees}. */
export type ChangeTrees = typeof ChangeTrees.Type

/**
 * Whether `text` is a note {@link ChangeNote} accepts: its code points
 * number 1 to {@link changeNoteMaxCodePoints}, one is not whitespace and
 * none breaks the line.
 */
const isChangeNote = (text: string): boolean =>
  pipe(
    Arr.fromIterable(text),
    (characters) =>
      Arr.isReadonlyArrayNonEmpty(characters) &&
      Arr.length(characters) <= changeNoteMaxCodePoints &&
      visibleCharacter.test(text) &&
      !Arr.some(characters, breaksLine),
  )

/** Whether one character is C0 or one of {@link lineBreakingCodePoints}. */
const breaksLine = (character: string): boolean =>
  Option.exists(
    String.codePointAt(0)(character),
    (code) => code <= lastC0 || Arr.contains(lineBreakingCodePoints, code),
  )
