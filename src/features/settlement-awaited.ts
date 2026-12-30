// What the session's settlements, as the fold left them, answer: the one
// question a command rule asks (dogfood-56 ruling 1), whether a recorded
// finding of a review has a settlement that awaits a review, which lets
// `review` run again before that review's correction; and which
// settlements a brief lists (ruling 14). Apart from settlement-states.ts,
// which the fold builds on, so the phases read the fold's result without
// importing it.
import { Array as Arr, Option, Schema } from "effect"
import type { OpId } from "../domain/ids.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  type FindingSettled,
  isAwaiting,
  SettlementLapsed,
  type SettlementShown,
} from "../domain/settlement-events.ts"
import { recordedFinding } from "./rulings.ts"

/**
 * Whether at least one finding that review `reviewOpId` recorded in
 * `session` has a settlement awaiting a review (ruling 1). A finding with
 * no `FindingsRecorded`, and a settlement in force or lapsed, do not
 * count.
 */
export const someSettlementAwaited = (
  session: OpenSession,
  reviewOpId: OpId,
): boolean =>
  Arr.some(
    settlementsIn(session),
    (shown) =>
      shown.settled.reviewOpId === reviewOpId &&
      isAwaiting(shown.state) &&
      Option.isSome(
        recordedFinding(session, reviewOpId, shown.settled.findingId),
      ),
  )

/**
 * The settlements a review's or a correction's brief lists under their
 * changes (dogfood-56 ruling 14), in log order: those whose change is in
 * the current change list, the tree the brief is about, so not lapsed,
 * and whose finding no overrule of either kind names.
 */
export const briefSettlementsOf = (
  session: OpenSession,
): ReadonlyArray<FindingSettled> =>
  Arr.map(
    Arr.filter(
      settlementsIn(session),
      (shown) => !shown.overruled && !isLapsed(shown.state),
    ),
    (shown) => shown.settled,
  )

/** The session's settlements; none when it has no such field. */
export const settlementsIn = (
  session: OpenSession,
): ReadonlyArray<SettlementShown> =>
  Option.getOrElse(Option.fromUndefinedOr(session.settlements), () =>
    Arr.empty(),
  )

/** Whether a settlement's state is lapsed. */
const isLapsed = Schema.is(SettlementLapsed)
