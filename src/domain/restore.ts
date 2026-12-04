// The restore's verdicts (v0.2.0 design, "The restore"; dogfood-8 owner
// ruling 7). A restore puts a kept tree back onto the supervisor
// worktree with HEAD left at the session's base: its pre-checks refuse
// touching nothing, or its steps run and a fresh snapshot judges them.
// Every failure before anything is touched is a refusal; every failure
// after is an incomplete or unverified result. No verdict is a typed
// error, so a caller cannot mistake a half-done restore for a failure to
// start one.
import { Schema } from "effect"

/** The fresh snapshot after the restore's steps equals the target tree. */
export class Restored extends Schema.TaggedClass<Restored>()("Restored", {}) {}

/**
 * The pre-checks refused and nothing was touched: `why` says which check,
 * or which read failed, and `paths` lists the paths the owner must move,
 * empty when none is to blame (a HEAD that moved, a read that failed).
 */
export class RestoreRefused extends Schema.TaggedClass<RestoreRefused>()(
  "RestoreRefused",
  {
    paths: Schema.Array(Schema.String),
    why: Schema.String,
  },
) {}

/**
 * The steps ran and the fresh snapshot differs from the target: `paths`
 * are the paths that differ, `messages` what each failed step printed.
 */
export class RestoreIncomplete extends Schema.TaggedClass<RestoreIncomplete>()(
  "RestoreIncomplete",
  {
    paths: Schema.Array(Schema.String),
    messages: Schema.Array(Schema.String),
  },
) {}

/**
 * The steps ran and the fresh snapshot could not be taken (a raw-check
 * refusal, a special file, a nested repository, an attribute refusal or a
 * failed read), so nothing shows the tree is right; or it was taken and
 * differs from the target, and the paths that differ could not be read
 * (review F6). `reason` holds the snapshot's failure, a nested
 * repository's paths among it, or both trees, the diff's diagnostic and
 * the steps' messages.
 */
export class RestoreUnverified extends Schema.TaggedClass<RestoreUnverified>()(
  "RestoreUnverified",
  {
    reason: Schema.String,
  },
) {}

/**
 * What the restore's steps came to; see {@link Restored},
 * {@link RestoreIncomplete}, {@link RestoreUnverified}.
 */
export const RestoreResult = Schema.Union([
  Restored,
  RestoreIncomplete,
  RestoreUnverified,
])
/** What the restore's steps came to. */
export type RestoreResult = typeof RestoreResult.Type
