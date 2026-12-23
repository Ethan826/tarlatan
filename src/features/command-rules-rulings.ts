// The rules of the ruling, overrule and rounds commands: what a ruling, a
// finding or a grant must show, apart from the review and close rules.
import { Array as Arr, Option, Schema } from "effect"
import type { OpId } from "../domain/ids.ts"
import type {
  AddRuling,
  GrantRounds,
  Overrule,
} from "../domain/session-commands.ts"
import { AwaitingHandoff, type OpenSession } from "../domain/session-state.ts"
import { Refusal } from "./command-refusals.ts"
import { isOverruled, recordedFinding, rulingOf } from "./rulings.ts"
import { awaitsCorrection, openSessionOf } from "./session-phases.ts"
import { correctionLimit, roundsGrantedIn } from "./correction-limit.ts"
import { type Rule } from "./command-checks.ts"
import {
  FindingNotRecorded,
  FindingOverruledAlready,
  ReviewNotAwaited,
  RulingSuperseded,
  RulingUnknown,
} from "./command-refusals-rulings.ts"
import { RoundsLimitUnsafe } from "./command-refusals-rounds.ts"

/**
 * `ruling add --supersedes`: the ruling it names was recorded in this
 * session and is not already superseded. Nothing to judge without
 * `--supersedes` or with no session open, where the state rule refuses.
 */
export const supersedable =
  (add: AddRuling): Rule =>
  (state) =>
    Option.match(Option.product(openSessionOf(state), add.supersedes), {
      onNone: () => Arr.empty(),
      onSome: ([session, rulingId]) =>
        Option.match(rulingOf(session, rulingId), {
          onNone: () => [new RulingUnknown({ rulingId })],
          onSome: (ruling) =>
            Option.isSome(ruling.supersededBy)
              ? [new RulingSuperseded({ rulingId })]
              : Arr.empty(),
        }),
    })

/**
 * `overrule`: a qualified id names the review awaiting its handoff, else
 * `ReviewNotAwaited` alone, naming both reviews (dogfood-14 owner ruling
 * 6); then that review recorded the finding in its `FindingsRecorded`,
 * and the finding is not already overruled. Judged only while a review
 * that asked for changes awaits its handoff; in any other state the state
 * rule alone refuses, a qualified id included.
 */
export const overrulable =
  (overrule: Overrule): Rule =>
  (state) =>
    Schema.is(AwaitingHandoff)(state) && awaitsCorrection(state)
      ? Option.match(
          Option.filter(overrule.reviewOpId, (named) => named !== state.opId),
          {
            onNone: () =>
              findingRefusals(state.session, state.opId, overrule.findingId),
            onSome: (named) => [
              new ReviewNotAwaited({
                reviewOpId: named,
                awaitedOpId: state.opId,
              }),
            ],
          },
        )
      : Arr.empty()

/**
 * `rounds grant`: the raised correction limit, {@link
 * features/correction-limit!maxCorrections} plus the session's granted rounds
 * plus the grant's count, stays within `Number.MAX_SAFE_INTEGER`, so every
 * limit the log can fold to is exact. It compares the count with the room left,
 * a difference of safe integers, so the comparison is exact too. Nothing to
 * judge with no session open, where the state rule refuses.
 */
export const exactLimit =
  (grant: GrantRounds): Rule =>
  (state) =>
    Option.match(openSessionOf(state), {
      onNone: () => Arr.empty(),
      onSome: (session) =>
        grant.count > Number.MAX_SAFE_INTEGER - correctionLimit(session)
          ? [
              new RoundsLimitUnsafe({
                granted: roundsGrantedIn(session),
                count: grant.count,
              }),
            ]
          : Arr.empty(),
    })

/**
 * Why finding `findingId` of review `reviewOpId` may not be overruled; none
 * when it may.
 */
const findingRefusals = (
  session: OpenSession,
  reviewOpId: OpId,
  findingId: string,
): ReadonlyArray<Refusal> =>
  Option.isNone(recordedFinding(session, reviewOpId, findingId))
    ? [new FindingNotRecorded({ findingId })]
    : isOverruled(session, reviewOpId, findingId)
      ? [new FindingOverruledAlready({ findingId })]
      : Arr.empty()
