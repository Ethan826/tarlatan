// Snapshots kept by ref (v0.2.0 design, "What is kept"; dogfood-8 owner
// rulings 3, 5 and 8). The keeper is one injected capability in
// `SessionCapabilities`: production wires the real one, built here over
// the process call, git's HOME, the state directory and the target's
// attribute allowance; a test may pass a fake that records each call.
// Every git command runs through the runner pinned to the session's
// recorded identity. Keeping a tree is `commit-tree <tree> -p <base>`
// under a fixed identity, then `update-ref --no-deref <ref> <commit>
// <zero>`, so the ref must not exist, not even as a symbolic ref (claim
// C7; review F2), always before the log batch that records
// it: a crash between the two leaves an orphan ref, which status lists.
// A listing is complete or says it is not (review 3 F3): on the files
// backend the loose ref files find what `for-each-ref` skips; on any
// other ref storage, such as `reftable`, git documents no listing of a
// ref that resolves to no object, so the listing is marked incomplete
// with the reason, a dangling symbolic ref may remain after a finished
// close, and status reports the listing as incomplete. Git's answer on
// the ref format counts only when it names a known format; a git that
// echoes the option instead, as 2.43 does, leaves the answer to the
// repository's own config (review F3C). `for-each-ref` is asked only for
// each ref's name and object id, fields that do not need the object; each
// ref's object is then looked up on its own, so a ref git names whose
// object is missing is unresolved, keeps the listed id that its deletion
// checks (dogfood-8a4 F1), and the listing goes on, where asking for
// `%(tree)` would fail the whole listing (dogfood-8a3 ruling 1). A
// commit's tree is the id the commit records, read without the tree
// object (dogfood-8a4 F2). A loose ref `for-each-ref` omits
// is resolved as that exact ref, never expanded, before it is called
// unresolved (review F3B, F4B); one whose object is missing is unresolved
// and the listing goes on (review F5B), and one that resolves through an
// annotated tag is listed with its commit's tree (review F5C). No ref is
// deleted through a symbolic link, from the refs or the logs directory
// down, or outside the session's prefix, nor at all unless git's ref root
// is the recorded common directory as written (review F3A, F4A, F5A, F5D).
import { Array as Arr, Effect, Match, Option } from "effect"
import type { AttributeAllowance } from "../domain/attributes.ts"
import type { Revision } from "../domain/ids.ts"
import {
  type ExcludeUnreadable,
  type KeptPoint,
  type KeptRefEntry,
  type KeptRefListing,
  KeptRefFailed,
  KeptRefNameRefused,
  keptCommitMessage,
  keptRefName,
  keptRefRoot,
  type ListedRef,
  type LooseRefsUnreadable,
  type NamedRef,
  sessionRefPrefix,
} from "../domain/kept-snapshots.ts"
import { SnapshotKept } from "../domain/session-events.ts"
import {
  type RecordedGitIdentity,
  type SessionId,
  Sha256,
} from "../domain/session.ts"
import type { GitCommandFailed } from "../domain/worktree.ts"
import {
  entryOfNamed,
  guardedDirectoriesOf,
  isLinkedGitDirOf,
  liesUnder,
  linkedCommonDirText,
  listingGap,
  namesAsWritten,
  reflogDirectoriesOf,
  resolvedLooseRef,
  unlistedLooseNames,
  withUnresolvedRefs,
  worktreesDirectory,
} from "../features/kept-refs.ts"
import { decodeCommonDirFile } from "../format/commondir-file.ts"
import { decodeConfigValue } from "../format/config-value.ts"
import { decodeObjectPresence } from "../format/object-presence.ts"
import { decodeRefFormat } from "../format/ref-format.ts"
import { decodeRefListing } from "../format/ref-listing.ts"
import {
  decodeRevParsePath,
  decodeRevParseRevision,
} from "../format/rev-parse.ts"
import {
  type GitOutput,
  pinnedGitWith,
  type RunGit,
  type StartGit,
} from "../runtime/git.ts"
import {
  allPlainDirectories,
  anySymbolicLink,
  keptRefArgs,
  readCommonDirFile,
  readExcludeDigest,
  readLooseRefNames,
} from "../runtime/snapshot-refs.ts"
import { checkedSnapshot, handoffGitWith } from "./handoff-git.ts"
import type { HandoffGitFailure } from "./session-context.ts"
import { successExit } from "./snapshot-steps.ts"

/** What to keep: the session, the point, and the base a kept commit's parent is. */
export interface KeepRequest {
  readonly sessionId: SessionId
  readonly point: KeptPoint
  /** The kept commit's parent: the session's base revision, or at open the HEAD it opens on. */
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

/** Why a snapshot was not taken and kept: the attribute checks, the snapshot itself, or the keeping. */
export type TakeAndKeepFailure = HandoffGitFailure | KeepFailure

/** The keeper's work in one recorded worktree. */
export interface SnapshotKeeper {
  /**
   * Takes a snapshot from `request.base` the way the handoff does (the
   * attribute check of the base, the snapshot, the attribute check of the
   * staged tree) and keeps it. A snapshot the raw checks refuse fails with
   * its `SnapshotRefused`; nothing is kept then.
   */
  readonly takeAndKeep: (
    request: KeepRequest,
  ) => Effect.Effect<SnapshotKept, TakeAndKeepFailure>
  /** Keeps `tree`, already taken, on the request's ref. */
  readonly keep: (
    tree: Revision,
    request: KeepRequest,
  ) => Effect.Effect<SnapshotKept, KeepFailure>
  /**
   * Deletes every ref under `refs/tarlatan/<sessionId>/` that the listing
   * finds, each with `update-ref --no-deref -d <ref> <oid>`, a ref git
   * listed whose object is missing with its listed id (dogfood-8a4 F1), or
   * with no old value for an unresolved ref such as a dangling symbolic ref (review 2
   * F2) and for any symbolic ref, so an alias left dangling by the deletion
   * of the ref it names is still deleted (review 3 F3 re-review), and
   * returns the refs still there: those whose deletion failed, or
   * the session's prefix when the listing failed. Never fails. A listing
   * that is only incomplete is no failure (review 3 F3): in a repository
   * whose ref storage is not files, such as `reftable`, a dangling
   * symbolic ref may remain, unreported here, and status reports the
   * listing as incomplete with the reason. No ref is deleted unless the
   * ref root git uses is the recorded common directory; every listed ref,
   * or the prefix when none is listed, is then returned (review F4A). On
   * the files backend no ref is deleted when a directory from `refs` down
   * to a listed ref, or from `logs` down to its reflog, is a symbolic
   * link; every listed ref is then returned (review F3A, F4A, F5D).
   */
  readonly removeSessionRefs: (
    sessionId: SessionId,
  ) => Effect.Effect<ReadonlyArray<string>>
}

/** Every ref under `refs/tarlatan/` could not be listed; `reason` says why. */
export interface KeptRefsUnlisted {
  readonly reason: string
}

/**
 * Lists every ref under `refs/tarlatan/` in a recorded worktree's
 * repository, each with its commit's tree, and every ref there that git
 * cannot resolve, a dangling symbolic ref (review 2 F2) or a ref whose
 * object is missing (dogfood-8a3 ruling 1) among them:
 * the read-only listing status shows (dogfood-8 owner ruling 6). The
 * listing says when it may be incomplete and why: in a repository whose
 * ref storage is not files, a dangling symbolic ref may be missing
 * (review 3 F3). Fails with the reason when git cannot run, its output
 * does not decode, or the loose refs cannot be read.
 */
export type ListKeptRefs = (
  identity: RecordedGitIdentity,
) => Effect.Effect<KeptRefListing, KeptRefsUnlisted>

/**
 * The production keeper over the process call `start`, judging the root
 * `.gitattributes` under `allowance`, for git's HOME `home` and the state
 * directory `stateDir` that holds the snapshot's temporary index.
 */
export const snapshotKeeperWith =
  (start: StartGit, allowance: AttributeAllowance) =>
  (home: string, stateDir: string) =>
  (identity: RecordedGitIdentity): SnapshotKeeper => {
    const run = pinnedGitWith(start)(home)(identity)
    const git = handoffGitWith(start, allowance)(home, stateDir)(identity)
    const keep = keepWith(run, identity)
    return {
      takeAndKeep: (request) =>
        Effect.flatMap(checkedSnapshot(git, request.base), (tree) =>
          keep(tree, request),
        ),
      keep,
      removeSessionRefs: (sessionId) => removedWith(run, identity, sessionId),
    }
  }

/** The production listing over `start`, for git's HOME `home`; see {@link ListKeptRefs}. */
export const listKeptRefsWith =
  (start: StartGit) =>
  (home: string): ListKeptRefs =>
  (identity) =>
    Effect.mapError(
      listedWith(pinnedGitWith(start)(home)(identity), identity, keptRefRoot),
      (failure) => ({
        reason: unlistedReason(failure),
      }),
    )

/**
 * Keeps `tree`: names the ref (refused when an id is unsafe), requires it
 * not to be a symbolic ref, reads the digest of `info/exclude`, makes the
 * commit, then creates the ref itself with the old value required absent.
 */
const keepWith =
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
      const commitArgs = keptRefArgs.commitTree(
        tree,
        request.base,
        keptCommitMessage(sessionId, point),
      )
      const made = yield* succeeded(run, identity.path, commitArgs)
      const commit = yield* Effect.mapError(
        Effect.fromResult(decodeRevParseRevision(made.stdout)),
        (issue) =>
          new KeptRefFailed({
            args: commitArgs,
            exitCode: made.exitCode,
            detail: issue.message,
          }),
      )
      yield* succeeded(run, identity.path, keptRefArgs.createRef(ref, commit))
      return new SnapshotKept({ sessionId, point, tree, ref, excludeDigest })
    })

/** The exit code of `git symbolic-ref --quiet` for a ref that is not symbolic, or absent. */
const notSymbolicExit = 1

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

/** Runs one command and requires exit 0; any other exit is `KeptRefFailed` with git's stderr. */
const succeeded = (run: RunGit, cwd: string, args: ReadonlyArray<string>) =>
  Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === successExit
      ? Effect.succeed(output)
      : Effect.fail(refFailed(args, output, output.stderr)),
  )

/** A ref command that did not do its work. */
const refFailed = (
  args: ReadonlyArray<string>,
  output: GitOutput,
  detail: string,
) => new KeptRefFailed({ args, exitCode: output.exitCode, detail })

/**
 * The refs under `prefix`; see {@link listingWith}, whose listing this is.
 */
const listedWith = (
  run: RunGit,
  identity: RecordedGitIdentity,
  prefix: string,
) => Effect.map(listingWith(run, identity, prefix), (read) => read.listing)

/** A listing and whether the repository keeps its refs on the files backend, where refs are loose files. */
interface ListingRead {
  readonly listing: KeptRefListing
  readonly onFiles: boolean
}

/**
 * The refs under `prefix`, complete or marked incomplete with the reason
 * (review 3 F3), and whether the repository is on the files backend: the
 * ref format git uses is read first; on the files backend the loose names
 * are read, then git's listing of names and object ids is decoded, each
 * named ref resolved on its own ({@link lookedUpEntry}: unresolved when its
 * object is missing, dogfood-8a3 ruling 1), and joined with every loose ref it
 * skipped that is a valid ref name (review 3 F4). Each such ref is first
 * resolved as that exact ref (review F3B, F4B): one that resolves is listed with its
 * object and, for a commit, its tree, such as a symbolic ref stored as a
 * symbolic link whose target `for-each-ref` reads from the wrong
 * directory; the rest are `UnresolvedRef` (review 2 F2). On any other
 * backend no loose file is read and the listing carries
 * {@link listingGap}'s reason. The loose names are read before git's
 * listing, so a ref written between the two reads is listed by git and
 * never shown as unresolved. A failed run or an undecodable output is
 * `KeptRefFailed`, git not starting keeps its `GitCommandFailed`, and
 * loose refs that cannot be read are `LooseRefsUnreadable`.
 */
const listingWith = (
  run: RunGit,
  identity: RecordedGitIdentity,
  prefix: string,
) =>
  Effect.gen(function* () {
    const incomplete = listingGap(yield* refFormatOf(run, identity))
    const onFiles = Option.isNone(incomplete)
    const loose = onFiles
      ? yield* readLooseRefNames(identity.commonDir, prefix)
      : []
    const args = keptRefArgs.listRefs(prefix)
    const output = yield* succeeded(run, identity.path, args)
    const named = yield* Effect.mapError(
      Effect.fromResult(decodeRefListing(output.stdout)),
      (issue) => refFailed(args, output, issue.reason),
    )
    const listed = yield* Effect.forEach(named, (entry) =>
      lookedUpEntry(run, identity.path, entry),
    )
    const refNames = yield* Effect.filter(
      unlistedLooseNames(listed, loose),
      (name) => isRefName(run, identity.path, name),
    )
    const resolved = Arr.getSomes(
      yield* Effect.forEach(refNames, (name) =>
        resolvedByName(run, identity.path, name),
      ),
    )
    const listing = {
      entries: withUnresolvedRefs(Arr.appendAll(listed, resolved), refNames),
      incomplete,
    } satisfies KeptRefListing
    return { listing, onFiles } satisfies ListingRead
  })

/**
 * The entry of one ref `for-each-ref` named with its object id
 * (dogfood-8a3 ruling 1), by {@link entryOfNamed}: `UnresolvedRef` with
 * the listed id when the object is missing ({@link objectPresent}), so one
 * such ref never fails the listing of the others and its deletion checks
 * that id (dogfood-8a4 F1); otherwise `ListedRef` with the tree its own
 * commit records ({@link ownCommitTree}).
 */
const lookedUpEntry = (
  run: RunGit,
  cwd: string,
  named: NamedRef,
): Effect.Effect<KeptRefEntry, KeptRefFailed | GitCommandFailed> =>
  Effect.map(
    Effect.flatMap(objectPresent(run, cwd, named.object), (present) =>
      present
        ? Effect.map(ownCommitTree(run, cwd, named.object), Option.some)
        : Effect.succeed(Option.none<Option.Option<Revision>>()),
    ),
    (found) => entryOfNamed(named, found),
  )

/**
 * Whether `object` exists, by `cat-file -e` ({@link decodeObjectPresence}):
 * a missing object is a value, not a failure; any other exit is
 * `KeptRefFailed` with git's stderr, so the listing fails rather than
 * guess.
 */
const objectPresent = (run: RunGit, cwd: string, object: Revision) => {
  const args = keptRefArgs.objectExists(object)
  return Effect.flatMap(run(cwd, args), (output) =>
    Option.match(decodeObjectPresence(output.exitCode), {
      onNone: () => Effect.fail(refFailed(args, output, output.stderr)),
      onSome: (present) => Effect.succeed(present),
    }),
  )
}

/**
 * The tree of `object`, an object that exists, when it is itself a commit;
 * none for a tree, a blob or a tag, as `for-each-ref`'s `%(tree)` gave
 * (dogfood-8 owner rulings 5 and 6). The commit `object` peels to is
 * `object` itself only when it is a commit; a tag peels to another id.
 * The tree is the id the commit records ({@link recordedTree}), so a
 * commit whose tree object is missing keeps it (dogfood-8a4 F2).
 */
const ownCommitTree = (run: RunGit, cwd: string, object: Revision) =>
  Effect.flatMap(
    verified(run, cwd, keptRefArgs.resolveCommit(object)),
    (commit) =>
      Option.exists(commit, (id) => id === object)
        ? Effect.map(recordedTree(run, cwd, object), Option.some)
        : Effect.succeed(Option.none<Revision>()),
  )

/**
 * The tree id the commit `commit`, which exists, records, asked for alone
 * by `log -1 --format=%T` without the tree object, which may be missing
 * (dogfood-8a4 F2). The raw commit is never read, so a commit stored in a
 * legacy encoding, whose bytes the process call would refuse as no UTF-8,
 * still gives its tree (dogfood-8a4 re-review 2 F1). The lookup reads the
 * one commit, never its parents, and prints UTF-8 whatever the
 * repository's log output encoding (dogfood-8a5 F1, F2). A failed run, or
 * output that is not one object id, is `KeptRefFailed`.
 */
const recordedTree = (run: RunGit, cwd: string, commit: Revision) => {
  const args = keptRefArgs.recordedTree(commit)
  return Effect.flatMap(succeeded(run, cwd, args), (output) =>
    Effect.mapError(
      Effect.fromResult(decodeRevParseRevision(output.stdout)),
      (issue) => refFailed(args, output, issue.message),
    ),
  )
}

/** The exit code of `git rev-parse --verify --quiet` for a name that resolves to nothing. */
const unresolvedExit = 1

/**
 * Runs one `rev-parse --verify --quiet` and decodes the object it prints:
 * none on exit 1, when the name resolves to nothing; any other exit, or
 * output that is not one object id, is `KeptRefFailed`.
 */
const verified = (run: RunGit, cwd: string, args: ReadonlyArray<string>) =>
  Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === unresolvedExit
      ? Effect.succeed(Option.none<Revision>())
      : output.exitCode === successExit
        ? Effect.mapBoth(
            Effect.fromResult(decodeRevParseRevision(output.stdout)),
            {
              onFailure: (issue) => refFailed(args, output, issue.message),
              onSuccess: (object) => Option.some(object),
            },
          )
        : Effect.fail(refFailed(args, output, output.stderr)),
  )

/** The exit code of `git show-ref --verify --quiet` for a ref that does not resolve. */
const missingRefExit = 1

/**
 * The object the exact ref `name` resolves to (review F4B): `show-ref
 * --verify` reads that ref path alone, never expanding it as `rev-parse`
 * does, which falls through from a dangling symbolic ref to a branch named
 * with the whole ref path. None when it does not resolve, or when it
 * exists but its object is missing ({@link storedButUnresolved}); any
 * other exit, or output that is not one object id, is `KeptRefFailed`.
 */
const exactObject = (run: RunGit, cwd: string, name: string) => {
  const args = keptRefArgs.refExists(name)
  return Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === missingRefExit
      ? Effect.succeed(Option.none<Revision>())
      : output.exitCode === successExit
        ? Effect.map(objectOf(run, cwd, name), Option.some)
        : storedButUnresolved(
            run,
            cwd,
            name,
            refFailed(args, output, output.stderr),
          ),
  )
}

/** The object id `show-ref --verify --hash` prints for the exact ref `name`, which resolves. */
const objectOf = (run: RunGit, cwd: string, name: string) => {
  const args = keptRefArgs.refObject(name)
  return Effect.flatMap(succeeded(run, cwd, args), (output) =>
    Effect.mapError(
      Effect.fromResult(decodeRevParseRevision(output.stdout)),
      (issue) => refFailed(args, output, issue.message),
    ),
  )
}

/** The exit code of `git show-ref --exists` for a ref that exists as stored. */
const storedExit = 0

/**
 * After `show-ref --verify` failed on `name`, a loose ref `for-each-ref`
 * did not name, otherwise than "does not resolve" (`failed`), whether the
 * ref is still there as stored (review F5B): `show-ref --verify` exits 128
 * on a ref whose object is missing. Git 2.50's name listing names such a
 * ref with its id, and {@link lookedUpEntry} finds its object missing, so
 * this guards only a loose ref git did not name, such as a symbolic link
 * whose target holds a missing id. A ref that `show-ref --exists` finds is
 * unresolved (none) and the listing goes on. Any other answer keeps the
 * failure `failed`, so the listing fails rather than guess.
 */
const storedButUnresolved = (
  run: RunGit,
  cwd: string,
  name: string,
  failed: KeptRefFailed,
) =>
  Effect.flatMap(run(cwd, keptRefArgs.refStored(name)), (output) =>
    output.exitCode === storedExit
      ? Effect.succeed(Option.none<Revision>())
      : Effect.fail(failed),
  )

/**
 * The loose ref `name`, which `for-each-ref` omitted, as git resolves that
 * exact ref (review F3B, F4B): its own object, which a deletion checks
 * against, and the tree of the commit that object peels to, through an
 * annotated tag too (review F5C). None when it resolves to nothing, or to
 * an object that is missing (review F5B), so it is classified as
 * unresolved.
 */
const resolvedByName = (run: RunGit, cwd: string, name: string) =>
  Effect.gen(function* () {
    const object = yield* exactObject(run, cwd, name)
    if (Option.isNone(object)) return Option.none<ListedRef>()
    const commit = yield* verified(
      run,
      cwd,
      keptRefArgs.resolveCommit(object.value),
    )
    const tree = Option.isSome(commit)
      ? Option.some(yield* recordedTree(run, cwd, commit.value))
      : Option.none<Revision>()
    return resolvedLooseRef(name, object.value, tree)
  })

/** The exit code of `git check-ref-format` for a name that is not a valid ref name. */
const invalidNameExit = 1

/**
 * The ref storage format git uses for the repository, none for the files
 * backend (review 3 F3, its re-review, and review F3C). Git is asked
 * first, by `git rev-parse --show-ref-format`, not merged config, which
 * can show `extensions.refStorage` from a worktree's `config.worktree`
 * that git ignores when it picks the backend. Only one known format on
 * one line counts as git's answer ({@link decodeRefFormat}): git 2.43
 * echoes the unknown option and exits 0, and then the format is read from
 * the repository's own config ({@link configuredStorage}). A failed run is
 * `KeptRefFailed`, so the listing fails rather than pass as complete.
 */
const refFormatOf = (
  run: RunGit,
  identity: RecordedGitIdentity,
): Effect.Effect<Option.Option<string>, KeptRefFailed | GitCommandFailed> => {
  const args = keptRefArgs.refFormat
  return Effect.flatMap(succeeded(run, identity.path, args), (output) =>
    Option.match(decodeRefFormat(output.stdout), {
      onNone: () => configuredStorage(run, identity),
      onSome: (format) => Effect.succeed(Option.some(format)),
    }),
  )
}

/** The exit code of `git config --get` for a key that is not set. */
const unsetExit = 1

/**
 * `extensions.refStorage` from the repository's own config file, where
 * git picks the backend (review F3C): none when it is not set, which is
 * the files backend. Any other exit, or a value that is not one non-empty
 * line, is `KeptRefFailed`.
 */
const configuredStorage = (run: RunGit, identity: RecordedGitIdentity) => {
  const args = keptRefArgs.configuredRefStorage(identity.commonDir)
  return Effect.flatMap(run(identity.path, args), (output) =>
    output.exitCode === unsetExit
      ? Effect.succeed(Option.none<string>())
      : output.exitCode === successExit
        ? Effect.mapBoth(Effect.fromResult(decodeConfigValue(output.stdout)), {
            onFailure: (issue) => refFailed(args, output, issue.reason),
            onSuccess: (storage) => Option.some(storage),
          })
        : Effect.fail(refFailed(args, output, output.stderr)),
  )
}

/**
 * Whether the loose name `name` is a valid ref name, by `git
 * check-ref-format` (review 3 F4): a file whose name git rejects is no ref
 * and is skipped, as git's own listing ignores it. Any exit but valid or
 * invalid is `KeptRefFailed`, so the listing fails with its reason rather
 * than dropping a ref.
 */
const isRefName = (run: RunGit, cwd: string, name: string) => {
  const args = keptRefArgs.checkRefName(name)
  return Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === successExit
      ? Effect.succeed(true)
      : output.exitCode === invalidNameExit
        ? Effect.succeed(false)
        : Effect.fail(refFailed(args, output, output.stderr)),
  )
}

/** Why a listing failed, in words. */
const unlistedReason = (
  failure: KeptRefFailed | GitCommandFailed | LooseRefsUnreadable,
): string =>
  Match.valueTags(failure, {
    KeptRefFailed: (failed) =>
      `${Arr.join(failed.args, " ")}: ${failed.detail}`,
    GitCommandFailed: (failed) => `git did not run: ${failed.stderr}`,
    LooseRefsUnreadable: (failed) =>
      `${failed.path} could not be read: ${failed.reason}`,
  })

/**
 * Deletes every ref of the session the listing finds and returns those
 * still there; an incomplete listing deletes what it lists (see
 * {@link SnapshotKeeper.removeSessionRefs}). No deletion goes through a
 * symbolic link (review F3A): git follows a linked directory both when it
 * lists the prefix and when `update-ref --no-deref` deletes, so a session
 * directory linked to `refs/heads` would list, and delete, branches.
 * First the ref root git uses must be the recorded common directory
 * ({@link atRecordedRefRoot}); otherwise nothing is deleted and every
 * listed ref, or the prefix when none is listed, is returned (review F4A).
 * Then, on the files backend, every directory from `refs` itself down to
 * each listed ref's own, and from `logs` itself down to its reflog's
 * (review F5D), is checked with `lstat`; when any is a link, or
 * cannot be read, nothing under the prefix is deleted and every listed
 * ref is returned as still there. A listed name that does not lie under
 * the prefix after normalization ({@link liesUnder}) is never deleted and
 * is returned too.
 */
const removedWith = (
  run: RunGit,
  identity: RecordedGitIdentity,
  sessionId: SessionId,
) => {
  const prefix = sessionRefPrefix(sessionId)
  return Effect.matchEffect(listingWith(run, identity, prefix), {
    onFailure: () => Effect.succeed([prefix]),
    onSuccess: ({ listing, onFiles }) =>
      Effect.gen(function* () {
        const listedRefs = Arr.map(listing.entries, (entry) => entry.ref)
        if (!(yield* atRecordedRefRoot(run, identity)))
          return Arr.isArrayNonEmpty(listedRefs) ? listedRefs : [prefix]
        if (
          onFiles &&
          (yield* throughSymbolicLink(identity.commonDir, listedRefs))
        )
          return listedRefs
        const inside = Arr.filter(listing.entries, (entry) =>
          liesUnder(prefix, entry.ref),
        )
        const outside = Arr.filter(listedRefs, (ref) => !liesUnder(prefix, ref))
        const failed = Arr.getSomes(
          yield* Effect.forEach(inside, (entry) =>
            deleted(run, identity, entry),
          ),
        )
        return Arr.appendAll(failed, outside)
      }),
  })
}

/**
 * Whether the ref root git uses is the recorded common directory (review
 * F4A and F5A, coordinator rulings R1 and R2). Git's own path resolution
 * is never emulated: what git reports for `rev-parse --git-common-dir`
 * under the pinned environment must name the recorded common directory as
 * written ({@link namesAsWritten}), and so must the worktree's
 * `commondir` file ({@link commonDirFileNamesRecorded}), or its git
 * directory when it has none. Git 2.50.1 takes the files backend's ref
 * root from that file despite `GIT_COMMON_DIR`, and `rev-parse` reports
 * the pinned value, so the file is read too. Anything that cannot be read
 * or decoded, an empty file among them, is no match, so the close deletes
 * nothing rather than guess.
 */
const atRecordedRefRoot = (run: RunGit, identity: RecordedGitIdentity) =>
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

/**
 * Whether the loose location or the reflog of any of `refs` lies below a
 * symbolic link: from the refs directory itself down to each ref's own
 * directory (review F3A, F4A), and from the logs directory itself down to
 * each ref's reflog's directory (review F5D); a directory that cannot be
 * read counts as one, so the close refuses rather than guess.
 */
const throughSymbolicLink = (commonDir: string, refs: ReadonlyArray<string>) =>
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
 * Deletes one ref itself, a symbolic ref included and never the ref it
 * names: a plain listed ref, or an unresolved one git listed with an id,
 * while it still points at its listed object; a symbolic one, or an
 * unresolved one with no id, with no old value. Its name when the
 * deletion failed, none when it is gone.
 */
const deleted = (
  run: RunGit,
  identity: RecordedGitIdentity,
  entry: KeptRefEntry,
) =>
  Effect.match(
    Effect.flatMap(deletionArgs(run, identity.path, entry), (args) =>
      run(identity.path, args),
    ),
    {
      onFailure: () => Option.some(entry.ref),
      onSuccess: (output) =>
        output.exitCode === successExit
          ? Option.none()
          : Option.some(entry.ref),
    },
  )

/**
 * The command that deletes `entry` (see {@link deleted}). An unresolved
 * ref git listed with an id whose object is missing is deleted by its
 * exact name with that id as the old value when it is a direct ref
 * (dogfood-8a4 F1); one with no id, such as a dangling symbolic ref, with
 * none. A listed ref, and an unresolved one with an id (dogfood-8a4 re-review F1),
 * is asked, when its turn comes, whether it is a symbolic ref
 * (`symbolic-ref --quiet`); a symbolic one is deleted with no old value,
 * as an unresolved ref is (review 3 F3 re-review). Its listed object is
 * what it resolved to at the listing, and a ref it names may be deleted
 * before it, such as the session's `open` before an alias of it that
 * sorts after: the alias is then dangling, and git refuses any old value
 * for a dangling symbolic ref, so the close would strand a ref it listed.
 * Only one writer holds tarlatan's lock (owner ruling R3), so no old
 * value is needed to keep another's write. Any exit of `symbolic-ref` but
 * symbolic or not symbolic fails the deletion, so the ref is reported as
 * remaining.
 */
const deletionArgs = (run: RunGit, cwd: string, entry: KeptRefEntry) =>
  Match.valueTags(entry, {
    ListedRef: (listed) =>
      checkedDeletionArgs(run, cwd, listed.ref, listed.object),
    UnresolvedRef: (unresolved) =>
      Option.match(unresolved.object, {
        onNone: () => Effect.succeed(keptRefArgs.deleteItself(unresolved.ref)),
        onSome: (object) =>
          checkedDeletionArgs(run, cwd, unresolved.ref, object),
      }),
  })

/**
 * The command that deletes `ref`, listed with `object`, once
 * `symbolic-ref --quiet` has said whether it is symbolic when its turn
 * comes: a symbolic one with no old value, a direct one only while it
 * still points at `object`. A listed ref and an unresolved one git listed
 * with an id both pass this check (dogfood-8a4 re-review F1): a symbolic alias of a
 * direct ref whose object is missing is listed with the same id, and once
 * that target, sorting first, is gone the alias is dangling and git
 * refuses any old value for it. Any other exit of `symbolic-ref` fails the
 * deletion.
 */
const checkedDeletionArgs = (
  run: RunGit,
  cwd: string,
  ref: string,
  object: Revision,
) => {
  const args = keptRefArgs.symbolicTarget(ref)
  return Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === successExit
      ? Effect.succeed(keptRefArgs.deleteItself(ref))
      : output.exitCode === notSymbolicExit
        ? Effect.succeed(keptRefArgs.deleteRef(ref, object))
        : Effect.fail(refFailed(args, output, output.stderr)),
  )
}
