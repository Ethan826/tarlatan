// The SQLite ledger's busy wait and format version: the open sets
// `busy_timeout`; a new ledger is at 1, a ledger at 0 is stamped, a newer one
// or one below 0 is refused with its bytes untouched, and opening a current
// ledger commits nothing.
// Split from ledger-sqlite.test.ts; its full header is in
// ledger-sqlite.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { LedgerError, type LedgerStore } from "../../src/domain/ledger.ts"
import { StoreVersionNewer } from "../../src/domain/store-version.ts"
import { openLedger, openLedgerWith } from "../../src/runtime/ledger-sqlite.ts"
import { expectConfiguredBusyTimeout } from "./recording-connect.ts"
import {
  dataVersionWatch,
  hasWalFiles,
  rollbackStoreAt,
  setVersion,
  versionOf,
} from "./store-version-fixtures.ts"
import {
  busyMillis,
  grant,
  charged,
  reading,
  removeDir,
  appendIn,
  rowsOf,
} from "./ledger-sqlite-fixtures.ts"

/**
 * The busy-wait contract (Domain's `LedgerStore`; dogfood-6f, owner
 * ruling of 2026-11-28): the adapter meets it by setting SQLite's
 * `busy_timeout` to the configured value, and SQLite's documented
 * behaviour is the evidence for the wait. This checks the adapter's half:
 * the connection the production open (`openLedgerWith`, which `openLedger`
 * is with the real connect function) makes carries each configured value.
 * It replaces the timing test "waits within busy_timeout for another
 * process's write lock, then writes".
 */
const busyTimeoutConfigured = (dir: string) =>
  expectConfiguredBusyTimeout(openLedgerWith, `${dir}/ledger.sqlite`)

const withDir = <A, E>(use: (dir: string) => Effect.Effect<A, E>) => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-ledger-`)
  return Effect.ensuring(use(dir), removeDir(dir))
}

describe("SQLite ledger store busy-wait contract", () => {
  it.effect(
    "opens its connection with busy_timeout set to the configured value",
    () => withDir(busyTimeoutConfigured),
  )
})

// The ledger's format version (dogfood-5, owner rulings P1 and P2).
const ledgerIn = (dir: string) => `${dir}/ledger.sqlite`

/** Opens the ledger at `path` for a scope of its own and runs `use` on it. */
const openedOnce = <A, E>(
  path: string,
  use: (store: LedgerStore) => Effect.Effect<A, E>,
) => Effect.scoped(Effect.flatMap(openLedger(path, busyMillis), use))

const newLedgerAtOne = (dir: string) =>
  Effect.gen(function* () {
    yield* openedOnce(ledgerIn(dir), () => Effect.void)
    expect(yield* versionOf(ledgerIn(dir))).toBe(1)
  })

const unstampedLedgerStamped = (dir: string) =>
  Effect.gen(function* () {
    const path = ledgerIn(dir)
    yield* openedOnce(path, (store) =>
      appendIn(store, [grant("g-1"), reading, charged("g-1")]),
    )
    yield* setVersion(path, 0)
    expect(yield* versionOf(path)).toBe(0)
    const rows = yield* openedOnce(path, rowsOf)
    expect(yield* versionOf(path)).toBe(1)
    expect(rows).toEqual([grant("g-1"), reading, charged("g-1")])
  })

const newerLedgerUntouched = (dir: string) =>
  Effect.gen(function* () {
    const path = ledgerIn(dir)
    yield* rollbackStoreAt(path, 2)
    const before = readFileSync(path)
    const refused = yield* Effect.flip(openedOnce(path, () => Effect.void))
    expect(refused).toEqual(new StoreVersionNewer({ path, found: 2, known: 1 }))
    expect(readFileSync(path)).toEqual(before)
    expect(hasWalFiles(path)).toBe(false)
  })

const negativeLedgerUntouched = (dir: string) =>
  Effect.gen(function* () {
    const path = ledgerIn(dir)
    yield* rollbackStoreAt(path, -1)
    const before = readFileSync(path)
    const refused = yield* Effect.flip(openedOnce(path, () => Effect.void))
    expect(refused).toEqual(
      new LedgerError({
        reason: "store format version -1 is not one tarlatan writes",
      }),
    )
    expect(readFileSync(path)).toEqual(before)
    expect(hasWalFiles(path)).toBe(false)
  })

// A current ledger's open commits nothing: another connection's
// `data_version` is the same before and after it. The control at the end
// shows the watch sees a commit: an unconditional `user_version = 1`
// from another connection, as a stamp without the condition would run,
// changes it.
const currentLedgerCommitsNothing = (dir: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const path = ledgerIn(dir)
      yield* openedOnce(path, (store) => appendIn(store, [grant("g-1")]))
      const dataVersion = yield* dataVersionWatch(path)
      const before = yield* dataVersion
      yield* openedOnce(path, () => Effect.void)
      expect(yield* dataVersion).toBe(before)
      yield* setVersion(path, 1)
      expect(yield* dataVersion).not.toBe(before)
    }),
  )

describe("SQLite ledger store format version", () => {
  it.effect("creates a new ledger at version 1", () => withDir(newLedgerAtOne))
  it.effect("stamps a ledger at 0 with 1 and keeps every row", () =>
    withDir(unstampedLedgerStamped),
  )
  it.effect(
    "refuses a newer ledger with StoreVersionNewer and leaves its bytes and " +
      "no WAL files",
    () => withDir(newerLedgerUntouched),
  )
  it.effect(
    "refuses a ledger below 0 with LedgerError and leaves its bytes and no " +
      "WAL files",
    () => withDir(negativeLedgerUntouched),
  )
  it.effect("commits nothing when it opens a current ledger", () =>
    withDir(currentLedgerCommitsNothing),
  )
})
