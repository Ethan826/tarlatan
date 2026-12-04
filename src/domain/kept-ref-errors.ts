// The failures of naming, listing and removing kept refs, apart from
// kept-snapshots.ts because they are errors, not names or readings.
import { Schema } from "effect"
import { SessionId } from "./session.ts"
import { KeptPoint } from "./kept-points.ts"

const keptRefNameRefusedClass = Schema.TaggedError<KeptRefNameRefused>()
/**
 * The ref of a kept tree could not be named: an id would form a name
 * `git check-ref-format` might reject (see {@link
 * domain/kept-snapshots!isRefSafeId}). Nothing was written. A refusal under the
 * one-attempt waiver rule.
 */
export class KeptRefNameRefused extends keptRefNameRefusedClass(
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

const looseRefsUnreadableClass = Schema.TaggedError<LooseRefsUnreadable>()
/**
 * The loose refs under a prefix of `refs/tarlatan/` could not be read
 * from the common git directory: a directory or file there exists and
 * could not be read. `path` is the directory read.
 */
export class LooseRefsUnreadable extends looseRefsUnreadableClass(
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
