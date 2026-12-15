// `tl account --to <rev>` (dogfood-40b2 ruling 4): the landed commit's own
// diff, `rev^..rev`, compared with the session's base-to-final diff path by
// path and by content. A path the commit changes that the session did not,
// or to another state, is "landed, not in the session"; nothing else is.
// With no verified final tree the comparison is not made. A revision that
// does not resolve to a commit is refused.
import { Schema } from "effect"
import { Revision } from "./ids.ts"

/**
 * A path's state after a change: its mode and object id, the mode
 * `000000` when the path is absent, so a deletion equals a deletion.
 */
export const LandedState = Schema.Struct({
  mode: Schema.String,
  id: Schema.String,
})
/** A path's state; see {@link LandedState}. */
export type LandedState = typeof LandedState.Type

/**
 * A path landed, not in the session: its state after the commit, and its
 * state after the session, none when the session did not change it.
 */
export const LandedPath = Schema.Struct({
  path: Schema.String,
  landed: LandedState,
  session: Schema.OptionFromOptionalKey(LandedState),
})
/** A path landed outside the session; see {@link LandedPath}. */
export type LandedPath = typeof LandedPath.Type

/**
 * The comparison with commit `revision`, a full id: each path it changed
 * that the session did not, or to another state, in path order.
 */
export class LandingCompared extends Schema.TaggedClass<LandingCompared>()(
  "LandingCompared",
  { revision: Revision, paths: Schema.Array(LandedPath) },
) {}

const landingNotComparedClass = Schema.TaggedClass<LandingNotCompared>()

/**
 * The comparison with commit `revision` was not made, for `detail`: the
 * account has no verified final tree, or the commit's diff could not be
 * read. The account is incomplete.
 */
export class LandingNotCompared extends landingNotComparedClass(
  "LandingNotCompared",
  { revision: Revision, detail: Schema.String },
) {}

/** The landing's comparison; see the members. */
export const Landing = Schema.Union([LandingCompared, LandingNotCompared])
/** The landing's comparison; see {@link Landing}. */
export type Landing = typeof Landing.Type

/**
 * `tl account --to <revision>` named something that does not resolve to
 * one commit, for `reason`: a refusal, printed and exited as every refusal.
 */
export class LandingRefused extends Schema.TaggedError<LandingRefused>()(
  "LandingRefused",
  { revision: Schema.String, reason: Schema.String },
) {}
