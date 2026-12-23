// The correction limit of a session: the corrections allowed before any
// grant, plus the rounds the owner granted, saturated at the largest safe
// integer.
import { Array as Arr, Number as Num } from "effect"
import type { GrantedRounds } from "../domain/rulings.ts"
import type { OpenSession } from "../domain/session-state.ts"

/**
 * Corrections allowed per session before any grant (plan decision P9);
 * see {@link correctionLimit}.
 */
export const maxCorrections = 2

/**
 * The open session's correction limit (v0.2.0 design, "The correction
 * limit"): {@link maxCorrections} plus the counts of the session's grants
 * of rounds, each an owner's `rounds grant`. Only the open session's own
 * grants count, so a grant never carries into the next session. The
 * design flags the sum as an invented, trivial algorithm.
 *
 * The limit saturates at `Number.MAX_SAFE_INTEGER` (coordinator's ruling
 * on dogfood-7, finding F4). A log tarlatan writes never exceeds it, though
 * it may reach it, since the `GrantRounds` rule refuses a grant that
 * would pass it; a log
 * edited by hand, with grants whose sum passes it, folds to exactly
 * `Number.MAX_SAFE_INTEGER`, so the limit is never inexact and the
 * refusals that carry it still validate.
 */
export const correctionLimit = (session: OpenSession): number =>
  saturated(maxCorrections + roundsGrantedIn(session))

/**
 * The rounds the open session's grants add, the sum of their counts,
 * saturated as {@link correctionLimit} is. A sum past
 * `Number.MAX_SAFE_INTEGER` may be inexact, but it is not below it, so
 * the saturated result is exact.
 */
export const roundsGrantedIn = (session: OpenSession): number =>
  saturated(Num.ReducerSum.combineAll(Arr.map(session.roundsGranted, countOf)))

/**
 * Whether the session launched its last allowed correction, counting its
 * grants.
 */
export const usedEveryCorrection = (session: OpenSession): boolean =>
  session.corrections >= correctionLimit(session)

const countOf = (granted: GrantedRounds): number => granted.count

/** `n`, or `Number.MAX_SAFE_INTEGER` if `n` is larger. */
const saturated = (n: number): number => Num.min(n, Number.MAX_SAFE_INTEGER)
