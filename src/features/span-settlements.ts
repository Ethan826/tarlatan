// The settlements of one session's span with their states (dogfood-56),
// for the readers that have a span rather than the whole log: the finding
// ledger of `status`, `next` and `tl account`, and the account's
// justification. The span's own events are folded from its opening, its
// close left out, so a closed session has the states it had after its
// last event, as an open one has now. Apart from settlement-states.ts so
// the fold it calls never imports its readers. Pure and total.
import { Array as Arr, Option } from "effect"
import type { SettlementShown } from "../domain/settlement-events.ts"
import type { SessionSpan } from "./account-session.ts"
import { ownSpan } from "./finding-ledger-session.ts"
import { openSessionOf } from "./session-phases.ts"
import { settlementsIn } from "./settlement-awaited.ts"
import { foldSession } from "./session.ts"

/**
 * The settlements of `span`'s session in log order, each with its state
 * after the span's last event; none when it recorded none.
 */
export const spanSettlements = (
  span: SessionSpan,
): ReadonlyArray<SettlementShown> =>
  Option.match(
    openSessionOf(
      foldSession([
        span.opened,
        ...Arr.map(ownSpan(span).events, (entry) => entry.event),
      ]).state,
    ),
    { onNone: () => Arr.empty(), onSome: settlementsIn },
  )
