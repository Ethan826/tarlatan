// Deleting a session's kept refs, each only where git's ref root is the
// recorded one and no directory above it is a symbolic link.
import { Array as Arr, Effect, Match, Option } from "effect"
import type { Revision } from "../domain/ids.ts"
import { sessionRefPrefix } from "../domain/kept-snapshots.ts"
import { type KeptRefEntry } from "../domain/kept-ref-reading.ts"
import { type RecordedGitIdentity, type SessionId } from "../domain/session.ts"
import { liesUnder } from "../features/kept-ref-paths.ts"
import { type RunGit } from "../runtime/git-runners.ts"
import { keptRefArgs } from "../runtime/kept-ref-args.ts"
import { successExit } from "./snapshot-steps.ts"
import { refFailed } from "./snapshot-ref-reads.ts"
import { notSymbolicExit } from "./snapshot-keeping.ts"
import { type ListingRead, listingWith } from "./snapshot-listing.ts"
import { atRecordedRefRoot, throughSymbolicLink } from "./snapshot-ref-root.ts"

/** The keeper's deletion of a session's refs. */
export interface SessionRefRemoval {
  /**
   * Deletes every ref under `refs/tarlatan/<sessionId>/` that the listing
   * finds, each with `update-ref --no-deref -d <ref> <oid>`, a ref git
   * listed whose object is missing with its listed id (dogfood-8a4 F1), or
   * with no old value for an unresolved ref such as a dangling symbolic ref
   * (review 2 F2) and for any symbolic ref, so an alias left dangling by the
   * deletion of the ref it names is still deleted (review 3 F3 re-review), and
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

/**
 * Deletes every ref of the session the listing finds and returns those
 * still there; an incomplete listing deletes what it lists (see
 * {@link program/snapshot-keeper!SnapshotKeeper.removeSessionRefs}). No
 * deletion goes through a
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
export const removedWith = (
  run: RunGit,
  identity: RecordedGitIdentity,
  sessionId: SessionId,
) => {
  const prefix = sessionRefPrefix(sessionId)
  return Effect.matchEffect(listingWith(run, identity, prefix), {
    onFailure: () => Effect.succeed([prefix]),
    onSuccess: (read) => removedListed(run, identity, prefix, read),
  })
}

/**
 * Deletes the refs of a successful listing `read` under `prefix`, once the
 * ref root and the directories above the refs have been checked (see
 * {@link removedWith}); returns those still there.
 */
const removedListed = (
  run: RunGit,
  identity: RecordedGitIdentity,
  prefix: string,
  { listing, onFiles }: ListingRead,
) =>
  Effect.gen(function* () {
    const listedRefs = Arr.map(listing.entries, (entry) => entry.ref)
    if (!(yield* atRecordedRefRoot(run, identity)))
      return Arr.isArrayNonEmpty(listedRefs) ? listedRefs : [prefix]
    if (onFiles && (yield* throughSymbolicLink(identity.commonDir, listedRefs)))
      return listedRefs
    const inside = Arr.filter(listing.entries, (entry) =>
      liesUnder(prefix, entry.ref),
    )
    const outside = Arr.filter(listedRefs, (ref) => !liesUnder(prefix, ref))
    const failed = Arr.getSomes(
      yield* Effect.forEach(inside, (entry) => deleted(run, identity, entry)),
    )
    return Arr.appendAll(failed, outside)
  })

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
 * none. A listed ref, and an unresolved one with an id (dogfood-8a4 re-review
 * F1), is asked, when its turn comes, whether it is a symbolic ref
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
 * with an id both pass this check (dogfood-8a4 re-review F1): a symbolic alias
 * of a direct ref whose object is missing is listed with the same id, and once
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
