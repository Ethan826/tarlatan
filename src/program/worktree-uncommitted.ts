// What the supervisor worktree held beyond HEAD when a task review began
// (dogfood-17 owner ruling R4, F3). The reviewer reads the live worktree,
// so the review records whether that worktree was clean and, when it was
// not, a digest of its uncommitted changes. Each git command runs through
// the clean runner pinned to the worktree's recorded identity, as every
// other worktree command does, with `--no-optional-locks`, so `git
// status` never rewrites the index:
//
// 1. `git status --porcelain=v1 -z --untracked-files=all`: nothing printed
//    is a clean worktree, `WorktreeClean`, and nothing more runs.
// 2. Otherwise the tracked diff, `git diff --binary --no-renames
//    --no-ext-diff --no-textconv --no-color HEAD --`, and the untracked
//    files, `git ls-files -z --others --exclude-standard`, each read
//    without following a link at its final component: a regular file by
//    its bytes' SHA-256 and its executable bit, a link by its text's
//    SHA-256, anything else by its kind alone (worktree-entries.ts).
// 3. `WorktreeUncommitted` with the SHA-256 of their manifest
//    (uncommitted-manifest.ts).
//
// A git command that exits non-zero fails with `GitCommandFailed`, an
// untracked list that does not decode with `GitOutputUndecodable`, and a
// diff that is not UTF-8 with git's `GitCommandFailed` (git.ts): the task
// review then refuses before it publishes anything.
import { Effect, Match, Option, Result, String } from "effect"
import { type RecordedGitIdentity, Sha256 } from "../domain/session.ts"
import { type ReviewedWorktree, WorktreeClean, WorktreeUncommitted } from "../domain/task-review-events.ts"
import { GitCommandFailed, GitOutputUndecodable } from "../domain/worktree.ts"
import { decodePathList } from "../format/path-list.ts"
import { uncommittedManifest, type UntrackedEntry } from "../format/uncommitted-manifest.ts"
import { pinnedGitWith, type RunGit, type StartGit } from "../runtime/git.ts"
import { sha256Of } from "../runtime/state-files.ts"
import type { ReadWorktreeEntry, WorktreeEntryReading } from "../runtime/worktree-entries.ts"
import { utf8Bytes } from "./client-output.ts"

/**
 * Reads what the worktree with the recorded `identity` holds beyond HEAD
 * (see the module comment): `WorktreeClean`, or `WorktreeUncommitted`
 * with its changes' digest.
 */
export type ReadUncommitted = (
  identity: RecordedGitIdentity,
) => Effect.Effect<ReviewedWorktree, GitCommandFailed | GitOutputUndecodable>

/** Git's global option that keeps a read-only command from taking the index lock or rewriting the index. */
const noOptionalLocks = "--no-optional-locks"

/** Step 1's command: every change, each untracked file listed by itself. */
export const uncommittedStatusArgs: ReadonlyArray<string> = [
  noOptionalLocks, "status", "--porcelain=v1", "-z", "--untracked-files=all",
]

/** Step 2's tracked diff against HEAD, the index's and the working tree's changes together, binary included. */
export const trackedDiffArgs: ReadonlyArray<string> = [
  noOptionalLocks, "diff", "--binary", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", "HEAD", "--",
]

/** Step 2's untracked files, as status counts them: not ignored, each file by itself. */
export const untrackedArgs: ReadonlyArray<string> = [noOptionalLocks, "ls-files", "-z", "--others", "--exclude-standard"]

/**
 * The production reader over the process call `start` and the entry read
 * `readEntry`, for the empty git `home` every git command runs with
 * (see the module comment).
 */
export const readUncommittedWith =
  (start: StartGit, readEntry: ReadWorktreeEntry) =>
  (home: string): ReadUncommitted =>
  (identity) => {
    const run = pinnedGitWith(start)(home)(identity)
    return Effect.gen(function* () {
      const status = yield* succeeded(run, identity.path, uncommittedStatusArgs)
      if (String.isEmpty(status)) return new WorktreeClean()
      const diff = yield* succeeded(run, identity.path, trackedDiffArgs)
      const listed = yield* succeeded(run, identity.path, untrackedArgs)
      const paths = yield* Effect.fromResult(Result.mapError(decodePathList(listed), untrackedUndecodable))
      const untracked = yield* Effect.forEach(paths, (path) =>
        Effect.map(readEntry(`${identity.path}/${path}`), (reading): UntrackedEntry => ({
          path,
          content: contentOf(reading),
        })),
      )
      const manifest = yield* utf8Bytes(uncommittedManifest(diff, untracked))
      return new WorktreeUncommitted({ changesSha256: Sha256.make(sha256Of(manifest)) })
    })
  }

/** The stdout of a git command that exited 0; `GitCommandFailed` with its exit code and stderr otherwise. */
const succeeded = (run: RunGit, cwd: string, args: ReadonlyArray<string>) =>
  Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === 0
      ? Effect.succeed(output.stdout)
      : Effect.fail(new GitCommandFailed({ args, exitCode: Option.some(output.exitCode), stderr: output.stderr })),
  )

/** An untracked list that does not decode, naming the command. */
const untrackedUndecodable = (issue: { readonly reason: string }) =>
  new GitOutputUndecodable({ args: untrackedArgs, reason: issue.reason })

/**
 * An untracked entry's contents in the manifest: a regular file by its
 * bytes' SHA-256 and whether its owner may execute it, a link by its
 * text's SHA-256, anything else by its kind, and an entry that could not
 * be read by its failure, which the reviewer could not read either.
 */
const contentOf = (reading: WorktreeEntryReading): string =>
  Match.valueTags(reading, {
    RegularRead: (regular) => `file ${regular.executable ? "executable" : "plain"} ${sha256Of(regular.bytes)}`,
    LinkRead: (link) => `link ${sha256Of(link.text)}`,
    OtherRead: () => "other",
    EntryAbsent: () => "absent",
    EntryUnreadable: (unreadable) => `unreadable ${unreadable.reason}`,
  })
