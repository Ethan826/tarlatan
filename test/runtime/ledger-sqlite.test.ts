// The SQLite ledger store against real database files in a temporary
// directory: seq order, rollback, the settle rules and the write lock.
import { describe, expect, it } from "@effect/vitest"
import { Database } from "bun:sqlite"
import { Array as Arr, Effect, Exit, Order } from "effect"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { Clients } from "../../src/domain/clients.ts"
import { GrantId } from "../../src/domain/ids.ts"
import {
  GrantSettled,
  LedgerBusy,
  type LedgerSnapshot,
  type LedgerStore,
  type LedgerTx,
} from "../../src/domain/ledger.ts"
import { GrantCanceled, Reserve } from "../../src/domain/ledger-rows.ts"
import { Windows } from "../../src/domain/window.ts"
import { openLedger } from "../../src/runtime/ledger-sqlite.ts"
import {
  busyMillis,
  grant,
  charged,
  reading,
  removeDir,
  appendIn,
  rowsOf,
} from "./ledger-sqlite-fixtures.ts"

const canceled = (id: string) =>
  new GrantCanceled({ grantId: GrantId.make(id), cause: "orphan" })

const reserve = new Reserve({
  provider: Clients.Claude,
  window: Windows.Weekly,
  reservePercent: 40,
})

// Runs `use` against a ledger in a fresh temporary directory.
const withLedger = <A, E>(
  use: (store: LedgerStore, path: string) => Effect.Effect<A, E>,
) => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-ledger-`)
  const path = `${dir}/ledger.sqlite`
  return Effect.ensuring(
    Effect.scoped(
      Effect.flatMap(openLedger(path, busyMillis), (store) => use(store, path)),
    ),
    removeDir(dir),
  )
}

// Holds the ledger's write lock from a second connection for the scope.
const holdWriteLock = (path: string) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const db = new Database(path)
      db.exec("BEGIN IMMEDIATE")
      return db
    }),
    (db) =>
      Effect.sync(() => {
        db.exec("ROLLBACK")
        db.close()
      }),
  )

const seqsIn = (snapshot: LedgerSnapshot) =>
  Arr.map(snapshot.entries, (e) => e.seq)

const seqsOf = (store: LedgerStore) =>
  store.transact((tx) => Effect.map(tx.read, seqsIn))

const abandon = () => Effect.fail("abandon" as const)

const appendThenAbandon = (tx: LedgerTx) =>
  Effect.flatMap(tx.append([grant("g-1")]), abandon)

const gapFreeAcrossTables = (store: LedgerStore) =>
  Effect.gen(function* () {
    const first = yield* appendIn(store, [grant("g-1"), reading])
    const second = yield* appendIn(store, [reserve, charged("g-1")])
    expect([...first, ...second]).toEqual([1, 2, 3, 4])
    expect(yield* seqsOf(store)).toEqual([1, 2, 3, 4])
    expect(yield* rowsOf(store)).toEqual([
      grant("g-1"),
      reading,
      reserve,
      charged("g-1"),
    ])
  })

const rollbackLeavesNoGap = (store: LedgerStore) =>
  Effect.gen(function* () {
    const failed = yield* Effect.exit(store.transact(appendThenAbandon))
    expect(Exit.isFailure(failed)).toBe(true)
    expect(yield* seqsOf(store)).toEqual([])
    expect(yield* appendIn(store, [grant("g-2")])).toEqual([1])
  })

const secondChargeSkipped = (store: LedgerStore) =>
  Effect.gen(function* () {
    yield* appendIn(store, [grant("g-1"), charged("g-1")])
    expect(yield* appendIn(store, [charged("g-1")])).toEqual([])
    expect(yield* seqsOf(store)).toEqual([1, 2])
  })

const chargeAfterCancelRefused = (store: LedgerStore) =>
  Effect.gen(function* () {
    yield* appendIn(store, [grant("g-1"), canceled("g-1")])
    const refused = yield* Effect.flip(
      appendIn(store, [reading, charged("g-1")]),
    )
    expect(refused).toEqual(new GrantSettled({ grantId: GrantId.make("g-1") }))
    expect(yield* seqsOf(store)).toEqual([1, 2])
  })

// A batch whose first row is valid and whose second is refused (a charge
// of a grant canceled in an earlier transaction) writes neither row.
const failedBatchWritesNothing = (store: LedgerStore) =>
  Effect.gen(function* () {
    yield* appendIn(store, [grant("g-1"), canceled("g-1")])
    const refused = yield* Effect.flip(
      appendIn(store, [grant("g-2"), charged("g-1")]),
    )
    expect(refused).toEqual(new GrantSettled({ grantId: GrantId.make("g-1") }))
    expect(yield* rowsOf(store)).toEqual([grant("g-1"), canceled("g-1")])
    expect(yield* appendIn(store, [reading])).toEqual([3])
  })

const cancelAfterChargeRefused = (store: LedgerStore) =>
  Effect.gen(function* () {
    yield* appendIn(store, [grant("g-1"), charged("g-1")])
    const refused = yield* Effect.flip(appendIn(store, [canceled("g-1")]))
    expect(refused).toEqual(new GrantSettled({ grantId: GrantId.make("g-1") }))
  })

const busyWhileLocked = (store: LedgerStore, path: string) =>
  Effect.gen(function* () {
    const result = yield* Effect.scoped(
      Effect.flatMap(holdWriteLock(path), () =>
        Effect.flip(appendIn(store, [grant("g-1")])),
      ),
    )
    expect(result).toEqual(new LedgerBusy())
    expect(yield* seqsOf(store)).toEqual([])
  })

const secondConnectionContinues = (store: LedgerStore, path: string) =>
  Effect.gen(function* () {
    yield* appendIn(store, [grant("g-1")])
    const other = yield* Effect.scoped(
      Effect.flatMap(openLedger(path, busyMillis), (second) =>
        appendIn(second, [grant("g-2")]),
      ),
    )
    expect(other).toEqual([2])
    expect(yield* seqsOf(store)).toEqual([1, 2])
  })

// Two transactions on one store whose bodies yield, run concurrently.
const appendAfterYield = (store: LedgerStore, id: string) =>
  store.transact((tx) =>
    Effect.flatMap(Effect.yieldNow, () => tx.append([grant(id)])),
  )

const overlappingTransactionsSerialize = (store: LedgerStore) =>
  Effect.gen(function* () {
    const results = yield* Effect.all(
      [appendAfterYield(store, "g-1"), appendAfterYield(store, "g-2")],
      {
        concurrency: 2,
      },
    )
    expect(Arr.sort(Arr.flatten(results), Order.Number)).toEqual([1, 2])
    expect(yield* rowsOf(store)).toHaveLength(2)
  })

describe("SQLite ledger store", () => {
  it.effect("assigns gap-free seqs ordered across tables", () =>
    withLedger(gapFreeAcrossTables),
  )
  it.effect("rolls back a failed transaction with no row and no gap", () =>
    withLedger(rollbackLeavesNoGap),
  )
  it.effect("skips a second charge of a grant", () =>
    withLedger(secondChargeSkipped),
  )
  it.effect("refuses a charge after a cancel and writes nothing", () =>
    withLedger(chargeAfterCancelRefused),
  )
  it.effect(
    "writes no row of a batch whose second row is refused, the first included",
    () => withLedger(failedBatchWritesNothing),
  )
  it.effect("refuses a cancel after a charge", () =>
    withLedger(cancelAfterChargeRefused),
  )
  it.effect(
    "returns LedgerBusy with nothing written while another connection holds " +
      "the lock",
    () => withLedger(busyWhileLocked),
  )
  it.effect("continues seqs from another connection's commits", () =>
    withLedger(secondConnectionContinues),
  )
  it.effect("serializes overlapping transactions on one store", () =>
    withLedger(overlappingTransactionsSerialize),
  )
})
