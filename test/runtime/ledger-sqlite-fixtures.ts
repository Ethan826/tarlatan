// Shared steps of the SQLite ledger tests: the busy wait, a grant, a charge and
// a reading, a removed directory, an append and the rows a store holds.
// Split from ledger-sqlite.test.ts; its full header is in
// ledger-sqlite.test.ts.
import { Array as Arr, Effect, Option } from "effect"
import { rmSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { GrantId, OpId, ProjectId } from "../../src/domain/ids.ts"
import {
  type LedgerSnapshot,
  type LedgerStore,
} from "../../src/domain/ledger.ts"
import {
  Charged,
  Grant,
  type LedgerRow,
  ReadingRow,
} from "../../src/domain/ledger-rows.ts"
import { Windows } from "../../src/domain/window.ts"

export const busyMillis = 50

const fiveHour = [{ window: Windows.FiveHour, points: 15 }]

export const grant = (id: string) =>
  new Grant({
    grantId: GrantId.make(id),
    project: ProjectId.make("alpha"),
    opId: OpId.make(`op-${id}`),
    provider: Clients.Claude,
    points: fiveHour,
    issuedAt: 1_000,
  })

export const charged = (id: string) =>
  new Charged({ grantId: GrantId.make(id), endedAt: 2_000, points: fiveHour })

export const reading = new ReadingRow({
  provider: Clients.Claude,
  window: Windows.FiveHour,
  usedPercent: 10,
  resetsAt: Option.some(9_000),
  observedAt: 1_500,
  observedMono: Option.none(),
  source: "claudeRateLimitEvent",
})

export const removeDir = (dir: string) =>
  Effect.sync(() => {
    rmSync(dir, { recursive: true, force: true })
  })

export const appendIn = (store: LedgerStore, rows: ReadonlyArray<LedgerRow>) =>
  store.transact((tx) => tx.append(rows))

const rowsIn = (snapshot: LedgerSnapshot) =>
  Arr.map(snapshot.entries, (e) => e.row)

export const rowsOf = (store: LedgerStore) =>
  store.transact((tx) => Effect.map(tx.read, rowsIn))
