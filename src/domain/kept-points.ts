// The kept points of a session and the shape of a kept ref, apart from
// kept-snapshots.ts so the readings and errors can import them without a cycle.
import { Schema } from "effect"
import { OpId } from "./ids.ts"

/**
 * The tree the session opened on, kept by `session open` (the base to be, with
 * any uncommitted work).
 */
export class KeptAtOpen extends Schema.TaggedClass<KeptAtOpen>()(
  "KeptAtOpen",
  {},
) {}

/**
 * The tree attempt `opId` started from, kept after its admission and before its
 * batch I.
 */
export class KeptAtStart extends Schema.TaggedClass<KeptAtStart>()(
  "KeptAtStart",
  { opId: OpId },
) {}

/**
 * The tree attempt `opId` left when its client exited, kept before its batch F.
 */
export class KeptAtEnd extends Schema.TaggedClass<KeptAtEnd>()("KeptAtEnd", {
  opId: OpId,
}) {}

/**
 * The tree change `opId` logged (`tl change`, dogfood-22 owner ruling 3),
 * kept before its `ChangeRecorded`. A `SnapshotKept` at this point needs
 * log format 5.
 */
export class KeptAtChange extends Schema.TaggedClass<KeptAtChange>()(
  "KeptAtChange",
  { opId: OpId },
) {}

/** Where in a session a tree was kept; see {@link KeptPoint}. */
export const KeptPoint = Schema.Union([
  KeptAtOpen,
  KeptAtStart,
  KeptAtEnd,
  KeptAtChange,
])
/** The open, an attempt's start or end, or a logged change. */
export type KeptPoint = typeof KeptPoint.Type

/**
 * A kept ref's full name: `refs/tarlatan/` and at least one more
 * character, none of them a newline. The ids inside are checked by
 * {@link domain/kept-snapshots!keptRefName} before a ref is written; a name
 * read back from git or the log is only required to sit under the namespace and
 * to hold no newline, which no ref name holds (`git check-ref-format`) and
 * which would split a line of git's listing. Every other character git accepts
 * is kept, U+2028 and U+2029 among them, which a pattern's `.` would refuse
 * (review 3 F4 re-review), so no name git accepts is dropped from a listing or
 * fails it.
 */
export const KeptRef = Schema.String.check(
  Schema.isPattern(/^refs\/tarlatan\/[^\n]+$/),
)
/** A kept ref's full name; see {@link KeptRef}. */
export type KeptRef = typeof KeptRef.Type

/**
 * The last segment of each kept ref, one per {@link KeptPoint}. The
 * writer names refs with them and status's orphan detection reads them;
 * no other module retypes the strings.
 */
export const KeptRefSegments = {
  Open: "open",
  Start: "start",
  End: "end",
  Change: "change",
} as const

/** The namespace of every kept ref, with its trailing slash. */
export const keptRefRoot = "refs/tarlatan/"
