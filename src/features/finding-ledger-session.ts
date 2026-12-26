// The events the finding ledger reads (dogfood-53, owner ruling R4): only
// the selected session's. An event of the span that names another session
// is left out once, before the ledger reads the events; an event that
// names no session (`Intended`, `Finished`) stays, matched by operation as
// today. Only the ledger reads the span this gives: what the account
// printed before reads the span as it was (ruling 6). Pure and total.
import { Array as Arr, Predicate } from "effect"
import type { LoggedEvent } from "../domain/events.ts"
import type { SessionSpan } from "./account-session.ts"

/** `span` with every event that names another session left out. */
export const ownSpan = (span: SessionSpan): SessionSpan => ({
  ...span,
  events: Arr.filter(span.events, (entry) =>
    namesOnly(span.opened.sessionId, entry),
  ),
})

/** Whether `entry` names session `sessionId` or none. */
const namesOnly = (sessionId: string, entry: LoggedEvent): boolean =>
  !Predicate.hasProperty(entry.event, "sessionId") ||
  entry.event.sessionId === sessionId
