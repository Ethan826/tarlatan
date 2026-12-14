// The git reads of `tl account` (dogfood-40b1 rulings 4 and 5): whether
// an object is there (`cat-file -e`), and one link's changes (`diff-tree
// -r -z --raw --no-abbrev -M`), each through the pinned raw runner, pinned
// to the repository's common directory alone, so neither the worktree nor
// its own git directory is read, and a worktree removed since still reads.
// Neither command writes an object or a ref: lazy fetching and replacement
// refs are off for every read (`accountGitEnvironment`). A missing object,
// a failed read and an undecodable read are three distinct reasons (ruling
// 3), never an empty diff. `pathChangesBetween` and its callers are
// unchanged.
import { Array as Arr, Effect, Option } from "effect"
import { UnsupportedReasons } from "../domain/account-vocabularies.ts"
import { LinkReadFailed } from "../domain/account.ts"
import type { Revision } from "../domain/ids.ts"
import type { GitCommandFailed } from "../domain/worktree-errors.ts"
import type { LinkRead } from "../features/account.ts"
import { decodeAccountDiff } from "../format/account-raw-diff.ts"
import type { StrictUtf8 } from "../format/cost-lines.ts"
import { decodeObjectPresence } from "../format/object-presence.ts"
import { pinnedGitBytesWith } from "../runtime/git-environment.ts"
import type { GitBytesOutput, StartGitBytes } from "../runtime/git-runners.ts"

/** The git the account runs: one command's args, its output as bytes. */
export interface AccountGit {
  /** Runs git with `args`; any exit code is output, never a failure. */
  readonly run: (
    args: ReadonlyArray<string>,
  ) => Effect.Effect<GitBytesOutput, GitCommandFailed>
}

/** The exit code of a git command that succeeded. */
const successExit = 0

/**
 * The account's commands: whether object `revision` is there, and the
 * changes from `from` to `to` with both modes, both full ids, renames
 * found, and each path verbatim between NULs.
 */
export const accountArgs = {
  /** `cat-file -e`: exits 0 when the object is there, 1 when it is not. */
  present: (revision: Revision) => ["cat-file", "-e", revision],
  /** The raw changes from `from` to `to`, renames found. */
  changes: (from: Revision, to: Revision) => [
    "diff-tree",
    "-r",
    "-z",
    "--raw",
    "--no-abbrev",
    "-M",
    from,
    to,
  ],
}

/**
 * What every account read adds to the pinned environment, in this one
 * place (review mxmmlu4z-2f4wyc F1, F2): no lazy fetch of a promised
 * object, which in a partial clone would write a pack while `-M` scores a
 * rename, and no replacement ref, which would change what a recorded tree
 * id reads.
 */
export const accountGitEnvironment: Readonly<Record<string, string>> = {
  GIT_NO_LAZY_FETCH: "1",
  GIT_NO_REPLACE_OBJECTS: "1",
}

/** `start` with {@link accountGitEnvironment} added to every command's. */
const accountStart =
  (start: StartGitBytes): StartGitBytes =>
  (invocation) =>
    start({
      ...invocation,
      env: { ...invocation.env, ...accountGitEnvironment },
    })

/**
 * The account's git over the process call `start`, for the empty `home`
 * every git command runs with, in the common directory `commonDir`, which
 * is `GIT_DIR`, `GIT_COMMON_DIR`, `GIT_WORK_TREE` and the directory the
 * command runs in, with {@link accountGitEnvironment} besides.
 */
export const accountGitWith =
  (start: StartGitBytes) =>
  (home: string) =>
  (commonDir: string): AccountGit => {
    const run = pinnedGitBytesWith(accountStart(start))(home)({
      path: commonDir,
      gitDir: commonDir,
      commonDir,
    })
    return { run: (args) => run(commonDir, args) }
  }

/**
 * The read of the link from `from` to `to`, never failing: both objects
 * must be there (`TreeMissing` otherwise), the diff must run and exit 0
 * (`ReadFailed` otherwise, with what git said) and its output must decode
 * with `utf8` (`ReadUndecodable` or `PathNotUtf8` otherwise).
 */
export const linkRead =
  (git: AccountGit, utf8: StrictUtf8) =>
  (from: Revision, to: Revision): Effect.Effect<LinkRead> =>
    Effect.result(
      Effect.gen(function* () {
        yield* requirePresent(git, from)
        yield* requirePresent(git, to)
        const output = yield* succeeded(git, accountArgs.changes(from, to))
        return yield* Effect.fromResult(decodeAccountDiff(utf8)(output))
      }),
    )

/** Fails with `TreeMissing` unless git has `revision`. */
const requirePresent = (git: AccountGit, revision: Revision) =>
  Effect.flatMap(ran(git, accountArgs.present(revision)), (output) =>
    Option.match(decodeObjectPresence(output.exitCode), {
      onNone: () => Effect.fail(readFailed(output.stderr)),
      onSome: (present) =>
        present
          ? Effect.void
          : Effect.fail(
              new LinkReadFailed({
                reason: UnsupportedReasons.TreeMissing,
                detail: `${revision} is not in the repository`,
              }),
            ),
    }),
  )

/** The stdout of a command that exited 0; `ReadFailed` otherwise. */
const succeeded = (git: AccountGit, args: ReadonlyArray<string>) =>
  Effect.flatMap(ran(git, args), (output) =>
    output.exitCode === successExit
      ? Effect.succeed(output.stdout)
      : Effect.fail(readFailed(output.stderr)),
  )

/** A run, a runner that failed being `ReadFailed` with git's args. */
const ran = (git: AccountGit, args: ReadonlyArray<string>) =>
  Effect.mapError(git.run(args), (failed) =>
    readFailed(`git ${Arr.join(failed.args, " ")} failed: ${failed.stderr}`),
  )

/** A read that failed, with what was said. */
const readFailed = (detail: string) =>
  new LinkReadFailed({ reason: UnsupportedReasons.ReadFailed, detail })
