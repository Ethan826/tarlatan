// The "Where you read" section of the task-review brief
// (task-review-brief.ts): the live supervisor worktree and the include
// copies, read-only, with Codex's one writable exception, `$TMPDIR`
// (dogfood-33 ruling 5; dogfood-42 ruling 5), then what tarlatan observed
// when the review began (owner rulings R4 and R6). Apart from
// task-review-brief.ts so that module stays within its length.
import { Match, String } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import type { Revision } from "../domain/ids.ts"
import type { ReviewedWorktree } from "../domain/task-review-events.ts"

/**
 * What the read scope names: the review's client, and the HEAD and the
 * worktree's state that the review's observation found.
 */
export interface ReadScopeInput {
  readonly client: Client
  readonly headRevision: Revision
  readonly worktree: ReviewedWorktree
}

/**
 * Where the reviewer reads: the live worktree, as it is when read, and the
 * include copies, read-only; then what tarlatan observed when the review
 * began, `head` clean or `head` plus uncommitted changes (owner ruling R4,
 * F3), which the worktree may no longer match (the owner's ruling R6 on
 * review mx8eleha-9lq3ss, F2).
 */
export const readScope = (input: ReadScopeInput): string =>
  String.ReducerConcat.combineAll(readScopeParts(input))

/** The parts of {@link readScope}, in order. */
const readScopeParts = (input: ReadScopeInput): ReadonlyArray<string> => [
  "The working directory is the repository's supervisor worktree, which you\n",
  "read live, as it is now. Read only inside it and the include files ",
  "listed\n",
  "below, and nothing else.",
  readPermission(input.client),
  "When this review began, tarlatan observed the worktree at\n",
  `${observedText(input.headRevision, input.worktree)}. `,
  "It may have changed since.",
]

/** The writable exception belongs only to the Codex review profile. */
const readPermission = (client: Client) =>
  client === Clients.Claude
    ? "\nChange nothing.\n"
    : String.ReducerConcat.combineAll([
        " The one exception is `$TMPDIR`: you may\n",
        "create, write and read temporary files there, ",
        "and write nowhere else.\n",
        "Change nothing else.\n",
      ])

/**
 * The observed revision, with the worktree's state then: clean, or HEAD plus
 * uncommitted changes.
 */
const observedText = (head: Revision, worktree: ReviewedWorktree) =>
  Match.valueTags(worktree, {
    WorktreeClean: () => `revision ${head}, clean`,
    WorktreeUncommitted: () =>
      `revision ${head}, HEAD plus uncommitted changes`,
  })
