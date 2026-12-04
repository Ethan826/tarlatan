// Shared steps of the attribute-creation tests: the `Plant` step type, the
// creation that must be refused, and the control that adds a worktree
// through the clean runner with no check.
// Split from attribute-creation.test.ts; its full header is in
// attribute-creation.test.ts.
import { Effect } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { addWorktreeWith } from "../../src/runtime/worktree.ts"
import { cleanRun, git } from "../runtime/git-repo.ts"
import { createWorktree, request } from "./git-hazard-fixtures.ts"
import { refusalsOf } from "./attribute-fixtures.ts"

/**
 * A planted source: prepares the owner repository and returns the filter's
 * marker.
 */
export type Plant = (
  dir: string,
  owner: string,
) => Effect.Effect<string, unknown>

/** Creation through the production entry points, which must be refused. */
export const refusedCreation = (dir: string, owner: string) =>
  refusalsOf(createWorktree(request(owner, dir)))

/**
 * The control: `git worktree add` of the owner's HEAD through the clean runner,
 * with no check.
 */
export const addWithoutCheck = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const base = Revision.make(yield* git(owner, "rev-parse", "HEAD"))
    yield* addWorktreeWith(cleanRun)(owner, {
      branch: "control",
      path: `${dir}/control`,
      base,
    })
  })
