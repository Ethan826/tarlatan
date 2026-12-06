// `tl change`'s own git read (dogfood-22 owner ruling 10): the patch of a
// logged change, as the bytes git printed, through the pinned raw runner.
// A builder of its own over `pinnedGitBytesWith`, so the handoff's git
// work and its callers do not change.
import { Effect, Schema } from "effect"
import type { Revision } from "../domain/ids.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { pinnedGitBytesWith } from "../runtime/git-environment.ts"
import type { StartGitBytes } from "../runtime/git-runners.ts"
import { snapshotArgs } from "../runtime/snapshot.ts"

const changePatchUnreadClass = Schema.TaggedError<ChangePatchUnread>()

/**
 * `git diff-tree -r -p --binary --no-renames` for a change's patch could
 * not run or exited non-zero; `reason` says why. The change's tree is
 * already kept on its ref, which stays an orphan; nothing was appended
 * (dogfood-22 owner ruling 10).
 */
export class ChangePatchUnread extends changePatchUnreadClass(
  "ChangePatchUnread",
  { reason: Schema.String },
) {}

/** The git work of `tl change` beyond the handoff's. */
export interface ChangeGit {
  /**
   * The patch from tree `from` to tree `to`, as the exact bytes git printed,
   * binary contents included; any bytes, not only UTF-8.
   */
  readonly patch: (
    from: Revision,
    to: Revision,
  ) => Effect.Effect<Uint8Array, ChangePatchUnread>
}

/** The exit code of a git command that succeeded. */
const successExit = 0

/**
 * `tl change`'s git work over the process call `start`, for the empty
 * `home` every git command runs with, pinned to the session's recorded
 * `identity` (plan B11d).
 */
export const changeGitWith =
  (start: StartGitBytes) =>
  (home: string) =>
  (identity: RecordedGitIdentity): ChangeGit => {
    const run = pinnedGitBytesWith(start)(home)(identity)
    return {
      patch: (from, to) =>
        Effect.flatMap(
          Effect.mapError(
            run(identity.path, snapshotArgs.changePatch(from, to)),
            (failed) => new ChangePatchUnread({ reason: failed.stderr }),
          ),
          (output) =>
            output.exitCode === successExit
              ? Effect.succeed(output.stdout)
              : Effect.fail(new ChangePatchUnread({ reason: output.stderr })),
        ),
    }
  }
