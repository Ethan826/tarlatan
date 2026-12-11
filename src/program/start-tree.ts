// The start tree's paths for a Codex editing profile (Codex editing
// design, "The named profile"; coordinator ruling of 2026-12-07): every
// entry of the step's start tree, directories included, from `git ls-tree
// --full-tree -r -t -z <tree>` through the pinned runner, so a nested
// `.claude` directory is found by its own path. Every way the read can fail
// is `StartTreeUnlisted`, and the launch stops before admission.
import { Array as Arr, Effect, Match } from "effect"
import type { TreeEntry } from "../domain/attributes.ts"
import type { Revision } from "../domain/ids.ts"
import { decodeTreeRun } from "../format/tree-listing.ts"
import { StartTreeUnlisted } from "./start-tree-errors.ts"
import type { HandoffGit } from "./session-git.ts"

/**
 * Every path of `tree`, trees included, in git's order. Fails with
 * {@link StartTreeUnlisted} when the run fails, exits non-zero or prints
 * what does not decode.
 */
export const startTreePaths = (
  git: Pick<HandoffGit, "listTree">,
  tree: Revision,
): Effect.Effect<ReadonlyArray<string>, StartTreeUnlisted> =>
  Effect.flatMap(
    Effect.mapError(
      git.listTree(tree),
      (failed) =>
        new StartTreeUnlisted({
          reason: `git ${Arr.join(failed.args, " ")} failed: ${failed.stderr}`,
        }),
    ),
    (output) =>
      Match.valueTags(decodeTreeRun(output), {
        TreeEntries: (listed) =>
          Effect.succeed(Arr.map(listed.entries, pathOf)),
        TreeNotListed: (failed) => unlisted(failed.stderr),
        TreeUndecodable: (failed) => unlisted(failed.reason),
      }),
  )

/** An entry's path. */
const pathOf = (entry: TreeEntry): string => entry.path

/** The failure for `reason`. */
const unlisted = (reason: string) =>
  Effect.fail(new StartTreeUnlisted({ reason }))
