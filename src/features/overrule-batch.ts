// The batch `overrule` appends (dogfood-55 ruling 8): the `RulingAdded`
// with today's text and the overrule that cites it, of the kind
// overrule-kind.ts decides. Apart from that module so it stays within its
// length. Pure and total.
import { Array as Arr, Match, Option } from "effect"
import {
  FindingOverruled,
  FindingOverruledElsewhere,
  type OverruleAppended,
  RulingAdded,
} from "../domain/events.ts"
import type { Finding, Findings } from "../domain/findings.ts"
import type { OverruleKind } from "./overrule-kind.ts"
import { nextRulingId, overruleText, recordedFinding } from "./rulings.ts"

/**
 * The two events an overrule appends in one batch (ruling 8): the
 * `RulingAdded` with today's text, and the overrule that cites it.
 */
export interface OverruleBatch {
  readonly ruling: RulingAdded
  readonly overruled: OverruleAppended
}

/**
 * The batch `overrule` appends for `kind`, with the owner's `note`: the
 * ruling quoting the finding's summary (`overruleText`), and
 * `FindingOverruled` for the awaited review's recorded finding or
 * `FindingOverruledElsewhere` for a finding of `listed`, the named
 * review's findings as the ledger reads them. None when the finding is not
 * there, which the rules refuse first.
 */
export const overruleBatch = (
  kind: OverruleKind,
  note: string,
  listed: Findings,
): Option.Option<OverruleBatch> =>
  Option.map(findingOf(kind, listed), (finding) => {
    const rulingId = nextRulingId(kind.session)
    const { sessionId } = kind.session.opened
    const fields = {
      sessionId,
      reviewOpId: kind.reviewOpId,
      findingId: finding.id,
      rulingId,
      note,
    }
    return {
      ruling: new RulingAdded({
        sessionId,
        rulingId,
        text: overruleText(kind.reviewOpId, finding, note),
        supersedes: Option.none(),
      }),
      overruled: Match.valueTags(kind, {
        OverruleAwaited: (): OverruleAppended => new FindingOverruled(fields),
        OverruleElsewhere: (): OverruleAppended =>
          new FindingOverruledElsewhere(fields),
      }),
    }
  })

/** The finding `kind` names: recorded, or among `listed`. */
const findingOf = (
  kind: OverruleKind,
  listed: Findings,
): Option.Option<Finding> =>
  Match.valueTags(kind, {
    OverruleAwaited: (awaited) =>
      recordedFinding(awaited.session, awaited.reviewOpId, awaited.findingId),
    OverruleElsewhere: (elsewhere) =>
      Arr.findFirst(listed, (finding) => finding.id === elsewhere.findingId),
  })
