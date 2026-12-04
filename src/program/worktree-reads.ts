// The decoded reads of the supervisor worktree: each raw git output decoded
// or refused with the command named, and the directory's identity runs.
import { Effect, Match, Option, Result } from "effect"
import type { Revision } from "../domain/ids.ts"
import type { IdentityRead, WorktreeDirectory } from "../domain/worktree.ts"
import {
  GitCommandFailed,
  GitOutputUndecodable,
} from "../domain/worktree-errors.ts"
import {
  decodeIdentityRun,
  decodeRevParsePath,
  decodeRevParseRevision,
} from "../format/rev-parse.ts"
import { type GitOutput, type RunGit } from "../runtime/git-runners.ts"
import {
  readOwnerCommonDirWith,
  readOwnerHeadWith,
  revParseArgs,
} from "../runtime/worktree.ts"
import { type DirectoryReading } from "../runtime/worktree-directory.ts"

/** A decoder of one command's output, as Format provides them. */
export type OutputDecoder<Value> = (
  text: string,
) => Result.Result<Value, { readonly message: string }>

/** The start revision, or the owner's `rev-parse HEAD` read and decoded. */
export const baseOf = (
  run: RunGit,
  ownerCheckout: string,
  start: Option.Option<Revision>,
) =>
  Option.match(start, {
    onSome: (revision) => Effect.succeed(revision),
    onNone: () => ownerHead(run, ownerCheckout),
  })

/**
 * The owner's common git directory (Runtime), decoded as an absolute path
 * (Format).
 */
export const ownerCommonDir = (run: RunGit, ownerCheckout: string) =>
  Effect.flatMap(readOwnerCommonDirWith(run)(ownerCheckout), (text) =>
    decoded(decodeRevParsePath, text, revParseArgs.commonDir),
  )

/** One raw read decoded, or the typed failure naming its command. */
export const decoded = <Value>(
  decode: OutputDecoder<Value>,
  text: string,
  args: ReadonlyArray<string>,
) => Effect.fromResult(Result.mapError(decode(text), undecodable(args)))

/** The two identity reads decoded as absolute paths. */
export const identityOf = (raw: {
  readonly gitDir: string
  readonly commonDir: string
}) =>
  Effect.all({
    gitDir: decoded(decodeRevParsePath, raw.gitDir, revParseArgs.gitDir),
    commonDir: decoded(
      decodeRevParsePath,
      raw.commonDir,
      revParseArgs.commonDir,
    ),
  })

/**
 * The raw directory reading with its identity runs decoded, `stat` passed
 * through.
 */
export const directoryOf = (reading: DirectoryReading) =>
  Effect.map(
    Effect.transposeOption(Option.map(reading.identity, identityRunsOf)),
    (identity): WorktreeDirectory => ({ stat: reading.stat, identity }),
  )

/** Output a decoder refused, as a typed failure naming the command. */
export const undecodable =
  (args: ReadonlyArray<string>) => (issue: { readonly message: string }) =>
    new GitOutputUndecodable({ args, reason: issue.message })

/**
 * `git rev-parse HEAD` in the owner's checkout (Runtime), decoded as a revision
 * (Format).
 */
const ownerHead = (run: RunGit, ownerCheckout: string) =>
  Effect.flatMap(readOwnerHeadWith(run)(ownerCheckout), (text) =>
    decoded(decodeRevParseRevision, text, revParseArgs.ownerHead),
  )

/** The two identity runs decoded (Format) for Features to judge. */
const identityRunsOf = (runs: {
  readonly gitDir: GitOutput
  readonly commonDir: GitOutput
}) =>
  Effect.all({
    gitDir: completedRead(runs.gitDir, revParseArgs.gitDir),
    commonDir: completedRead(runs.commonDir, revParseArgs.commonDir),
  })

/**
 * One identity run decoded, and lifted only when git completed it: a run
 * git could not complete fails with `GitCommandFailed`, git's exit code
 * and diagnostic kept, and is never judged (focused re-review finding 1).
 */
const completedRead = (run: GitOutput, args: ReadonlyArray<string>) =>
  Effect.flatMap(
    Effect.fromResult(
      Result.mapError(decodeIdentityRun(run), undecodable(args)),
    ),
    (read): Effect.Effect<IdentityRead, GitCommandFailed> =>
      Match.valueTags(read, {
        IdentityPrinted: Effect.succeed,
        IdentityNoRepository: Effect.succeed,
        IdentityUnread: (unread) =>
          Effect.fail(
            new GitCommandFailed({
              args,
              exitCode: Option.some(unread.exitCode),
              stderr: unread.stderr,
            }),
          ),
      }),
  )
