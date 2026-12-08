// The export of a check's tree (shared session record design, section 4;
// dogfood-26 ruling 4): `git read-tree <tree>` into a fresh temporary
// index, then `git checkout-index -a --prefix=<dir>/`, both through the
// snapshot runner, which points `GIT_INDEX_FILE` at that index
// (git-environment.ts), so the worktree's own index is never read or
// written and no ref moves. The export holds the tree's files and no git
// directory; an ignored file in the worktree is not in the tree, so not in
// the export. The temporary index's directory is removed however it ends.
import { Effect } from "effect"
import type { RecordedGitIdentity } from "../domain/session.ts"
import type { Revision } from "../domain/ids.ts"
import { snapshotGitWith } from "../runtime/git-environment.ts"
import type { GitOutput, StartGit } from "../runtime/git-runners.ts"
import { withTemporaryIndex } from "../runtime/snapshot.ts"
import { CheckExportFailed, type ExportTree } from "./check-context.ts"

/**
 * The export of a tree with git's HOME `home` and temporary indexes in
 * `stateDir`, over the process call `start`. Fails with
 * {@link CheckExportFailed} when the index cannot be made, git cannot run,
 * or either command exits other than 0, naming git's stderr.
 */
export const exportTreeWith =
  (start: StartGit) =>
  (home: string, stateDir: string): ExportTree =>
  (identity, tree, prefix) =>
    Effect.catchTags(
      withTemporaryIndex(stateDir, (indexFile) =>
        exported(start, home, identity, indexFile, { tree, prefix }),
      ),
      {
        SnapshotIndexFailed: (failed) => exportFailed(failed.reason),
        GitCommandFailed: (failed) => exportFailed(failed.stderr),
      },
    )

/** What one export writes: the tree, and the prefix it goes under. */
interface ExportTarget {
  readonly tree: Revision
  readonly prefix: string
}

/** The two git commands over the temporary index `indexFile`. */
const exported = (
  start: StartGit,
  home: string,
  identity: RecordedGitIdentity,
  indexFile: string,
  target: ExportTarget,
) => {
  const git = snapshotGitWith(start)(home)(identity)(indexFile)
  return Effect.andThen(
    Effect.flatMap(git(identity.path, ["read-tree", target.tree]), exitedZero),
    Effect.flatMap(
      git(identity.path, ["checkout-index", "-a", `--prefix=${target.prefix}`]),
      exitedZero,
    ),
  )
}

/** A command that exited 0, or the failure naming its stderr. */
const exitedZero = (output: GitOutput) =>
  output.exitCode === 0
    ? Effect.void
    : Effect.fail(
        new CheckExportFailed({
          reason: `git exited ${String(output.exitCode)}: ${output.stderr}`,
        }),
      )

/** An export failure for `reason`. */
const exportFailed = (reason: string) =>
  Effect.fail(new CheckExportFailed({ reason }))
