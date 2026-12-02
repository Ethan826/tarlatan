// The manifest of a worktree's uncommitted changes (dogfood-17 owner
// ruling R4, F3), whose SHA-256 a task review records when the worktree
// held changes beyond HEAD: the tracked diff against HEAD as git printed
// it, and each untracked file's name with its contents' description, in
// git's order. It is one JSON document, so no diff text, name or
// description can pass for another part of it; two equal manifests mean
// the same tracked diff and the same untracked files.
import { Array as Arr, Formatter } from "effect"

/** One untracked file: its path relative to the worktree, and what was there, as Program describes it. */
export interface UntrackedEntry {
  readonly path: string
  readonly content: string
}

/**
 * The manifest of the tracked diff `diff` and the untracked files
 * `untracked` (see the module comment): a JSON object with `diff`, the
 * text, and `untracked`, a list of `[path, content]` pairs in the order
 * given.
 */
export const uncommittedManifest = (diff: string, untracked: ReadonlyArray<UntrackedEntry>): string =>
  Formatter.formatJson({ diff, untracked: Arr.map(untracked, (entry) => [entry.path, entry.content]) })
