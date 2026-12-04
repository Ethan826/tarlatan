// A tree entry's mode, a finished git command and the two ways a listing
// fails, apart from attributes.ts because none of them uses its vocabularies.
import { Schema } from "effect"

/** A tree entry's mode as `git ls-tree` prints it: six octal digits. */
export const TreeEntryMode = Schema.String.check(Schema.isPattern(/^[0-7]{6}$/))

/** A finished git command's exit code and output, as Runtime returns it. */
export const GitResult = Schema.Struct({
  exitCode: Schema.Int,
  stdout: Schema.String,
  stderr: Schema.String,
})
/** A finished git command; see {@link GitResult}. */
export type GitResult = typeof GitResult.Type

/** `git ls-tree` exited non-zero, with its exit code and stderr. */
export class TreeNotListed extends Schema.TaggedClass<TreeNotListed>()(
  "TreeNotListed",
  { exitCode: Schema.Int, stderr: Schema.String },
) {}

/** `git ls-tree` exited 0 but its output did not decode (R5's lesson). */
export class TreeUndecodable extends Schema.TaggedClass<TreeUndecodable>()(
  "TreeUndecodable",
  { reason: Schema.String },
) {}
