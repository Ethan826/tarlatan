// Shared step of the session-command tests: a Claude quota hold in the log.
// Split from session-commands.test.ts; its full header is in
// session-commands-open.test.ts.
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { HoldCreated } from "../../src/domain/events.ts"
import { Quota } from "../../src/domain/holds.ts"
import { LedgerSeq } from "../../src/domain/ids.ts"

export const claudeQuota = new HoldCreated({
  hold: new Quota({
    provider: Clients.Claude,
    windows: [],
    heldMono: Option.none(),
    ledgerSeq: LedgerSeq.make(1),
  }),
})
