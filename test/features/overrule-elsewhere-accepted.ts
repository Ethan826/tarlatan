// The overrules elsewhere the command would accept at a point of a
// generated history (dogfood-55, fact 4): of the ledger's findings at that
// point (finding-ledger-oracle.ts), in its order, those not overruled whose
// overrule the rules allow, given that ledger, as an overrule elsewhere.
// overrule-elsewhere-history.ts puts in the first; since dogfood-56
// (review my943vyd-qvyyy3 F2) settle-elsewhere-history.ts chooses among
// all of them.
import { Array as Arr, Option, Schema } from "effect"
import {
  type FindingDisposition,
  type LedgerEntry,
  LedgerFinding,
  LedgerOverruled,
} from "../../src/domain/account-ledger.ts"
import { OpId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import { Allowed, allowed } from "../../src/features/command-rules.ts"
import {
  ledgerReviewOf,
  overruleAllowedIn,
} from "../../src/features/overrule-kind.ts"
import { foldSession } from "../../src/features/session.ts"
import { good } from "./command-fixtures.ts"
import type { History } from "./finding-ledger-history.ts"
import { ledgerOf } from "./finding-ledger-oracle.ts"

/** The finding an overrule elsewhere is made of, before it is put in. */
export interface Chosen {
  readonly reviewOpId: OpId
  readonly findingId: string
  readonly disposition: FindingDisposition
}

/**
 * The overrule elsewhere the command would accept after `events`: of the
 * ledger's findings, the first not overruled that the rules allow so.
 */
export const acceptedAt = (
  history: Omit<History, "events">,
  events: ReadonlyArray<ProjectEvent>,
): Option.Option<Chosen> =>
  Option.flatMap(candidatesAt(history, events), ({ findings, accepts }) =>
    Option.map(Arr.findFirst(findings, accepts), chosenOf),
  )

/**
 * Every overrule elsewhere the command would accept after `events`, in
 * the ledger's order: its findings not overruled that the rules allow so.
 */
export const acceptedAllAt = (
  history: Omit<History, "events">,
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<Chosen> =>
  Option.match(candidatesAt(history, events), {
    onNone: () => [],
    onSome: ({ findings, accepts }) => findings.filter(accepts).map(chosenOf),
  })

/**
 * The ledger's findings not overruled after `events`, and whether the
 * rules allow an overrule elsewhere of one; none where the state allows
 * no overrule elsewhere at all.
 */
const candidatesAt = (
  history: Omit<History, "events">,
  events: ReadonlyArray<ProjectEvent>,
) => {
  const { state } = foldSession(events)
  if (!overruleAllowedIn(anyElsewhere)(state)) return Option.none()
  const entries = ledgerOf({ ...history, events }).entries
  const accepts = (entry: LedgerFinding) => {
    const command = new Overrule({
      findingId: entry.findingId,
      reviewOpId: Option.some(entry.reviewOpId),
    })
    const checks = { ...good, ledger: entries }
    return (
      Option.isSome(ledgerReviewOf(state, command)) &&
      Schema.is(Allowed)(allowed(command, state, checks))
    )
  }
  return Option.some({ findings: findingsOf(entries), accepts })
}

/** The overrule elsewhere of `entry`. */
const chosenOf = (entry: LedgerFinding): Chosen => ({
  reviewOpId: entry.reviewOpId,
  findingId: entry.findingId,
  disposition: entry.disposition,
})

/**
 * An overrule elsewhere of no review of the log, which the state rule
 * judges as it judges any: so the ledger is read only where the state
 * allows the command at all.
 */
const anyElsewhere = new Overrule({
  findingId: "F1",
  reviewOpId: Option.some(OpId.make("op-none")),
})

/** The ledger's findings not overruled, in its order. */
const findingsOf = (entries: ReadonlyArray<LedgerEntry>) =>
  entries
    .filter(Schema.is(LedgerFinding))
    .filter((entry) => !Schema.is(LedgerOverruled)(entry.disposition))
