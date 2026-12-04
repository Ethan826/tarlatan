// The manifest of a worktree's uncommitted changes (dogfood-17 owner
// ruling R4, F3; dogfood-18a ruling 1), whose SHA-256 a task review
// records when the worktree held changes beyond HEAD: the SHA-256 of the
// tracked diff against the checked revision, taken over the bytes git
// printed and never decoded, and each untracked path git listed with its
// contents' description, in git's order. It is one JSON document, so no
// digest, path or description can pass for another part of it. Two equal
// manifests mean the same raw net diff and the same listed untracked
// paths, each with the same recorded description; they do not prove two
// reviewers saw the same files.
import { Array as Arr, Formatter } from "effect"

/**
 * One untracked file: its path relative to the worktree, and what was there, as
 * Program describes it.
 */
export interface UntrackedEntry {
  readonly path: string
  readonly content: string
}

/**
 * The manifest of the tracked diff whose bytes hash to `diffSha256` and
 * the untracked files `untracked` (see the module comment): a JSON object
 * with `diffSha256`, the lowercase hexadecimal SHA-256, and `untracked`, a
 * list of `[path, content]` pairs in the order given.
 */
export const uncommittedManifest = (
  diffSha256: string,
  untracked: ReadonlyArray<UntrackedEntry>,
): string =>
  Formatter.formatJson({ diffSha256, untracked: Arr.map(untracked, pairOf) })

/** One untracked entry as its `[path, content]` pair. */
const pairOf = (entry: UntrackedEntry) => [entry.path, entry.content]
