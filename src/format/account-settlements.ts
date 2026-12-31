// What `tl account`'s justification says of a finding beyond whether a
// correction answered it: overruled with its ruling, or not, and since
// dogfood-56 (ruling 13) every settlement of the finding in log order, each
// with its change and its state, an awaiting one with its reason when it
// has one (dogfood-57 ruling 2); and on a logged change's row, one line
// for each finding the change was logged as settling, with the evidence.
// "no settlement recorded" is printed only for an answered finding with no
// `FindingSettled`. Apart from account-justification.ts so that module
// stays within its length. Text is written reversibly, as everywhere in
// the account.
import { Array as Arr, Match, Option, String as Str } from "effect"
import type {
  ChangeJustified,
  OverruleShown,
  ShownFinding,
} from "../domain/account-justification.ts"
import type {
  ChangeSettles,
  SettlementMark,
} from "../domain/account-settlements.ts"
import { reversiblyPrintable } from "../domain/printable.ts"
import type { SettlementState } from "../domain/settlement-events.ts"
import { notCountedText } from "./settlement-not-counted.ts"

/** The finding's overrule with its ruling, or that it was not overruled. */
export const overruledText = (finding: ShownFinding): string =>
  Option.match(finding.overruled, {
    onNone: () => notOverruled(finding),
    onSome: overruleText,
  })

/**
 * The settlements of a finding's line, after its status; nothing when it
 * has none.
 */
export const settlementsText = (finding: ShownFinding): string =>
  Option.match(Option.fromUndefinedOr(finding.settlements), {
    onNone: () => Str.empty,
    onSome: (marks) =>
      `; settled by ${Arr.join(Arr.map(marks, markText), ", ")}`,
  })

/**
 * A change row's lines on the findings it settles, each after the row's
 * `lead`; none when it settles none.
 */
export const settlesLines = (
  lead: string,
  change: ChangeJustified,
): ReadonlyArray<string> =>
  Arr.map(settlesOf(change), (settles) =>
    Str.ReducerConcat.combineAll([
      `${lead}: settles ${reversiblyPrintable(settles.qualifiedId)}; `,
      `evidence: ${reversiblyPrintable(settles.evidence)}`,
    ]),
  )

/** The findings a change's row lists as settled by it; none when none. */
const settlesOf = (change: ChangeJustified): ReadonlyArray<ChangeSettles> =>
  Option.getOrElse(Option.fromUndefinedOr(change.settles), () => Arr.empty())

/**
 * A finding not overruled: an answered one with no `FindingSettled` has
 * no settlement recorded.
 */
const notOverruled = (finding: ShownFinding): string =>
  Option.isSome(finding.answeredBy) &&
  Option.isNone(Option.fromUndefinedOr(finding.settlements))
    ? "; not overruled; no settlement recorded"
    : "; not overruled"

/** An overrule with its ruling. */
const overruleText = (overrule: OverruleShown): string =>
  Str.ReducerConcat.combineAll([
    `; overruled, ruling ${overrule.rulingId}: `,
    `${reversiblyPrintable(overrule.ruling)}; note: `,
    reversiblyPrintable(overrule.note),
  ])

/** One settlement: its change and its state. */
const markText = (mark: SettlementMark): string =>
  `change ${mark.changeOpId} (${stateWords(mark.state)})`

/** What a settlement's state reads. */
const stateWords = (state: SettlementState): string =>
  Match.valueTags(state, {
    SettlementInForce: (inForce) => `in force, review ${inForce.reviewOpId}`,
    SettlementAwaiting: (awaiting) =>
      `awaiting a review${notCountedText(awaiting.notCounted)}`,
    SettlementLapsed: () => "lapsed",
  })
