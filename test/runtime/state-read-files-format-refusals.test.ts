// The read-only readers and the store format version: stores at 0 are exposed
// as 0, and a newer store or one below 0 is refused before any row is read.
// Split from state-read-files.test.ts; its full header is in
// state-read-files.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { ProjectLogError } from "../../src/domain/events.ts"
import { LedgerError } from "../../src/domain/ledger.ts"
import {
  knownLogVersion,
  StoreVersionNewer,
} from "../../src/domain/store-version.ts"
import {
  openLedgerReader,
  openLogReader,
} from "../../src/runtime/state-read.ts"
import { rawExec, versionOf } from "./store-version-fixtures.ts"
import {
  busyMillis,
  withDir,
  logAt,
  ledgerAt,
  storesAt,
} from "./state-read-files-fixtures.ts"

/**
 * Stores at `logVersion` and `ledgerVersion` that each hold one row that
 * would not decode, so a reader that read rows before deciding would fail
 * with a decode error.
 */
const undecodableStoresAt = (
  dir: string,
  logVersion: number,
  ledgerVersion: number,
) =>
  Effect.gen(function* () {
    yield* storesAt(dir, logVersion, ledgerVersion)
    yield* rawExec(
      logAt(dir),
      "INSERT INTO events (position, body) VALUES (2, 'not an event')",
    )
    yield* rawExec(
      ledgerAt(dir),
      "INSERT INTO readings (seq, body, grantId) VALUES (99, 'not a row', " +
        "NULL)",
    )
  })

const readersStampNothing = (dir: string) =>
  Effect.gen(function* () {
    yield* storesAt(dir, 0, 0)
    const versions = yield* Effect.scoped(
      Effect.gen(function* () {
        const log = yield* Effect.flatMap(
          openLogReader(logAt(dir), busyMillis),
          Effect.fromOption,
        )
        const ledger = yield* Effect.flatMap(
          openLedgerReader(ledgerAt(dir), busyMillis),
          Effect.fromOption,
        )
        yield* ledger.read
        return [log.version, ledger.version]
      }),
    )
    expect(versions).toEqual([0, 0])
    expect([
      yield* versionOf(logAt(dir)),
      yield* versionOf(ledgerAt(dir)),
    ]).toEqual([0, 0])
  })

const newerRefusedUnread = (dir: string) =>
  Effect.gen(function* () {
    yield* undecodableStoresAt(dir, knownLogVersion + 1, 2)
    const log = yield* Effect.flip(openLogReader(logAt(dir), busyMillis))
    const ledger = yield* Effect.flip(
      openLedgerReader(ledgerAt(dir), busyMillis),
    )
    // dogfood-55 ("Rules"): known 6, so the first unknown version is 7;
    // it was found 6 and known 5 from dogfood-22.
    expect(log).toEqual(
      new StoreVersionNewer({ path: logAt(dir), found: 7, known: 6 }),
    )
    expect(ledger).toEqual(
      new StoreVersionNewer({ path: ledgerAt(dir), found: 2, known: 1 }),
    )
  })

const negativeRefusedUnread = (dir: string) =>
  Effect.gen(function* () {
    yield* undecodableStoresAt(dir, -1, -1)
    const reason = "store format version -1 is not one tarlatan writes"
    const log = yield* Effect.flip(openLogReader(logAt(dir), busyMillis))
    const ledger = yield* Effect.flip(
      openLedgerReader(ledgerAt(dir), busyMillis),
    )
    expect(log).toEqual(new ProjectLogError({ reason }))
    expect(ledger).toEqual(new LedgerError({ reason }))
  })

describe("the read-only readers and the store format version", () => {
  it.live("expose a log and a ledger at 0 as 0 and leave both at 0", () =>
    withDir(readersStampNothing),
  )

  it.live(
    "refuse a newer log and ledger with StoreVersionNewer before reading a row",
    () => withDir(newerRefusedUnread),
  )

  it.live(
    "refuse a log and a ledger below 0 with their own errors before reading " +
      "a row",
    () => withDir(negativeRefusedUnread),
  )
})
