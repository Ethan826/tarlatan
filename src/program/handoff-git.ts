// The handoff's git work (plan "Write protocol", step 2; "Snapshot
// identity and raw checks"; "Profiles, environment and briefs"): the
// HEAD read of `close --finished` (owner ruling of 2026-11-23), the
// attribute-source check again, the snapshot and the review's changed
// paths, each in the supervisor worktree with git pinned to the session's
// recorded identity (plan B11d), and the ignored protected paths no
// snapshot holds (review finding R1 of 2026-12-08). The snapshot also points
// `GIT_INDEX_FILE` at a fresh temporary index in the state directory.
import { Effect, Result } from "effect"
import type { AttributeAllowance } from "../domain/attribute-allowance.ts"
import type { Revision } from "../domain/ids.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { GitOutputUndecodable } from "../domain/worktree-errors.ts"
import { decodeRevParseRevision } from "../format/rev-parse.ts"
import { pinnedGitWith } from "../runtime/git-environment.ts"
import { type RunGit, type StartGit } from "../runtime/git-runners.ts"
import { restoreArgs } from "../runtime/kept-ref-args.ts"
import { snapshotArgs } from "../runtime/snapshot.ts"
import { readOwnerHeadWith, revParseArgs } from "../runtime/worktree.ts"
import { checkAttributeSourcesWith } from "./attribute-sources.ts"
import { ignoredProtectedWith } from "./ignored-protected.ts"
import type { HandoffGit } from "./session-git.ts"
import { snapshotProgramWith } from "./snapshot.ts"

/**
 * The handoff's git work over the process call `start`, judging the root
 * `.gitattributes` under `allowance` (decision M09), for the empty `home`
 * every git command runs with and the state directory `stateDir` that
 * holds the snapshot's temporary index.
 */
export const handoffGitWith =
  (start: StartGit, allowance: AttributeAllowance) =>
  (home: string, stateDir: string) =>
  (identity: RecordedGitIdentity): HandoffGit => {
    const pinned = pinnedGitWith(start)(home)(identity)
    const site = { worktree: identity.path, stateDirectory: stateDir }
    return {
      readHead: () => headWith(pinned, identity.path),
      checkAttributes: (base: Revision) =>
        Effect.asVoid(
          checkAttributeSourcesWith(pinned, allowance)(
            { cwd: identity.path, commonDir: identity.commonDir },
            base,
          ),
        ),
      snapshot: (base: Revision) =>
        snapshotProgramWith(start)(home)(identity)(site, base),
      listTree: (tree: Revision) =>
        pinned(identity.path, restoreArgs.listAll(tree)),
      changedPaths: (base: Revision, tree: Revision) =>
        pinned(identity.path, snapshotArgs.changedPaths(base, tree)),
      pathChanges: (from: Revision, to: Revision) =>
        pinned(identity.path, snapshotArgs.pathChanges(from, to)),
      ignoredProtected: () => ignoredProtectedWith(pinned, identity.path),
    }
  }

/**
 * A snapshot from `base` with the handoff's attribute checks around it:
 * the attribute check of the base (plan B11c), the snapshot, then the
 * attribute check of the staged tree, whose own `.gitattributes` are
 * judged before anything uses it (batch review B07). Every refusal and
 * failure keeps its own tag; a snapshot the raw checks refuse fails with
 * its `SnapshotRefused`. The keeper and the restore take snapshots this
 * way (dogfood-8).
 */
export const checkedSnapshot = (git: HandoffGit, base: Revision) =>
  Effect.gen(function* () {
    yield* git.checkAttributes(base)
    const tree = yield* git.snapshot(base)
    yield* git.checkAttributes(tree)
    return tree
  })

/**
 * The HEAD revision of the worktree at `path`: `git rev-parse HEAD` run
 * with `run`, which production pins to the recorded identity (plan B11d),
 * then decoded. A git failure keeps its `GitCommandFailed`, and output
 * that is not one revision is `GitOutputUndecodable`; neither is a
 * judgment (owner ruling on B11c and R01). The startup check
 * (`checkedHead`) and `close --finished` read HEAD this way.
 */
export const headWith = (run: RunGit, path: string) =>
  Effect.flatMap(readOwnerHeadWith(run)(path), (text) =>
    Effect.fromResult(
      Result.mapError(decodeRevParseRevision(text), headUndecodable),
    ),
  )

/** A HEAD read that does not decode as a revision, naming the command. */
const headUndecodable = (issue: { readonly message: string }) =>
  new GitOutputUndecodable({
    args: revParseArgs.ownerHead,
    reason: issue.message,
  })
