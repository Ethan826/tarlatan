// Listing the refs under a prefix, complete or marked incomplete, and the
// words for why a listing failed.
import { Array as Arr, Effect, Match, Option } from "effect"
import type { Revision } from "../domain/ids.ts"
import {
  type KeptRefEntry,
  type KeptRefListing,
  type NamedRef,
} from "../domain/kept-ref-reading.ts"
import {
  KeptRefFailed,
  type LooseRefsUnreadable,
} from "../domain/kept-ref-errors.ts"
import { type RecordedGitIdentity } from "../domain/session.ts"
import type { GitCommandFailed } from "../domain/worktree-errors.ts"
import {
  entryOfNamed,
  listingGap,
  unlistedLooseNames,
  withUnresolvedRefs,
} from "../features/kept-refs.ts"
import { decodeRefListing } from "../format/ref-listing.ts"
import { type RunGit } from "../runtime/git-runners.ts"
import { readLooseRefNames } from "../runtime/snapshot-refs.ts"
import { keptRefArgs } from "../runtime/kept-ref-args.ts"
import {
  objectPresent,
  ownCommitTree,
  refFailed,
  succeeded,
} from "./snapshot-ref-reads.ts"
import { isRefName, refFormatOf, resolvedByName } from "./snapshot-ref-names.ts"

/**
 * A listing and whether the repository keeps its refs on the files backend,
 * where refs are loose files.
 */
export interface ListingRead {
  readonly listing: KeptRefListing
  readonly onFiles: boolean
}

/**
 * The refs under `prefix`; see {@link listingWith}, whose listing this is.
 */
export const listedWith = (
  run: RunGit,
  identity: RecordedGitIdentity,
  prefix: string,
) => Effect.map(listingWith(run, identity, prefix), (read) => read.listing)

/**
 * The refs under `prefix`, complete or marked incomplete with the reason
 * (review 3 F3), and whether the repository is on the files backend: the
 * ref format git uses is read first; on the files backend the loose names
 * are read, then git's listing of names and object ids is decoded, each
 * named ref resolved on its own ({@link lookedUpEntry}: unresolved when its
 * object is missing, dogfood-8a3 ruling 1), and joined with every loose ref it
 * skipped that is a valid ref name (review 3 F4). Each such ref is first
 * resolved as that exact ref (review F3B, F4B): one that resolves is listed
 * with its object and, for a commit, its tree, such as a symbolic ref stored as
 * a symbolic link whose target `for-each-ref` reads from the wrong
 * directory; the rest are `UnresolvedRef` (review 2 F2). On any other
 * backend no loose file is read and the listing carries
 * {@link listingGap}'s reason. The loose names are read before git's
 * listing, so a ref written between the two reads is listed by git and
 * never shown as unresolved. A failed run or an undecodable output is
 * `KeptRefFailed`, git not starting keeps its `GitCommandFailed`, and
 * loose refs that cannot be read are `LooseRefsUnreadable`.
 */
export const listingWith = (
  run: RunGit,
  identity: RecordedGitIdentity,
  prefix: string,
) =>
  Effect.gen(function* () {
    const incomplete = listingGap(yield* refFormatOf(run, identity))
    const onFiles = Option.isNone(incomplete)
    const loose = onFiles
      ? yield* readLooseRefNames(identity.commonDir, prefix)
      : Arr.empty()
    const listed = yield* listedByGit(run, identity, prefix)
    const extra = yield* looseResolved(run, identity.path, listed, loose)
    const listing = {
      entries: withUnresolvedRefs(
        Arr.appendAll(listed, extra.resolved),
        extra.refNames,
      ),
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
export const lookedUpEntry = (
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

/** Why a listing failed, in words. */
export const unlistedReason = (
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
 * The entries of the refs git's own listing of names and object ids gives
 * under `prefix`, each looked up on its own ({@link lookedUpEntry}); a
 * failed run or an undecodable output is `KeptRefFailed`.
 */
const listedByGit = (
  run: RunGit,
  identity: RecordedGitIdentity,
  prefix: string,
) =>
  Effect.gen(function* () {
    const args = keptRefArgs.listRefs(prefix)
    const output = yield* succeeded(run, identity.path, args)
    const named = yield* Effect.mapError(
      Effect.fromResult(decodeRefListing(output.stdout)),
      (issue) => refFailed(args, output, issue.reason),
    )
    return yield* Effect.forEach(named, (entry) =>
      lookedUpEntry(run, identity.path, entry),
    )
  })

/**
 * The loose refs `for-each-ref` skipped that are valid ref names
 * (`refNames`), and those of them that resolve as the exact ref
 * (`resolved`); the rest are unresolved.
 */
const looseResolved = (
  run: RunGit,
  cwd: string,
  listed: ReadonlyArray<KeptRefEntry>,
  loose: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const refNames = yield* Effect.filter(
      unlistedLooseNames(listed, loose),
      (name) => isRefName(run, cwd, name),
    )
    const resolved = Arr.getSomes(
      yield* Effect.forEach(refNames, (name) => resolvedByName(run, cwd, name)),
    )
    return { refNames, resolved }
  })
