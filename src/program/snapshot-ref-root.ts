// Whether git's ref root is the recorded common directory, and whether any
// ref's directory lies below a symbolic link: the checks before any deletion.
import { Array as Arr, Effect, Option } from "effect"
import { type RecordedGitIdentity } from "../domain/session.ts"
import {
  guardedDirectoriesOf,
  isLinkedGitDirOf,
  linkedCommonDirText,
  namesAsWritten,
  reflogDirectoriesOf,
  worktreesDirectory,
} from "../features/kept-ref-paths.ts"
import { decodeCommonDirFile } from "../format/commondir-file.ts"
import { decodeRevParsePath } from "../format/rev-parse.ts"
import { type RunGit } from "../runtime/git-runners.ts"
import {
  allPlainDirectories,
  anySymbolicLink,
  readCommonDirFile,
} from "../runtime/snapshot-refs.ts"
import { keptRefArgs } from "../runtime/kept-ref-args.ts"
import { refFailed, succeeded } from "./snapshot-ref-reads.ts"

/**
 * Whether the ref root git uses is the recorded common directory (review
 * F4A and F5A, coordinator rulings R1 and R2). Git's own path resolution
 * is never emulated: what git reports for `rev-parse --git-common-dir`
 * under the pinned environment must name the recorded common directory as
 * written ({@link namesAsWritten}), and so must the worktree's
 * `commondir` file (`commonDirFileNamesRecorded`), or its git
 * directory when it has none. Git 2.50.1 takes the files backend's ref
 * root from that file despite `GIT_COMMON_DIR`, and `rev-parse` reports
 * the pinned value, so the file is read too. Anything that cannot be read
 * or decoded, an empty file among them, is no match, so the close deletes
 * nothing rather than guess.
 */
export const atRecordedRefRoot = (run: RunGit, identity: RecordedGitIdentity) =>
  Effect.match(
    Effect.gen(function* () {
      const args = keptRefArgs.commonDir
      const output = yield* succeeded(run, identity.path, args)
      const reported = yield* Effect.mapError(
        Effect.fromResult(decodeRevParsePath(output.stdout)),
        (issue) => refFailed(args, output, issue.message),
      )
      if (!namesAsWritten(identity.commonDir, reported)) return false
      return yield* Option.match(yield* readCommonDirFile(identity.gitDir), {
        onNone: () =>
          Effect.succeed(namesAsWritten(identity.commonDir, identity.gitDir)),
        onSome: (text) =>
          Option.match(decodeCommonDirFile(text), {
            onNone: () => Effect.succeed(false),
            onSome: (written) => commonDirFileNamesRecorded(identity, written),
          }),
      })
    }),
    { onFailure: () => false, onSuccess: (same) => same },
  )

/**
 * Whether the loose location or the reflog of any of `refs` lies below a
 * symbolic link: from the refs directory itself down to each ref's own
 * directory (review F3A, F4A), and from the logs directory itself down to
 * each ref's reflog's directory (review F5D); a directory that cannot be
 * read counts as one, so the close refuses rather than guess.
 */
export const throughSymbolicLink = (
  commonDir: string,
  refs: ReadonlyArray<string>,
) =>
  Effect.match(
    anySymbolicLink(
      commonDir,
      Arr.appendAll(guardedDirectoriesOf(refs), reflogDirectoriesOf(refs)),
    ),
    {
      onFailure: () => true,
      onSuccess: (linked) => linked,
    },
  )

/**
 * Whether the path `written` in the worktree's `commondir` file names the
 * recorded common directory (review F5A, coordinator ruling R2): as
 * written ({@link namesAsWritten}), with no `.` or `..` segment; or, as
 * the only relative form accepted, the `../..` that `git worktree add`
 * writes, when the git directory is `<commonDir>/worktrees/<name>` as
 * written ({@link isLinkedGitDirOf}) and `lstat` finds both `worktrees`
 * and the git directory to be directories, not symbolic links. Git
 * resolves each link before the next `..`, so with no link on the two
 * steps up, `../..` leads to the directory the recorded path names;
 * refusing it would refuse every linked worktree. No other relative text
 * is accepted.
 */
const commonDirFileNamesRecorded = (
  identity: RecordedGitIdentity,
  written: string,
) =>
  written === linkedCommonDirText
    ? isLinkedGitDirOf(identity.commonDir, identity.gitDir)
      ? allPlainDirectories([
          `${identity.commonDir}/${worktreesDirectory}`,
          identity.gitDir,
        ])
      : Effect.succeed(false)
    : Effect.succeed(namesAsWritten(identity.commonDir, written))
