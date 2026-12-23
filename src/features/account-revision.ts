// Which `tl account --to <rev>` revisions are accepted (owner ruling R7,
// gate mxnuzell-xkvex0 F1 and F5): only a full commit id, 40 or 64
// lowercase hexadecimal digits. A branch, `HEAD`, `@{upstream}`, `:/text`,
// an abbreviated or uppercase id and every other revision syntax are
// refused before git is asked, since some resolve differently in each
// worktree (a branch's upstream, with `extensions.worktreeConfig`, among
// them) and the account's git reads only the common directory. git still
// verifies that the id names a commit. Pure and total.
import { Option, Schema, String } from "effect"
import { Revision } from "../domain/ids.ts"

/** Why a revision that is not a full commit id is refused. */
export const notAFullCommitId = String.ReducerConcat.combineAll([
  "it is not a full commit id (40 or 64 lowercase hexadecimal digits); ",
  "pass the landed commit's id",
])

/** `revision` as a full commit id, or none when it is not one. */
export const fullCommitId = (revision: string): Option.Option<Revision> =>
  Schema.decodeUnknownOption(Revision)(revision)
