// Questions about an open session's owner rulings and overrules (v0.2.0
// design, "Commands and events", "Closing after overrules"): the id the
// next ruling takes, the findings a review recorded, which of them are
// overruled, and the text of the ruling an overrule adds. A finding is
// named by its review's opId and its finding id together, since finding
// ids repeat across reviews. Pure; the command rules, the phases and
// Program ask these.
import { Array as Arr, Option, Schema, String as Str } from "effect"
import {
  FindingOverruledElsewhere,
  type LoggedEvent,
  LogPosition,
} from "../domain/events.ts"
import type { Finding, Findings } from "../domain/findings.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { type OpId, RulingId } from "../domain/ids.ts"
import type { Ruling } from "../domain/rulings.ts"
import type { OpenSession } from "../domain/session-state.ts"
import type { SessionSpan } from "./account-session.ts"
import { openSpanOf, ownSpan } from "./finding-ledger-session.ts"

/**
 * The id the next ruling of `session` takes: `R` and one more than the
 * number of rulings recorded so far, so `R1` first. Every `RulingAdded`
 * of the session counts, those an `overrule` added included (owner
 * ruling 2, dogfood-6b).
 */
export const nextRulingId = (session: OpenSession): RulingId =>
  RulingId.make(`R${String(Arr.length(session.rulings) + 1)}`)

/** The ruling `id` of `session`, if it was recorded. */
export const rulingOf = (
  session: OpenSession,
  id: RulingId,
): Option.Option<Ruling> =>
  Arr.findFirst(session.rulings, (ruling) => ruling.id === id)

/**
 * The findings review `reviewOpId` recorded in `session`, in the
 * reviewer's order. None when the review recorded no `FindingsRecorded`:
 * an unusable review, or one run before dogfood-6.
 */
export const recordedFindings = (
  session: OpenSession,
  reviewOpId: OpId,
): Option.Option<Findings> =>
  Option.map(
    Arr.findLast(
      session.findings,
      (recorded) => recorded.reviewOpId === reviewOpId,
    ),
    (recorded) => recorded.findings,
  )

/** Finding `findingId` as review `reviewOpId` recorded it, if it did. */
export const recordedFinding = (
  session: OpenSession,
  reviewOpId: OpId,
  findingId: string,
): Option.Option<Finding> =>
  Option.flatMap(recordedFindings(session, reviewOpId), (findings) =>
    Arr.findFirst(findings, (finding) => finding.id === findingId),
  )

/**
 * Whether finding `findingId` of review `reviewOpId` is overruled. The
 * same id in another review does not count. An overrule stands once
 * recorded: superseding its ruling does not undo it (owner ruling,
 * dogfood-6b).
 */
export const isOverruled = (
  session: OpenSession,
  reviewOpId: OpId,
  findingId: string,
): boolean =>
  Arr.some(
    session.overrules,
    (overrule) =>
      overrule.reviewOpId === reviewOpId && overrule.findingId === findingId,
  )

/**
 * Whether review `reviewOpId` recorded at least one finding and every
 * one of them is overruled: the condition under which a review that
 * asked for changes allows `close --finished` (owner ruling 1,
 * 2026-11-25). False for a review with no findings recorded.
 */
export const everyFindingOverruled = (
  session: OpenSession,
  reviewOpId: OpId,
): boolean =>
  Option.exists(
    recordedFindings(session, reviewOpId),
    (findings) =>
      Arr.isReadonlyArrayNonEmpty(findings) &&
      Arr.every(findings, (finding) =>
        isOverruled(session, reviewOpId, finding.id),
      ),
  )

/**
 * Whether at least one finding review `reviewOpId` recorded is overruled:
 * the condition under which `review` may run again on the reviewed tree
 * (design, "Closing after overrules").
 */
export const someFindingOverruled = (
  session: OpenSession,
  reviewOpId: OpId,
): boolean =>
  Option.exists(recordedFindings(session, reviewOpId), (findings) =>
    Arr.some(findings, (finding) =>
      isOverruled(session, reviewOpId, finding.id),
    ),
  )

/**
 * The rulings of `session` that overrule a finding of review
 * `reviewOpId`, in the session's order: those an overrule during its
 * correction cites, and since dogfood-55 (ruling 8) those a
 * `FindingOverruledElsewhere` in the open session's span of `events`
 * cites. A
 * finding is matched by its review and the ruling's id, never by the
 * finding's short id, which repeats across reviews.
 */
export const rulingsOn = (
  session: OpenSession,
  events: ReadonlyArray<ProjectEvent>,
  reviewOpId: OpId,
): ReadonlyArray<Ruling> => {
  const cited = Arr.map(
    Arr.filter(
      [...session.overrules, ...elsewhereIn(session, events)],
      (overrule) => overrule.reviewOpId === reviewOpId,
    ),
    (overrule) => overrule.rulingId,
  )
  return Arr.filter(session.rulings, (ruling) => Arr.contains(cited, ruling.id))
}

/**
 * The text of the ruling an overrule adds (owner ruling 3, dogfood-6b):
 * `Finding <id> of review <reviewOpId> is overruled: <note> (the
 * finding: <summary>)`, with the note and the finding's summary exactly
 * as given.
 */
export const overruleText = (
  reviewOpId: OpId,
  finding: Finding,
  note: string,
): string =>
  Str.ReducerConcat.combineAll([
    `Finding ${finding.id} of review ${reviewOpId} is overruled: `,
    `${note} (the finding: ${finding.summary})`,
  ])

/**
 * The overrules elsewhere of `session` in its own span of `events`, the
 * open session's span by the rules the ledger reads it by
 * ({@link openSpanOf}, {@link ownSpan}), in log order. An earlier span of
 * the same session id, whose ruling ids repeat, is never read (dogfood-55,
 * review my6kbe5p-e48kp6 F4).
 */
const elsewhereIn = (
  session: OpenSession,
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<FindingOverruledElsewhere> =>
  Arr.filter(
    Arr.filter(
      Arr.flatMap(Option.toArray(openSpanOf(loggedOf(events))), spanEvents),
      Schema.is(FindingOverruledElsewhere),
    ),
    (overrule) => overrule.sessionId === session.opened.sessionId,
  )

/** The events of `span`'s own session, its opening left out. */
const spanEvents = (span: SessionSpan): ReadonlyArray<ProjectEvent> =>
  Arr.map(ownSpan(span).events, (entry) => entry.event)

/** `events` numbered as a log from 1, for the span rules. */
const loggedOf = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<LoggedEvent> =>
  Arr.map(events, (event, index) => ({
    position: LogPosition.make(index + 1),
    event,
  }))
