// The production worktree entry reader (dogfood-18a, the owner's ruling
// R2 on review mx8dflux-faovhs): Runtime's adapter carrying out the
// action Features' `entryActionOf` decides from the kind Runtime decoded
// from `lstat` (the owner's ruling R4 on review mx8e5h5t-2yddoz), so only a
// regular file is ever opened. The snapshot's checks and the task
// review's observation read entries through it.
import { entryActionOf } from "../features/entry-action.ts"
import {
  type ReadWorktreeEntry,
  readWorktreeEntryWith,
} from "../runtime/worktree-entries.ts"

/**
 * Reads what is at an absolute path without following a link at its
 * final component: a link's text, a regular file's bytes and executable
 * bit, or another kind recorded unopened. Never fails; see
 * {@link ReadWorktreeEntry}.
 */
export const readWorktreeEntry: ReadWorktreeEntry =
  readWorktreeEntryWith(entryActionOf)
