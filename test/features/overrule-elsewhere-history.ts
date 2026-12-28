// The histories of the overrule elsewhere's property (dogfood-55, fact
// 4): dogfood-53's generated histories (finding-ledger-history.ts), with
// an overrule elsewhere, `[RulingAdded, FindingOverruledElsewhere]`, put
// where the command would accept one: between two of the history's steps
// and at the end, so always between two complete command batches
// (coordinator ruling R9), of the ledger's findings at that point
// (finding-ledger-oracle.ts), in its order, the first not overruled whose
// overrule the rules allow, given that ledger, as an overrule elsewhere.
// Each overrule is kept with the finding's disposition when it was made.
// Every ruling, inserted or generated, takes the id `nextRulingId` gives
// at its point, and each reference to a generated one follows it
// (coordinator ruling R5).
// Its twin is the same log with every `FindingOverruledElsewhere` left out
// and its `RulingAdded` kept; its mistaken twin has a `FindingOverruled`
// with the same fields in its place, as a rule that counted the event would
// read it.
import { Array as Arr, Option, Schema } from "effect"
import {
  type FindingDisposition,
  type LedgerEntry,
  LedgerFinding,
  LedgerOverruled,
} from "../../src/domain/account-ledger.ts"
import {
  FindingOverruled,
  FindingOverruledElsewhere,
  RulingAdded,
} from "../../src/domain/events.ts"
import { OpId, type RulingId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import { Allowed, allowed } from "../../src/features/command-rules.ts"
import {
  ledgerReviewOf,
  overruleAllowedIn,
} from "../../src/features/overrule-kind.ts"
import { nextRulingId } from "../../src/features/rulings.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { good } from "./command-fixtures.ts"
import { type History, historyOf } from "./finding-ledger-history.ts"
import { ledgerOf } from "./finding-ledger-oracle.ts"
import { sessionId } from "./session-fixtures.ts"

/**
 * An overrule elsewhere put in a history, with what the ledger said, and
 * `at`, the number of the history's own events before it.
 */
export interface Inserted {
  readonly reviewOpId: OpId
  readonly findingId: string
  readonly disposition: FindingDisposition
  readonly at: number
}

/**
 * A history with its overrules elsewhere, each one put in it, and the
 * history they were put in.
 */
export interface ElsewhereHistory {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly inserted: ReadonlyArray<Inserted>
  readonly history: History
}

/**
 * The id `ruling add` or `overrule` gives the next ruling after `events`:
 * `nextRulingId` of the open session (coordinator ruling R5).
 */
export const rulingIdAfter = (
  events: ReadonlyArray<ProjectEvent>,
): Option.Option<RulingId> =>
  Option.map(openSessionOf(foldSession(events).state), nextRulingId)

/**
 * The history `choices` generate, with its overrules elsewhere. Each
 * inserted ruling takes the id `nextRulingId` gives at its point, and each
 * ruling of the generated history is renumbered the same way, with every
 * reference to it, so the whole log is one the commands can write.
 */
export const elsewhereHistoryOf = (
  choices: ReadonlyArray<number>,
): ElsewhereHistory => {
  const history = historyOf(choices)
  const events: Array<ProjectEvent> = []
  const inserted: Array<Inserted> = []
  const renamed = new Map<string, RulingId>()
  let at = 0
  const tryAt = () => {
    const chosen = acceptedAt(history, events)
    const rulingId = rulingIdAfter(events)
    if (Option.isNone(chosen) || Option.isNone(rulingId)) return
    events.push(...batchOf(chosen.value, rulingId.value))
    inserted.push({ ...chosen.value, at })
  }
  history.steps.forEach((step, index) => {
    if (index > 0) tryAt()
    for (const event of step) events.push(renumbered(event, events, renamed))
    at += step.length
  })
  tryAt()
  return { events, inserted, history }
}

/**
 * `event` of the generated history with its ruling ids as the commands
 * would give them after `events`; `renamed` maps each generated id to the
 * id it took.
 */
const renumbered = (
  event: ProjectEvent,
  events: ReadonlyArray<ProjectEvent>,
  renamed: Map<string, RulingId>,
): ProjectEvent => {
  const renamedId = (id: RulingId) => renamed.get(id) ?? id
  if (Schema.is(RulingAdded)(event)) {
    const rulingId = Option.getOrElse(rulingIdAfter(events), () =>
      renamedId(event.rulingId),
    )
    renamed.set(event.rulingId, rulingId)
    return new RulingAdded({
      sessionId: event.sessionId,
      rulingId,
      text: event.text,
      supersedes: Option.map(event.supersedes, renamedId),
      fromTaskRuling: event.fromTaskRuling,
    })
  }
  return Schema.is(FindingOverruled)(event)
    ? new FindingOverruled({
        sessionId: event.sessionId,
        reviewOpId: event.reviewOpId,
        findingId: event.findingId,
        rulingId: renamedId(event.rulingId),
        note: event.note,
      })
    : event
}

/** `events` with every overrule elsewhere left out, its ruling kept. */
export const twinOf = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<ProjectEvent> =>
  events.filter((event) => !Schema.is(FindingOverruledElsewhere)(event))

/** `events` with a `FindingOverruled` for each overrule elsewhere. */
export const mistakenOf = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<ProjectEvent> =>
  events.map((event) =>
    Schema.is(FindingOverruledElsewhere)(event)
      ? new FindingOverruled({
          sessionId: event.sessionId,
          reviewOpId: event.reviewOpId,
          findingId: event.findingId,
          rulingId: event.rulingId,
          note: event.note,
        })
      : event,
  )

/**
 * The overrule elsewhere the command would accept after `events`: of the
 * ledger's findings, the first not overruled that the rules allow so.
 */
const acceptedAt = (
  history: History,
  events: ReadonlyArray<ProjectEvent>,
): Option.Option<Omit<Inserted, "at">> => {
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
  return Option.map(
    Arr.findFirst(findingsOf(entries), (entry) => accepts(entry)),
    (entry) => ({
      reviewOpId: entry.reviewOpId,
      findingId: entry.findingId,
      disposition: entry.disposition,
    }),
  )
}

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

/** The batch `overrule` appends for `chosen`, as ruling `rulingId`. */
const batchOf = (chosen: Omit<Inserted, "at">, rulingId: RulingId) => [
  new RulingAdded({
    sessionId,
    rulingId,
    text: `overrules ${chosen.findingId} elsewhere`,
    supersedes: Option.none(),
  }),
  new FindingOverruledElsewhere({
    sessionId,
    reviewOpId: chosen.reviewOpId,
    findingId: chosen.findingId,
    rulingId,
    note: "answered elsewhere",
  }),
]
