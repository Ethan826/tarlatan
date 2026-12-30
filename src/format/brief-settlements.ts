// What a brief says under a logged change about the findings the change
// settles (dogfood-56 ruling 14): each finding's qualified id, its summary
// quoted and the evidence quoted, and, in a review's brief, the request to
// check that the change fixes them and to raise a finding where it does
// not. Both the changes section and the earlier section list them so, and
// they are text the brief's limit counts and never shortens. Features
// chooses which settlements a brief lists (`briefSettlementsOf`); a change
// with none is printed as before.
import { Array as Arr, Option, String } from "effect"
import { qualifiedFindingId } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { reversiblyPrintable } from "../domain/printable.ts"
import { type Role, Roles } from "../domain/roles.ts"
import type { FindingSettled } from "../domain/settlement-events.ts"
import { lineBreak, quoted } from "./brief-layout.ts"

/** What carries the settlements a brief lists: its logged changes. */
export interface Carrying {
  readonly settlements?: ReadonlyArray<FindingSettled>
}

/** The line before a change's settled findings. */
const settlesLead = "This change was logged as fixing these findings:"

/** The review brief's request after a change's settled findings. */
const checkRequest = String.ReducerConcat.combineAll([
  "Check that this change fixes each finding above in this tree. Where it\n",
  "does not, raise a finding that says so.",
])

/**
 * The paragraphs under change `changeOpId` on the findings it settles
 * among `settlements`, in log order, for the brief of `reader`, whose
 * request follows them in a reviewer's brief; none when it settles none
 * listed.
 */
export const settlementParagraphs = (
  changeOpId: OpId,
  settlements: ReadonlyArray<FindingSettled>,
  reader: Role,
): ReadonlyArray<string> =>
  Arr.match(
    Arr.filter(settlements, (settled) => settled.changeOpId === changeOpId),
    {
      onEmpty: () => Arr.empty(),
      onNonEmpty: (listed) => [
        Arr.join(
          Arr.prepend(Arr.map(listed, settledLine), settlesLead),
          lineBreak,
        ),
        ...(reader === Roles.Reviewer ? [checkRequest] : Arr.empty()),
      ],
    },
  )

/**
 * The settlements a brief's logged changes carry, which both its changes
 * section and its earlier section list; none when it was given no changes
 * or no settlement.
 */
export const listedSettlements = (
  logged?: Carrying,
): ReadonlyArray<FindingSettled> =>
  Option.getOrElse(
    Option.flatMap(Option.fromUndefinedOr(logged), (given) =>
      Option.fromUndefinedOr(given.settlements),
    ),
    () => Arr.empty(),
  )

/**
 * One settled finding: its qualified id, printed reversibly as `tl
 * account` prints it so that no id breaks or forges a line, and its
 * summary and evidence quoted.
 */
const settledLine = (settled: FindingSettled): string =>
  String.ReducerConcat.combineAll([
    "- ",
    reversiblyPrintable(
      qualifiedFindingId(settled.reviewOpId, settled.findingId),
    ),
    `: ${quoted(settled.summary)}; evidence: ${quoted(settled.evidence)}`,
  ])
