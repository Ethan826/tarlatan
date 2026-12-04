// The git commands of snapshots kept by ref and of the restore (v0.2.0
// design, "What is kept", "The restore"; dogfood-8 owner rulings 5 and
// 7), which Program runs through the pinned runner of `git.ts`. The kept
// ref commands are built in kept-ref-write-args.ts and
// kept-ref-read-args.ts and joined here; Runtime builds the arguments,
// Format decodes what they print and Program decides.
import type { Revision } from "../domain/ids.ts"
import {
  commitArgs,
  createArgs,
  deleteArgs,
  guardArgs,
  peelArgs,
  unresolvedArgs,
} from "./kept-ref-write-args.ts"
import {
  existenceArgs,
  refLookupArgs,
  refStorageArgs,
  treeArgs,
} from "./kept-ref-read-args.ts"

/** The restore's commands that list ignored files and a tree. */
const restoreReadArgs = {
  /**
   * The ignored untracked files, each listed by itself (no `--directory`),
   * NUL-terminated, judged against the worktree's own index.
   */
  ignoredFiles: [
    "ls-files",
    "--others",
    "--ignored",
    "--exclude-standard",
    "-z",
  ],
  /**
   * Every entry of `tree`, trees included, NUL-terminated, whatever the
   * directory.
   */
  listAll: (tree: Revision): ReadonlyArray<string> => [
    "ls-tree",
    "--full-tree",
    "-r",
    "-t",
    "-z",
    tree,
  ],
} as const

/** The restore's commands that read the ignore settings. */
const restoreConfigArgs = {
  /**
   * Whether the repository's config sets `core.excludesFile`: exit 0 when
   * it does, 1 when it does not. The pinned runner reads no system or
   * global config, so only the repository's and the worktree's count.
   */
  excludesFile: ["config", "--get", "core.excludesFile"],
  /**
   * The worktree's `core.ignorecase`, canonicalized to `true` or `false`:
   * exit 0 with the value when it is set, 1 when it is not (git then
   * compares paths exactly). From the repository's and the worktree's
   * config only, as {@link restoreArgs.excludesFile}.
   */
  ignoreCase: ["config", "--type=bool", "--get", "core.ignorecase"],
} as const

/** The restore's commands that rewrite the worktree and the index. */
const restoreWriteArgs = {
  /**
   * Writes `tree` to the worktree and the index; tracked files not in it are
   * removed.
   */
  readTreeReset: (tree: Revision): ReadonlyArray<string> => [
    "read-tree",
    "--reset",
    "-u",
    tree,
  ],
  /** Removes untracked files and directories that are not ignored. */
  clean: ["clean", "-fd"],
  /** Resets the index to HEAD, leaving the worktree as it is. */
  readTreeHead: ["read-tree", "HEAD"],
} as const

/** The git commands of the restore, in the order Program runs them. */
export const restoreArgs = {
  ...restoreReadArgs,
  ...restoreConfigArgs,
  ...restoreWriteArgs,
} as const

/**
 * The git commands that keep a tree on a ref, list kept refs and delete them.
 */
export const keptRefArgs = {
  ...commitArgs,
  ...guardArgs,
  ...peelArgs,
  ...createArgs,
  ...deleteArgs,
  ...unresolvedArgs,
  ...refStorageArgs,
  ...refLookupArgs,
  ...existenceArgs,
  ...treeArgs,
} as const
