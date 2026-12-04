// What the supervisor worktree held beyond HEAD when a task review began
// (dogfood-17 owner ruling R4, F3; dogfood-18a rulings 1 to 3 and 5). The
// reviewer reads the live worktree, so the review records whether that
// worktree was clean and, when it was not, a digest of its uncommitted
// changes. Each git command runs through the clean runner pinned to the
// worktree's recorded identity, as every other worktree command does, and
// the reading ones with `--no-optional-locks`, so `git status` never
// rewrites the index. `head` is the revision the worktree check returned:
//
// 1. `git status --porcelain=v1 -z --untracked-files=all`: nothing printed
//    is a clean worktree, `WorktreeClean`.
// 2. Otherwise the tracked diff, `git diff --binary --no-renames
//    --no-ext-diff --no-textconv --no-color <head> --`, read through the
//    raw runner and hashed as the bytes git printed, never decoded; then
//    the untracked files, `git ls-files -z --others --exclude-standard`,
//    each read without following a link at its final component: a regular
//    file by its bytes' SHA-256 and its executable bit, a link by its
//    text's SHA-256, anything else by its kind alone, `other`, never read
//    (worktree-entries.ts). An entry that is gone or cannot be read fails
//    with `UncommittedEntryUnreadable`. The result is `WorktreeUncommitted`
//    with the SHA-256 of their manifest (uncommitted-manifest.ts).
// 3. After the last read, `git rev-parse --verify HEAD`: a HEAD other than
//    `head` fails with `WorktreeHeadMoved`.
//
// A git command that exits non-zero fails with `GitCommandFailed`, and an
// untracked list or a HEAD that does not decode with
// `GitOutputUndecodable`: the task review then refuses before it
// publishes anything. Git's paths, in `status` and the untracked list,
// are still decoded as strict UTF-8, so a path that is not UTF-8 refuses
// the review; only the tracked diff is read as bytes.
//
// What the record does not cover (dogfood-18a ruling 6): changes git does
// not report at all (a `skip-worktree` or `assume-unchanged` entry); a
// change `status` reports that the net diff omits, such as a staged change
// edited back to HEAD in the working tree, which is recorded dirty with a
// digest that does not show it; entries git does not list; the kind and
// contents of special entries, each recorded as `other`; and files written
// while they are read. The HEAD check does not see a HEAD moved and moved
// back during the observation, nor an index or file change that leaves
// HEAD as it was, and it covers the observation only: Codex launches
// afterwards, on the live worktree.
import { Effect, Match, Option, Result, String } from "effect"
import type { Revision } from "../domain/ids.ts"
import { type RecordedGitIdentity, Sha256 } from "../domain/session.ts"
import {
  UncommittedEntryUnreadable,
  WorktreeHeadMoved,
} from "../domain/task-review.ts"
import {
  type ReviewedWorktree,
  WorktreeClean,
  WorktreeUncommitted,
} from "../domain/task-review-events.ts"
import { GitCommandFailed, GitOutputUndecodable } from "../domain/worktree.ts"
import { decodePathList } from "../format/path-list.ts"
import { decodeRevParseRevision } from "../format/rev-parse.ts"
import {
  uncommittedManifest,
  type UntrackedEntry,
} from "../format/uncommitted-manifest.ts"
import {
  pinnedGitBytesWith,
  pinnedGitWith,
  type RunGit,
  type RunGitBytes,
  type StartGit,
  type StartGitBytes,
} from "../runtime/git.ts"
import { sha256Of } from "../runtime/state-files.ts"
import type {
  LinkRead,
  ReadWorktreeEntry,
  RegularRead,
  WorktreeEntryReading,
} from "../runtime/worktree-entries.ts"
import { utf8Bytes } from "./client-output.ts"

/**
 * Reads what the worktree with the recorded `identity` holds beyond
 * `head`, the revision its check returned (see the module comment):
 * `WorktreeClean`, or `WorktreeUncommitted` with its changes' digest.
 */
export type ReadUncommitted = (
  identity: RecordedGitIdentity,
  head: Revision,
) => Effect.Effect<
  ReviewedWorktree,
  | GitCommandFailed
  | GitOutputUndecodable
  | UncommittedEntryUnreadable
  | WorktreeHeadMoved
>

/** The worktree's two runners, text and raw, pinned to one identity, and the directory they run in. */
interface PinnedRuns {
  readonly text: RunGit
  readonly bytes: RunGitBytes
  readonly path: string
}

/** Git's global option that keeps a read-only command from taking the index lock or rewriting the index. */
const noOptionalLocks = "--no-optional-locks"

/** The reason of an {@link UncommittedEntryUnreadable} for an entry that was gone when read. */
export const absentReason = "absent"

/** Step 1's command: every change, each untracked file listed by itself. */
export const uncommittedStatusArgs: ReadonlyArray<string> = [
  noOptionalLocks,
  "status",
  "--porcelain=v1",
  "-z",
  "--untracked-files=all",
]

/** Step 2's untracked files, as status counts them: not ignored, each file by itself. */
export const untrackedArgs: ReadonlyArray<string> = [
  noOptionalLocks,
  "ls-files",
  "-z",
  "--others",
  "--exclude-standard",
]

/** Step 3's command: the revision HEAD names now. */
export const headCheckArgs: ReadonlyArray<string> = [
  "rev-parse",
  "--verify",
  "HEAD",
]

/**
 * Step 2's tracked diff against `head`, the revision the worktree check
 * returned, never `HEAD` (dogfood-18a ruling 3): the index's and the
 * working tree's changes together, binary included.
 */
export const trackedDiffArgs = (head: Revision): ReadonlyArray<string> => [
  noOptionalLocks,
  "diff",
  "--binary",
  "--no-renames",
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  head,
  "--",
]

/**
 * The production reader over the process calls `start` and `startBytes`
 * and the entry read `readEntry`, for the empty git `home` every git
 * command runs with (see the module comment).
 */
export const readUncommittedWith =
  (start: StartGit, startBytes: StartGitBytes, readEntry: ReadWorktreeEntry) =>
  (home: string): ReadUncommitted =>
  (identity, head) => {
    const runs = {
      text: pinnedGitWith(start)(home)(identity),
      bytes: pinnedGitBytesWith(startBytes)(home)(identity),
      path: identity.path,
    }
    return Effect.gen(function* () {
      const status = yield* succeeded(
        runs.text,
        runs.path,
        uncommittedStatusArgs,
      )
      const worktree = String.isEmpty(status)
        ? new WorktreeClean()
        : yield* changesOf(runs, readEntry, head)
      yield* headUnmoved(runs, head)
      return worktree
    })
  }

/** Step 2: the digest of the tracked diff's bytes and the untracked entries' manifest. */
const changesOf = (
  runs: PinnedRuns,
  readEntry: ReadWorktreeEntry,
  head: Revision,
) =>
  Effect.gen(function* () {
    const diff = yield* succeeded(runs.bytes, runs.path, trackedDiffArgs(head))
    const listed = yield* succeeded(runs.text, runs.path, untrackedArgs)
    const paths = yield* Effect.fromResult(
      Result.mapError(decodePathList(listed), untrackedUndecodable),
    )
    const untracked = yield* Effect.forEach(
      paths,
      untrackedEntry(readEntry, runs.path),
    )
    const manifest = yield* utf8Bytes(
      uncommittedManifest(sha256Of(diff), untracked),
    )
    return new WorktreeUncommitted({
      changesSha256: Sha256.make(sha256Of(manifest)),
    })
  })

/** Step 3: HEAD read again after the last read; {@link WorktreeHeadMoved} when it is not `recorded`. */
const headUnmoved = (runs: PinnedRuns, recorded: Revision) =>
  Effect.gen(function* () {
    const text = yield* succeeded(runs.text, runs.path, headCheckArgs)
    const now = yield* Effect.fromResult(
      Result.mapError(decodeRevParseRevision(text), headUndecodable),
    )
    if (now !== recorded) return yield* new WorktreeHeadMoved({ recorded, now })
  })

/**
 * The stdout of a git command that exited 0, text or bytes as its runner
 * returns it; `GitCommandFailed` with its exit code and stderr otherwise.
 */
const succeeded = <Stdout>(
  run: (
    cwd: string,
    args: ReadonlyArray<string>,
  ) => Effect.Effect<
    {
      readonly exitCode: number
      readonly stdout: Stdout
      readonly stderr: string
    },
    GitCommandFailed
  >,
  cwd: string,
  args: ReadonlyArray<string>,
) =>
  Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === 0
      ? Effect.succeed(output.stdout)
      : Effect.fail(
          new GitCommandFailed({
            args,
            exitCode: Option.some(output.exitCode),
            stderr: output.stderr,
          }),
        ),
  )

/** An untracked list that does not decode, naming the command. */
const untrackedUndecodable = (issue: { readonly reason: string }) =>
  new GitOutputUndecodable({ args: untrackedArgs, reason: issue.reason })

/** A HEAD read that does not decode as a revision, naming the command and the decoder's message. */
const headUndecodable = (issue: { readonly message: string }) =>
  new GitOutputUndecodable({ args: headCheckArgs, reason: issue.message })

/** One listed path, relative to the worktree at `root`, read and described for the manifest. */
const untrackedEntry =
  (readEntry: ReadWorktreeEntry, root: string) => (path: string) =>
    Effect.map(
      Effect.flatMap(readEntry(`${root}/${path}`), contentOf(path)),
      (content): UntrackedEntry => ({
        path,
        content,
      }),
    )

/**
 * An untracked entry's contents in the manifest (dogfood-18a rulings 2
 * and 5): a regular file by its bytes' SHA-256 and whether its owner may
 * execute it, a link by its text's SHA-256, anything else by its kind,
 * `other`. An entry gone or unreadable is not recorded: the review fails
 * with {@link UncommittedEntryUnreadable}, `absent` or the reader's reason.
 */
const contentOf =
  (path: string) =>
  (
    reading: WorktreeEntryReading,
  ): Effect.Effect<string, UncommittedEntryUnreadable> =>
    Match.valueTags(reading, {
      RegularRead: (regular) => Effect.succeed(regularContent(regular)),
      LinkRead: (link) => Effect.succeed(linkContent(link)),
      OtherRead: () => Effect.succeed("other"),
      EntryAbsent: () =>
        Effect.fail(
          new UncommittedEntryUnreadable({ path, reason: absentReason }),
        ),
      EntryUnreadable: (unreadable) =>
        Effect.fail(
          new UncommittedEntryUnreadable({ path, reason: unreadable.reason }),
        ),
    })

/** A regular file's description: its mode, plain or executable, and its bytes' SHA-256. */
const regularContent = (regular: RegularRead) =>
  `file ${regular.executable ? "executable" : "plain"} ${sha256Of(regular.bytes)}`

/** A link's description: its text's SHA-256; the target is never read. */
const linkContent = (link: LinkRead) => `link ${sha256Of(link.text)}`
