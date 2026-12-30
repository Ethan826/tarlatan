// The steps settle-elsewhere-history.ts puts in between the model's, and
// its oracle's reading of a step (dogfood-56; review my943vyd-qvyyy3 F2):
// dogfood-53's overrule of a record's first finding, as `overrule` writes
// it; an overrule elsewhere the command accepts, of a finding with a
// settlement or of one without, by the choice; and the content of the
// current tree after a step, read from the generated events alone.
import { Array as Arr, Option, Schema } from "effect"
import {
  BackedUp,
  BackUpRequested,
  ChangeRecorded,
  FindingOverruled,
  FindingSettled,
  Finished,
  type FindingsRecorded,
  RetryRequested,
  RulingAdded,
  SnapshotKept,
  StepRetried,
} from "../../src/domain/events.ts"
import type { OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { overruleText } from "../../src/features/rulings.ts"
import { handoffsOf } from "./finding-ledger-history.ts"
import { acceptedAllAt, type Chosen } from "./overrule-elsewhere-accepted.ts"
import { batchOf, rulingIdAfter } from "./overrule-elsewhere-history.ts"
import { overruleTextOf } from "./overrule-elsewhere-text.ts"
import { sessionId } from "./session-fixtures.ts"
import { isUsable } from "./session-model-launch.ts"
import {
  attemptWith,
  type Model,
  type ModelAttempt,
} from "./session-model-state.ts"

/** The owner's note on dogfood-53's overrules. */
const overruleNote = "not needed"

/** The batch of the dogfood-53 overrule of `recorded`'s first finding. */
export const overruleOf = (
  recorded: FindingsRecorded,
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<ProjectEvent> => {
  const first = Arr.head(recorded.findings)
  const next = rulingIdAfter(events)
  if (Option.isNone(first) || Option.isNone(next)) return []
  const { reviewOpId } = recorded
  const rulingId = next.value
  const text = overruleText(reviewOpId, first.value, overruleNote)
  const findingId = first.value.id
  const note = overruleNote
  return [
    new RulingAdded({ sessionId, rulingId, text, supersedes: Option.none() }),
    new FindingOverruled({ sessionId, reviewOpId, findingId, rulingId, note }),
  ]
}

/**
 * The overrule elsewhere put in after `events` by `choice`, of a finding
 * with a settlement on an even choice and of one without on an odd one,
 * where the command accepts such; else the first it accepts.
 */
export const elsewhereAfter = (
  events: ReadonlyArray<ProjectEvent>,
  choice: number,
): ReadonlyArray<ProjectEvent> => {
  const handoffs = handoffsOf(events)
  const accepted = acceptedAllAt({ steps: [], handoffs }, events)
  const settled = (chosen: Chosen) =>
    events.some(
      (event) =>
        Schema.is(FindingSettled)(event) &&
        event.reviewOpId === chosen.reviewOpId &&
        event.findingId === chosen.findingId,
    )
  const preferred = accepted.filter(
    (chosen) => settled(chosen) === (choice % 2 === 0),
  )
  const first = Arr.head([...preferred, ...accepted])
  const rulingId = rulingIdAfter(events)
  if (Option.isNone(first) || Option.isNone(rulingId)) return []
  const history = { events, steps: [], handoffs }
  const text = overruleTextOf(history, events, first.value)
  return batchOf(first.value, rulingId.value, text)
}

/** The request tree a completed restore in `appended` put back. */
const restoredTree = (
  before: Model,
  appended: ReadonlyArray<ProjectEvent>,
): Option.Option<Revision> => {
  const requests = [
    ...appended.filter(Schema.is(BackUpRequested)),
    ...appended.filter(Schema.is(RetryRequested)),
  ]
  const held = Option.map(before.held, (each) => each.request)
  const asked = Option.orElse(Arr.last(requests), () => held)
  return Option.map(asked, (each) => each.tree)
}

/**
 * The end kept in `appended` of an implementation or a correction that
 * ended usable there, in `after`; none when no such attempt ended.
 */
const usableEditEnd = (
  after: Model,
  appended: ReadonlyArray<ProjectEvent>,
): Option.Option<Option.Option<Revision>> => {
  const ended = appended.find(Schema.is(Finished))
  if (ended === undefined) return Option.none()
  if (!Option.exists(attemptWith(after, ended.opId), isUsableEdit))
    return Option.none()
  const kepts = appended.filter(Schema.is(SnapshotKept))
  const kept = kepts.find((each) => keptEndOf(each, ended.opId))
  const tree = Option.map(Option.fromUndefinedOr(kept), (each) => each.tree)
  return Option.some(tree)
}

/** Whether `attempt` is an implementation or a correction that was usable. */
const isUsableEdit = (attempt: ModelAttempt): boolean =>
  attempt.role !== Roles.Reviewer && isUsable(attempt)

/** Whether `kept` keeps the end of attempt `opId`. */
const keptEndOf = (kept: SnapshotKept, opId: OpId): boolean =>
  Schema.is(KeptAtEnd)(kept.point) && kept.point.opId === opId

/**
 * The content of the current tree after `appended`, which `before`'s
 * action appended, given `content` before it: a change's `to`; a completed
 * restore's request tree; a usable implementation's or correction's kept
 * end; else as it was.
 */
export const contentAfter = (
  before: Model,
  after: Model,
  appended: ReadonlyArray<ProjectEvent>,
  content: Option.Option<Revision>,
): Option.Option<Revision> => {
  const change = appended.find(Schema.is(ChangeRecorded))
  if (change !== undefined) return Option.some(change.to)
  const restored = appended.some(
    (event) => Schema.is(BackedUp)(event) || Schema.is(StepRetried)(event),
  )
  if (restored) return restoredTree(before, appended)
  return Option.getOrElse(usableEditEnd(after, appended), () => content)
}
