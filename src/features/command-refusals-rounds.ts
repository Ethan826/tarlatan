// The refusals about a session's correction rounds: one tagged reason each,
// apart from the Refusal union.
import { Schema } from "effect"

/**
 * `session close --unconverged` while the session's `corrections` are
 * still below its correction `limit`: a correction may still run, so the
 * session has not failed to converge (v0.2.0 design, "The correction
 * limit").
 */
export class CorrectionsRemain extends Schema.TaggedClass<CorrectionsRemain>()(
  "CorrectionsRemain",
  { corrections: Schema.Int, limit: Schema.Int },
) {}

/**
 * `rounds grant` of `count` rounds while the session's grants already
 * add `granted` rounds: `maxCorrections` plus `granted` plus `count`
 * would pass `Number.MAX_SAFE_INTEGER`, so the correction limit would no
 * longer be exact (coordinator's ruling on dogfood-7, finding F2). The
 * bound is technical only; it sets no product cap on rounds.
 */
export class RoundsLimitUnsafe extends Schema.TaggedClass<RoundsLimitUnsafe>()(
  "RoundsLimitUnsafe",
  { granted: Schema.Int, count: Schema.Int },
) {}

const correctionsExhaustedClass = Schema.TaggedClass<CorrectionsExhausted>()
/**
 * The session already launched `corrections` corrections and reached its
 * correction limit, `limit`: `maxCorrections` (decision P9) plus every
 * round the owner granted. `rounds grant` lifts the limit (v0.2.0 design,
 * "The correction limit").
 */
export class CorrectionsExhausted extends correctionsExhaustedClass(
  "CorrectionsExhausted",
  { corrections: Schema.Int, limit: Schema.Int },
) {}
