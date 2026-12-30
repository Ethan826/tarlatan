// The histories of the overrule elsewhere's property (dogfood-55, fact
// 4): dogfood-53's generated histories (finding-ledger-history.ts), with
// an overrule elsewhere, `[RulingAdded, FindingOverruledElsewhere]`, put
// where the command would accept one: between two of the history's steps
// and at the end, so always between two complete command batches
// (coordinator ruling R9), of the ledger's findings at that point, the
// first one the command accepts (overrule-elsewhere-accepted.ts).
// Each overrule is kept with the finding's disposition when it was made,
// and its ruling holds the text `overrule` writes (overrule-elsewhere-
// text.ts; review my6mm57i-qdhfyb F2). The first, third and every other
// overrule's ruling is then superseded by a `ruling add --supersedes`,
// where the rules allow it, so a superseded ruling is judged (review
// my6mm57i-qdhfyb F1).
// Every ruling, inserted or generated, takes the id `nextRulingId` gives
// at its point, and each reference to a generated one follows it
// (coordinator ruling R5).
// Its twin is the same log with every `FindingOverruledElsewhere` left out
// and its `RulingAdded` kept; its mistaken twin has a `FindingOverruled`
// with the same fields in its place, as a rule that counted the event would
// read it.
import { Option, Schema } from "effect"
import type { FindingDisposition } from "../../src/domain/account-ledger.ts"
import {
  FindingOverruled,
  FindingOverruledElsewhere,
  RulingAdded,
} from "../../src/domain/events.ts"
import { supersedingOf } from "./overrule-elsewhere-cases.ts"
import { elsewhereNote, overruleTextOf } from "./overrule-elsewhere-text.ts"
import type { OpId, RulingId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { nextRulingId } from "../../src/features/rulings.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { acceptedAt } from "./overrule-elsewhere-accepted.ts"
import { type History, historyOf } from "./finding-ledger-history.ts"
import { sessionId } from "./session-fixtures.ts"

/**
 * An overrule elsewhere put in a history, with what the ledger said,
 * `at`, the number of the history's own events before it, and whether a
 * `ruling add --supersedes` of its ruling follows it in the same place.
 */
export interface Inserted {
  readonly reviewOpId: OpId
  readonly findingId: string
  readonly disposition: FindingDisposition
  readonly at: number
  readonly superseded: boolean
}

/** The finding an overrule elsewhere is made of, before it is put in. */
type Chosen = Omit<Inserted, "at" | "superseded">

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
    const text = overruleTextOf(history, events, chosen.value)
    events.push(...batchOf(chosen.value, rulingId.value, text))
    const supersedes = inserted.length % 2 === 0
    const superseding = supersedes ? supersedingOf(events, rulingId.value) : []
    events.push(...superseding)
    inserted.push({ ...chosen.value, at, superseded: superseding.length > 0 })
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

/** The batch `overrule` appends for `chosen`, as ruling `rulingId`. */
export const batchOf = (chosen: Chosen, rulingId: RulingId, text: string) => [
  new RulingAdded({
    sessionId,
    rulingId,
    text,
    supersedes: Option.none(),
  }),
  new FindingOverruledElsewhere({
    sessionId,
    reviewOpId: chosen.reviewOpId,
    findingId: chosen.findingId,
    rulingId,
    note: elsewhereNote,
  }),
]
