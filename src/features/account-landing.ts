// `tl account --to <rev>`'s comparison (dogfood-40b2 ruling 4): the landed
// commit's own diff against the session's base-to-final diff, path by path
// and by content. Each path the commit changes is marked "landed, not in
// the session" when the session did not change it, a path changed and
// restored (net zero) among them, or left it in another state; two states
// are one when mode and object id both match, and absent is a state. So
// other commits on a branch that moved are never blamed, and a path both
// changed to other content is never missed. The comparison is made only on
// a verified final tree. Pure and total.
import { Array as Arr, HashMap, Option, Order, Result, Schema } from "effect"
import { SelfCheckResults } from "../domain/account-vocabularies.ts"
import {
  type LandedPath,
  type Landing,
  LandingCompared,
  LandingNotCompared,
} from "../domain/account-landing.ts"
import type { Account, PathTransition } from "../domain/account.ts"
import type { Revision } from "../domain/ids.ts"
import {
  type PathState,
  type PathStep,
  pathSteps,
  sameState,
} from "./account-check.ts"
import { accountWith } from "./account-rebuilt.ts"
import { shownTransitions } from "./account-transitions.ts"
import type { LinkRead } from "./account.ts"

/** A path and its state after the last change of it. */
type PathEnd = readonly [string, PathState]

/** Why a landing is not compared when the account has no verified tree. */
export const unverifiedTree =
  "the account has no verified final tree; it is incomplete"

/** Why a landing is not compared when the commit has no parent. */
export const noParent = "the commit has no parent"

/**
 * Whether `account`'s final tree is verified, so a landing may be compared
 * with it: the walk reached it and the self-check passed.
 */
export const landingComparable = (account: Account): boolean =>
  Option.isSome(account.finalTree) &&
  account.selfCheck === SelfCheckResults.Passed

/**
 * The comparison of commit `revision`'s own diff, as `commit` read it, with
 * the session's base-to-final changes `session` (see the module comment);
 * a read that failed, or that shows a changed gitlink, is not compared.
 */
export const comparedLanding = (
  revision: Revision,
  session: ReadonlyArray<PathTransition>,
  commit: LinkRead,
): Landing =>
  Result.match(Result.flatMap(commit, shownTransitions), {
    onFailure: (failed) =>
      new LandingNotCompared({ revision, detail: failed.detail }),
    onSuccess: (landed) =>
      new LandingCompared({ revision, paths: outside(session, landed) }),
  })

/**
 * `account` with `landing`; a landing not compared leaves it incomplete
 * (ruling 4).
 */
export const withLanding = (account: Account, landing: Landing): Account =>
  accountWith(account, {
    landing: Option.some(landing),
    complete: account.complete && Schema.is(LandingCompared)(landing),
  })

/**
 * Each path `landed` changed that `session` did not, or to another state,
 * in path order, with both states.
 */
const outside = (
  session: ReadonlyArray<PathTransition>,
  landed: ReadonlyArray<PathTransition>,
): ReadonlyArray<LandedPath> => {
  const sessionEnds = endsOf(session)
  const ends = Arr.sort(Arr.fromIterable(endsOf(landed)), byPath)
  return Arr.map(
    Arr.filter(ends, isOutside(sessionEnds)),
    landedPath(sessionEnds),
  )
}

/** Each path's state after the last of `transitions` that changed it. */
const endsOf = (
  transitions: ReadonlyArray<PathTransition>,
): HashMap.HashMap<string, PathState> =>
  Arr.reduce(
    Arr.flatMap(transitions, pathSteps),
    HashMap.empty<string, PathState>(),
    endStep,
  )

/** The ends after one more step. */
const endStep = (
  ends: HashMap.HashMap<string, PathState>,
  step: PathStep,
): HashMap.HashMap<string, PathState> =>
  HashMap.set(ends, step.path, step.after)

/** A path end's path. */
const pathOf = ([path]: PathEnd): string => path

/** Path ends in path order. */
const byPath = Order.mapInput(Order.String, pathOf)

/**
 * Whether a path the commit left in `state` is outside the session: the
 * session did not change it, or left it in another state.
 */
const isOutside =
  (sessionEnds: HashMap.HashMap<string, PathState>) =>
  ([path, state]: PathEnd): boolean =>
    Option.match(HashMap.get(sessionEnds, path), {
      onNone: () => true,
      onSome: (left) => !sameState(left, state),
    })

/** A path landed outside the session, with both states. */
const landedPath =
  (sessionEnds: HashMap.HashMap<string, PathState>) =>
  ([path, state]: PathEnd): LandedPath => ({
    path,
    landed: state,
    session: HashMap.get(sessionEnds, path),
  })
