// Snapshots kept by ref (v0.2.0 design, "Retry and back-up", "What is
// kept"; dogfood-8 owner rulings 2 and 5). Every attempt's start and end
// tree, and the tree a session opens on, are kept as commits on private
// refs under `refs/tarlatan/<sessionId>/`, so `git gc` cannot prune them
// and a later back-up can restore them. This module holds the point a
// tree was kept at, the ref segments, the ref names and their safety
// rule, one listed ref, and the typed failures of keeping and removing.
import { Array as Arr, Effect, Match, Option, Schema } from "effect"
import { OpId, Revision } from "./ids.ts"
import { SessionId } from "./session.ts"

/** The tree the session opened on, kept by `session open` (the base to be, with any uncommitted work). */
export class KeptAtOpen extends Schema.TaggedClass<KeptAtOpen>()(
  "KeptAtOpen",
  {},
) {}

/** The tree attempt `opId` started from, kept after its admission and before its batch I. */
export class KeptAtStart extends Schema.TaggedClass<KeptAtStart>()(
  "KeptAtStart",
  { opId: OpId },
) {}

/** The tree attempt `opId` left when its client exited, kept before its batch F. */
export class KeptAtEnd extends Schema.TaggedClass<KeptAtEnd>()("KeptAtEnd", {
  opId: OpId,
}) {}

/** Where in a session a tree was kept; see {@link KeptPoint}. */
export const KeptPoint = Schema.Union([KeptAtOpen, KeptAtStart, KeptAtEnd])
/** The open, an attempt's start or an attempt's end. */
export type KeptPoint = typeof KeptPoint.Type

/**
 * The last segment of each kept ref, one per {@link KeptPoint}. The
 * writer names refs with them and status's orphan detection reads them;
 * no other module retypes the strings.
 */
export const KeptRefSegments = {
  Open: "open",
  Start: "start",
  End: "end",
} as const

/** The namespace of every kept ref, with its trailing slash. */
export const keptRefRoot = "refs/tarlatan/"

/**
 * A kept ref's full name: `refs/tarlatan/` and at least one more
 * character, none of them a newline. The ids inside are checked by
 * {@link keptRefName} before a ref is written; a name read back from git
 * or the log is only required to sit under the namespace and to hold no
 * newline, which no ref name holds (`git check-ref-format`) and which
 * would split a line of git's listing. Every other character git accepts
 * is kept, U+2028 and U+2029 among them, which a pattern's `.` would
 * refuse (review 3 F4 re-review), so no name git accepts is dropped from
 * a listing or fails it.
 */
export const KeptRef = Schema.String.check(
  Schema.isPattern(/^refs\/tarlatan\/[^\n]+$/),
)
/** A kept ref's full name; see {@link KeptRef}. */
export type KeptRef = typeof KeptRef.Type

/**
 * An id that is safe as one ref segment: a letter or digit, then letters,
 * digits, underscores and hyphens. A name built only from such segments,
 * the fixed segments and `/` breaks none of `git check-ref-format`'s
 * rules (no `.` at all, so no leading dot, `..`, `.lock` or trailing dot;
 * no control character, space, `~ ^ : ? * [ \`, `@{` or empty
 * component). The rule is stricter than git's: a slug with a dot, which
 * git might accept, is refused too. Generated ids, the wall clock and a
 * random number in base 36 joined by a hyphen (`production.ts`, `newId`),
 * always pass.
 */
const refSafeId = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

/**
 * Whether `id` is safe as one ref segment: `^[A-Za-z0-9][A-Za-z0-9_-]*$`,
 * stricter than `git check-ref-format` (see the rule's comment above).
 * Generated ids always pass.
 */
export const isRefSafeId = (id: string): boolean => refSafeId.test(id)

/** The prefix of every kept ref of session `sessionId`, with its trailing slash. */
export const sessionRefPrefix = (sessionId: SessionId): string =>
  `${keptRefRoot}${sessionId}/`

/** The path of a point under the session prefix: `open`, `<opId>/start` or `<opId>/end`. */
const pointPath = (point: KeptPoint): string =>
  Match.valueTags(point, {
    KeptAtOpen: () => KeptRefSegments.Open,
    KeptAtStart: (start) => `${start.opId}/${KeptRefSegments.Start}`,
    KeptAtEnd: (end) => `${end.opId}/${KeptRefSegments.End}`,
  })

/** The ids a point's ref is built from: the session's and, for an attempt, its operation's. */
const idsOf = (sessionId: SessionId, point: KeptPoint): ReadonlyArray<string> =>
  Match.valueTags(point, {
    KeptAtOpen: () => [sessionId],
    KeptAtStart: (start) => [sessionId, start.opId],
    KeptAtEnd: (end) => [sessionId, end.opId],
  })

/**
 * The ref a point of session `sessionId` is kept on:
 * `refs/tarlatan/<sessionId>/open`, `.../<opId>/start` or
 * `.../<opId>/end`. None when an id fails the {@link isRefSafeId} rule,
 * so nothing that `git check-ref-format` would reject is ever written.
 */
export const keptRefName = (
  sessionId: SessionId,
  point: KeptPoint,
): Option.Option<KeptRef> =>
  Arr.every(idsOf(sessionId, point), isRefSafeId)
    ? Option.some(`${sessionRefPrefix(sessionId)}${pointPath(point)}`)
    : Option.none()

/**
 * The commit message of a kept tree: the session, the point and, for an
 * attempt, its operation, one per line.
 */
export const keptCommitMessage = (
  sessionId: SessionId,
  point: KeptPoint,
): string =>
  Match.valueTags(point, {
    KeptAtOpen: () => `tarlatan: session ${sessionId}, kept at open`,
    KeptAtStart: (start) =>
      `tarlatan: session ${sessionId}, op ${start.opId}, kept at start`,
    KeptAtEnd: (end) =>
      `tarlatan: session ${sessionId}, op ${end.opId}, kept at end`,
  })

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

/** One ref under `refs/tarlatan/`: listed by git, or found unresolved by its file. */
export type KeptRefEntry = ListedRef | UnresolvedRef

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

/** The refs of one session id, the segment after `refs/tarlatan/`, in git's order. */
export const SessionKeptRefs = Schema.Struct({
  sessionId: Schema.String,
  refs: Schema.Array(KeptRefReading),
})
/** One session's refs; see {@link SessionKeptRefs}. */
export type SessionKeptRefs = typeof SessionKeptRefs.Type

/**
 * The ref of a kept tree could not be named: an id would form a name
 * `git check-ref-format` might reject (see {@link isRefSafeId}). Nothing
 * was written. A refusal under the one-attempt waiver rule.
 */
export class KeptRefNameRefused extends Schema.TaggedError<KeptRefNameRefused>()(
  "KeptRefNameRefused",
  {
    sessionId: SessionId,
    point: KeptPoint,
  },
) {}

/**
 * A git command that keeps a tree or lists or deletes kept refs ran and
 * did not do its work: `commit-tree` or `update-ref` exited non-zero (an
 * existing ref among the causes, since the ref must be absent), or
 * printed what does not decode. `args` is the command, `detail` git's
 * stderr or the decoding issue. A failure under the one-attempt waiver
 * rule.
 */
export class KeptRefFailed extends Schema.TaggedError<KeptRefFailed>()(
  "KeptRefFailed",
  {
    args: Schema.Array(Schema.String),
    exitCode: Schema.Int,
    detail: Schema.String,
  },
) {}

/**
 * `.git/info/exclude` in the common git directory exists and could not be
 * read, so its digest is unknown. A failure under the one-attempt waiver
 * rule.
 */
export class ExcludeUnreadable extends Schema.TaggedError<ExcludeUnreadable>()(
  "ExcludeUnreadable",
  {
    path: Schema.String,
    reason: Schema.String,
  },
) {}

/**
 * The loose refs under a prefix of `refs/tarlatan/` could not be read
 * from the common git directory: a directory or file there exists and
 * could not be read. `path` is the directory read.
 */
export class LooseRefsUnreadable extends Schema.TaggedError<LooseRefsUnreadable>()(
  "LooseRefsUnreadable",
  {
    path: Schema.String,
    reason: Schema.String,
  },
) {}

/**
 * `session close --finished` committed its close, and these refs of the
 * session are still there: a deletion failed, or the listing did, in
 * which case `refs` holds the session's prefix. Status lists them under
 * the closed session; the owner removes them by hand.
 */
export class KeptRefsRemain extends Schema.TaggedError<KeptRefsRemain>()(
  "KeptRefsRemain",
  {
    refs: Schema.Array(Schema.String),
  },
) {}
