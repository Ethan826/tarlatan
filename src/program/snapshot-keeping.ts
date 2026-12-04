// Keeping a tree on a ref: the commit made under the fixed identity and the
// ref created with its old value required absent.
import { Effect } from "effect"
import type { Revision } from "../domain/ids.ts"
import { keptCommitMessage, keptRefName } from "../domain/kept-snapshots.ts"
import {
  type ExcludeUnreadable,
  KeptRefFailed,
  KeptRefNameRefused,
} from "../domain/kept-ref-errors.ts"
import { type KeptPoint } from "../domain/kept-points.ts"
import { SnapshotKept } from "../domain/retry-events.ts"
import {
  type RecordedGitIdentity,
  type SessionId,
  Sha256,
} from "../domain/session.ts"
import type { GitCommandFailed } from "../domain/worktree-errors.ts"
import { decodeRevParseRevision } from "../format/rev-parse.ts"
import { type RunGit } from "../runtime/git-runners.ts"
import { readExcludeDigest } from "../runtime/snapshot-refs.ts"
import { keptRefArgs } from "../runtime/kept-ref-args.ts"
import { successExit } from "./snapshot-steps.ts"
import { refFailed, succeeded } from "./snapshot-ref-reads.ts"

/**
 * What to keep: the session, the point, and the base a kept commit's parent is.
 */
export interface KeepRequest {
  readonly sessionId: SessionId
  readonly point: KeptPoint
  /**
   * The kept commit's parent: the session's base revision, or at open the HEAD
   * it opens on.
   */
  readonly base: Revision
}

/**
 * Why a tree was not kept: an id unsafe in a ref name (a refusal), a
 * failed or undecodable `commit-tree` or `update-ref`, an existing ref
 * among the causes, an unreadable `info/exclude`, or git not starting
 * (failures).
 */
export type KeepFailure =
  KeptRefNameRefused | KeptRefFailed | ExcludeUnreadable | GitCommandFailed

/**
 * The exit code of `git symbolic-ref --quiet` for a ref that is not symbolic,
 * or absent.
 */
export const notSymbolicExit = 1

/**
 * Keeps `tree`: names the ref (refused when an id is unsafe), requires it
 * not to be a symbolic ref, reads the digest of `info/exclude`, makes the
 * commit, then creates the ref itself with the old value required absent.
 */
export const keepWith =
  (run: RunGit, identity: RecordedGitIdentity) =>
  (
    tree: Revision,
    request: KeepRequest,
  ): Effect.Effect<SnapshotKept, KeepFailure> =>
    Effect.gen(function* () {
      const { sessionId, point } = request
      const ref = yield* Effect.fromOption(keptRefName(sessionId, point)).pipe(
        Effect.mapError(() => new KeptRefNameRefused({ sessionId, point })),
      )
      yield* notSymbolic(run, identity.path, ref)
      const excludeDigest = Sha256.make(
        yield* readExcludeDigest(identity.commonDir),
      )
      const commit = yield* madeCommit(
        run,
        identity.path,
        keptRefArgs.commitTree(
          tree,
          request.base,
          keptCommitMessage(sessionId, point),
        ),
      )
      yield* succeeded(run, identity.path, keptRefArgs.createRef(ref, commit))
      return new SnapshotKept({ sessionId, point, tree, ref, excludeDigest })
    })

/**
 * Runs `commit-tree` with `commitArgs` and decodes the commit it printed;
 * an output that is not one object id is `KeptRefFailed`.
 */
const madeCommit = (
  run: RunGit,
  cwd: string,
  commitArgs: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const made = yield* succeeded(run, cwd, commitArgs)
    return yield* Effect.mapError(
      Effect.fromResult(decodeRevParseRevision(made.stdout)),
      (issue) =>
        new KeptRefFailed({
          args: commitArgs,
          exitCode: made.exitCode,
          detail: issue.message,
        }),
    )
  })

/**
 * Requires `ref` not to be a symbolic ref (review F2): a symbolic ref,
 * dangling or not, is `KeptRefFailed` naming its target, as an existing
 * ref is; any other exit but "not symbolic" is `KeptRefFailed` with git's
 * stderr.
 */
const notSymbolic = (run: RunGit, cwd: string, ref: string) => {
  const args = keptRefArgs.symbolicTarget(ref)
  return Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === notSymbolicExit
      ? Effect.void
      : Effect.fail(
          refFailed(
            args,
            output,
            output.exitCode === successExit
              ? `${ref} is a symbolic ref to ${output.stdout}`
              : output.stderr,
          ),
        ),
  )
}
