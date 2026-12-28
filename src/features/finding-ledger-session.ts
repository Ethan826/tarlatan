// The events the finding ledger reads (dogfood-53, owner ruling R4): only
// the selected session's. An event of the span that names another session
// is left out once, before the ledger reads the events; an event that
// names no session (`Intended`, `Finished`) stays, matched by operation as
// today. Only the ledger reads the span this gives: what the account
// printed before reads the span as it was (ruling 6). Since dogfood-54,
// also the open session's span, which `status` and `next` build the ledger
// over, and the reports whose handoffs that ledger reads, which they read
// once for every use in a run (dogfood-54 ruling 7). Pure and total.
import { Array as Arr, Option, Predicate } from "effect"
import type { LoggedEvent, ReportRecorded } from "../domain/events.ts"
import { lastSpanOf, type SessionSpan } from "./account-session.ts"
import { ledgerReviews, needsHandoff } from "./finding-ledger-set.ts"

/** `span` with every event that names another session left out. */
export const ownSpan = (span: SessionSpan): SessionSpan => ({
  ...span,
  events: Arr.filter(span.events, (entry) =>
    namesOnly(span.opened.sessionId, entry),
  ),
})

/**
 * The open session's span in `logged`, as `tl account` selects it with no
 * session named (dogfood-54 ruling 4): the last opening, while it has no
 * close; none when no session is open, so a closed session's ledger is
 * `tl account`'s alone. Only the last opening's span is built
 * (dogfood-55 ruling 11, F3).
 */
export const openSpanOf = (
  logged: ReadonlyArray<LoggedEvent>,
): Option.Option<SessionSpan> =>
  Option.filter(lastSpanOf(logged), (span) => Option.isNone(span.closedAt))

/**
 * The report of each review of `span`'s set whose findings come from its
 * handoff, in the set's order: the handoffs the ledger reads.
 */
export const ledgerHandoffReports = (
  span: SessionSpan,
): ReadonlyArray<ReportRecorded> =>
  Arr.map(
    Arr.filter(
      ledgerReviews(Arr.map(ownSpan(span).events, eventOf)),
      needsHandoff,
    ),
    (review) => review.report,
  )

/** A logged event's event. */
const eventOf = (entry: LoggedEvent) => entry.event

/** Whether `entry` names session `sessionId` or none. */
const namesOnly = (sessionId: string, entry: LoggedEvent): boolean =>
  !Predicate.hasProperty(entry.event, "sessionId") ||
  entry.event.sessionId === sessionId
