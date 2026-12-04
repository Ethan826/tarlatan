// The readers of what a production run recorded: what the fake clients
// wrote, the log's events and the ledger's rows.
// Split from production-harness.ts; its full header is in
// production-harness-clients.ts.
import { Array as Arr, Effect } from "effect"
import { existsSync, readFileSync } from "node:fs"
import { LogPosition } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import type { LedgerSnapshot } from "../../src/domain/ledger.ts"
import { openLedger } from "../../src/runtime/ledger-sqlite.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { type Layout, ledgerBusyMillis } from "./production-harness-layout.ts"

/**
 * What a fake client recorded under `name`, or undefined when it recorded
 * nothing.
 */
export const recorded = (layout: Layout, name: string): string | undefined =>
  existsSync(`${layout.record}/${name}`)
    ? readFileSync(`${layout.record}/${name}`, "utf8")
    : undefined

/**
 * Every event in the layout's project log, in order; none when there is no log
 * (dogfood-18).
 */
export const loggedEvents = (
  layout: Layout,
): Effect.Effect<ReadonlyArray<ProjectEvent>, unknown> =>
  existsSync(`${layout.state}/log.sqlite`)
    ? Effect.scoped(
        Effect.flatMap(
          openProjectLog(`${layout.state}/log.sqlite`, ledgerBusyMillis),
          (log) =>
            Effect.map(
              log.readFrom(LogPosition.make(0)),
              Arr.map((entry) => entry.event),
            ),
        ),
      )
    : Effect.succeed([])

/** The ledger file production opens for `layout`. */
export const ledgerPath = (layout: Layout) =>
  `${layout.ledgerDir}/ledger.sqlite`

/** The rows of a ledger snapshot, in seq order. */
const rowsOf = (snapshot: LedgerSnapshot) =>
  snapshot.entries.map((entry) => entry.row)

/** Every row of the ledger at `path`, in seq order. */
export const ledgerRowsAt = (path: string) =>
  Effect.scoped(
    Effect.flatMap(openLedger(path, ledgerBusyMillis), (ledger) =>
      ledger.transact((tx) => Effect.map(tx.read, rowsOf)),
    ),
  )
