// What git lists under the kept refs and how a listing reads, apart from
// kept-snapshots.ts because it is Runtime's reading, not the ref names.
import { Effect, Option, Schema } from "effect"
import { Revision } from "./ids.ts"
import { KeptPoint, KeptRef } from "./kept-points.ts"

/**
 * One ref under `refs/tarlatan/` as `for-each-ref` names it: its name and
 * the object id it holds, or for a symbolic ref the id it resolves to
 * (dogfood-8a3 ruling 1). The listing asks git for nothing that needs the
 * object, since git 2.50 fails the whole listing on a field such as
 * `%(tree)` when one ref's object is missing; the object may therefore be
 * missing from the repository, and each ref's tree is resolved on its own.
 */
export class NamedRef extends Schema.TaggedClass<NamedRef>()("NamedRef", {
  ref: KeptRef,
  object: Revision,
}) {}

/**
 * One ref under `refs/tarlatan/` as git lists it: its name, the object it
 * points at and, when that object is a commit, the commit's tree. A ref
 * that points straight at a tree, a blob or a tag has no tree here, yet is
 * still listed, so status shows it and a finished close deletes it
 * (dogfood-8 owner rulings 5 and 6). For a symbolic ref, `object` is what
 * it resolves to; deleting it with `--no-deref` removes the symbolic ref
 * alone. Its object exists; a ref whose object is missing is an
 * {@link UnresolvedRef} (dogfood-8a3 ruling 1).
 */
export class ListedRef extends Schema.TaggedClass<ListedRef>()("ListedRef", {
  ref: KeptRef,
  object: Revision,
  tree: Schema.Option(Revision),
}) {}

/**
 * A ref under `refs/tarlatan/` that resolves to no object in the
 * repository: a symbolic ref that is dangling, or names another that is,
 * which `for-each-ref` skips silently, so it is found by its loose file in
 * the common git directory (review 2 F2); or a ref whose object is
 * missing, which git 2.50's name listing shows with the id it holds and
 * which a per-ref lookup finds missing (review F5B, dogfood-8a3 ruling 1).
 * It has no tree. `object` is the id git listed for a ref whose object is
 * missing, which a finished close deletes it with as the old value
 * (dogfood-8a4 F1); it is none, the default, for a ref git listed no id
 * for, such as a dangling symbolic ref, which the close deletes itself
 * with no old value. Status shows it either way.
 */
export class UnresolvedRef extends Schema.TaggedClass<UnresolvedRef>()(
  "UnresolvedRef",
  {
    ref: KeptRef,
    object: Schema.Option(Revision).pipe(
      Schema.withConstructorDefault(Effect.succeed(Option.none())),
    ),
  },
) {}

/**
 * One ref under `refs/tarlatan/`: listed by git, or found unresolved by its
 * file.
 */
export type KeptRefEntry = ListedRef | UnresolvedRef

/**
 * The ref storage formats git names (gitrepository-layout(5)): only these
 * are read as git's answer to `--show-ref-format` (review F3C).
 */
export type KnownRefStorage = typeof filesRefStorage | typeof reftableRefStorage

/**
 * The refs under a prefix of `refs/tarlatan/` as far as they could be
 * listed (review 3 F3): `entries`, in name order, and, when the listing
 * may miss a ref, why. On the files backend the listing is complete; on
 * any other, such as `reftable`, git offers no listing of a ref that
 * resolves to no object, so a dangling symbolic ref may be missing, and
 * `incomplete` says so.
 */
export interface KeptRefListing {
  readonly entries: ReadonlyArray<KeptRefEntry>
  readonly incomplete: Option.Option<string>
}

/**
 * One ref under `refs/tarlatan/` as status shows it (dogfood-8 owner
 * ruling 6): its name, its commit's tree (none when the ref does not
 * point at a commit), the point its name reads as
 * (none when the name has no kept ref's shape), and whether it is an
 * orphan, a ref that no `SnapshotKept` in the log names (left by a crash
 * between the ref and its batch, or by a failed deletion). Status prints
 * an absent tree or point as an absent key, as `Launched.leaderStartedAt`
 * is printed (review 2 F6).
 */
export const KeptRefReading = Schema.Struct({
  ref: KeptRef,
  tree: Schema.OptionFromOptionalKey(Revision),
  point: Schema.OptionFromOptionalKey(KeptPoint),
  orphan: Schema.Boolean,
})
/** One listed ref as status shows it; see {@link KeptRefReading}. */
export type KeptRefReading = typeof KeptRefReading.Type

/**
 * The refs of one session id, the segment after `refs/tarlatan/`, in git's
 * order.
 */
export const SessionKeptRefs = Schema.Struct({
  sessionId: Schema.String,
  refs: Schema.Array(KeptRefReading),
})
/** One session's refs; see {@link SessionKeptRefs}. */
export type SessionKeptRefs = typeof SessionKeptRefs.Type

/**
 * The ref storage format git uses when `extensions.refStorage` is not
 * set, as `git rev-parse --show-ref-format` names it, and the one format
 * whose refs are loose files beside a `packed-refs` file
 * (gitrepository-layout(5)). Only there can the listing find the refs
 * `for-each-ref` skips (review 3 F3).
 */
export const filesRefStorage = "files"

/**
 * The ref storage format that keeps refs in a reftable (`git init
 * --ref-format=reftable`), as `git rev-parse --show-ref-format` names it.
 */
export const reftableRefStorage = "reftable"
