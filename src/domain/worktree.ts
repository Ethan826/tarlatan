// The supervisor worktree (design "Supervisor worktree", owner ruling
// 2026-11-15, owner rulings on B11a 2026-11-17): its branch name, an entry
// of `git worktree list --porcelain -z` as the core sees it, the reading
// of the worktree directory, the conditions of the startup check, and the
// typed failures of creating and identifying the worktree.
import { Record, Schema } from "effect"
import { Revision } from "./ids.ts"
import { GitText } from "./git-text.ts"
export { GitText } from "./git-text.ts"
export {
  WorktreeBranchExists,
  WorktreePathExists,
  WorktreePathNotAbsolute,
  WorktreeRecordInvalid,
  WorktreeNotAsCreated,
  PathUnreadable,
  FileTooLarge,
  GitCommandFailed,
  GitOutputUndecodable,
} from "./worktree-errors.ts"

/**
 * The prefix of the supervisor's branch: `tarlatan/<name>` (design "Branch").
 */
export const supervisorBranchPrefix = "tarlatan/"

/** The prefix git gives a local branch's full ref name. */
export const localBranchRefPrefix = "refs/heads/"

/** The supervisor's branch for a configured `name`: `tarlatan/<name>`. */
export const supervisorBranch = (name: string): string =>
  `${supervisorBranchPrefix}${name}`

/** The full ref name of local branch `branch`: `refs/heads/<branch>`. */
export const localBranchRef = (branch: string): string =>
  `${localBranchRefPrefix}${branch}`

/**
 * A worktree's lock. `reason` is none when the worktree was locked
 * without one (`locked` alone on its porcelain line).
 */
export const WorktreeLock = Schema.Struct({ reason: Schema.Option(GitText) })
/** A worktree's lock; see {@link WorktreeLock}. */
export type WorktreeLock = typeof WorktreeLock.Type

/**
 * One entry of `git worktree list --porcelain -z`. `branch` is the full ref
 * (`refs/heads/...`) and is none when the worktree is detached or bare;
 * `head` is none for a bare entry; `lock` is none when not locked.
 */
export const WorktreeEntry = Schema.Struct({
  path: GitText,
  head: Schema.Option(Revision),
  branch: Schema.Option(GitText),
  detached: Schema.Boolean,
  bare: Schema.Boolean,
  lock: Schema.Option(WorktreeLock),
})
/** One listed worktree; see {@link WorktreeEntry}. */
export type WorktreeEntry = typeof WorktreeEntry.Type

/**
 * What `stat` found at a path, following symlinks (owner ruling on R1 of
 * the B11a review): none when nothing is there (ENOENT or ENOTDIR), and
 * otherwise whether it is a directory, so a file and a directory stay
 * distinct. A permission or other I/O failure is not a reading; Runtime
 * reports it as {@link PathUnreadable}.
 */
export const PathStat = Schema.Option(
  Schema.Struct({ directory: Schema.Boolean }),
)
/** What `stat` found at a path; see {@link PathStat}. */
export type PathStat = typeof PathStat.Type

/** An identity `rev-parse` that exited 0, with the absolute path it printed. */
export class IdentityPrinted extends Schema.TaggedClass<IdentityPrinted>()(
  "IdentityPrinted",
  { path: GitText },
) {}

const identityNoRepositoryClass = Schema.TaggedClass<IdentityNoRepository>()
/**
 * An identity `rev-parse` that exited non-zero reporting that git sees no
 * repository at the path, with its exit code and stderr kept for the
 * report. This is a reading of the directory, which Features judges.
 */
export class IdentityNoRepository extends identityNoRepositoryClass(
  "IdentityNoRepository",
  { exitCode: Schema.Int, stderr: Schema.String },
) {}

/**
 * An identity `rev-parse` that exited non-zero for any other reason, such
 * as an I/O error reading a repository (focused re-review finding 1). git
 * could not complete the read, so nothing about the directory is known:
 * Program reports it as {@link GitCommandFailed} with git's diagnostic,
 * never as a judgment (review item R01).
 */
export class IdentityUnread extends Schema.TaggedClass<IdentityUnread>()(
  "IdentityUnread",
  { exitCode: Schema.Int, stderr: Schema.String },
) {}

/**
 * One identity `rev-parse` that git completed (owner ruling on the R2
 * residue, 2026-11-18): the path it printed, or its report that there is
 * no repository. Whether either identifies the recorded worktree is
 * decided in Features.
 */
export const IdentityRead = Schema.Union([
  IdentityPrinted,
  IdentityNoRepository,
])
/** One identity `rev-parse` that git completed; see {@link IdentityRead}. */
export type IdentityRead = typeof IdentityRead.Type

/** One identity `rev-parse` as Format decoded it: completed, or not. */
export type IdentityRun = IdentityRead | IdentityUnread

/**
 * What the startup check found at the recorded path (owner ruling 5 on
 * B11a, F9, and the ruling on the R2 residue). `stat` is what was there:
 * nothing, a file or a directory. `identity` holds the two identity
 * `rev-parse` results read inside a directory. It is none when the path
 * is not a directory, because the commands are run only inside one.
 */
export const WorktreeDirectory = Schema.Struct({
  stat: PathStat,
  identity: Schema.Option(
    Schema.Struct({ gitDir: IdentityRead, commonDir: IdentityRead }),
  ),
})
/**
 * What the startup check found at the recorded path; see
 * {@link WorktreeDirectory}.
 */
export type WorktreeDirectory = typeof WorktreeDirectory.Type

/**
 * The conditions of the startup check (design "Startup check", owner
 * ruling 5 on B11a): the recorded path is listed, a directory is present
 * there, that directory has the recorded git identity, it is on
 * `refs/heads/<branch>`, and it is locked. A listed registration alone
 * does not show the worktree exists. Values are spelled so they cannot be
 * mistaken for porcelain keys.
 */
export const WorktreeConditions = {
  Listed: "path-listed",
  Present: "directory-present",
  Identity: "git-identity",
  OnBranch: "on-branch",
  Locked: "is-locked",
} as const
/** One condition of the startup check; see {@link WorktreeConditions}. */
export const WorktreeCondition = Schema.Literals(
  Record.values(WorktreeConditions),
)
/** One condition of the startup check. */
export type WorktreeCondition = typeof WorktreeCondition.Type

const worktreeCheckFailedClass = Schema.TaggedError<WorktreeCheckFailed>()
/**
 * The startup check failed: `failed` lists every condition that does not
 * hold, in the order of {@link WorktreeConditions}. When the path is not
 * listed, that is the only condition reported. `run` stops and reports.
 */
export class WorktreeCheckFailed extends worktreeCheckFailedClass(
  "WorktreeCheckFailed",
  {
    path: GitText,
    branch: GitText,
    failed: Schema.NonEmptyArray(WorktreeCondition),
  },
) {}
