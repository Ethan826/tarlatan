// The read-only readers create and write no file (review item B11; the
// owner's ruling of 2026-11-20). A writer opens a store, writes and
// closes; the store's directory then keeps its entries, its time and
// every byte through a read, except SQLite's shared-memory index (`-shm`),
// where every WAL reader records its read mark. This holds only when the
// writer leaves the WAL and `-shm` files in place on close: otherwise a
// read-only connection creates both and cannot remove them.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result } from "effect"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { LedgerBound, LogPosition } from "../../src/domain/events.ts"
import { Windows } from "../../src/domain/window.ts"
import { openLedger } from "../../src/runtime/ledger-sqlite.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import {
  openLedgerReader,
  openLogReader,
} from "../../src/runtime/state-read.ts"
import { reading } from "../program/session-harness-constants.ts"
import {
  busyMillis,
  withDir,
  writtenLog,
  writtenLedger,
  logAt,
  ledgerAt,
} from "./state-read-files-fixtures.ts"

/**
 * The directory's time and, for each entry, its name; with its time and
 * bytes unless it is the `-shm` file, which the ruling lets change.
 */
const filesOf = (dir: string) => ({
  directory: mtimeOf(dir),
  entries: Arr.map(readdirSync(dir).sort(), (name) =>
    name.endsWith("-shm")
      ? { name }
      : {
          name,
          mtime: mtimeOf(`${dir}/${name}`),
          bytes: bytesOf(`${dir}/${name}`),
        },
  ),
})

const mtimeOf = (path: string) => statSync(path, { bigint: false }).mtimeMs

const bytesOf = (path: string) => Array.from(readFileSync(path))

const logReadLeavesFiles = (dir: string) =>
  Effect.gen(function* () {
    yield* writtenLog(`${dir}/log.sqlite`)
    const before = filesOf(dir)
    const events = yield* Effect.scoped(
      Effect.flatMap(
        Effect.flatMap(
          openLogReader(`${dir}/log.sqlite`, busyMillis),
          Effect.fromOption,
        ),
        (log) => log.readFrom(LogPosition.make(0)),
      ),
    )
    expect(events).toHaveLength(1)
    expect(filesOf(dir)).toEqual(before)
  })

const ledgerReadLeavesFiles = (dir: string) =>
  Effect.gen(function* () {
    yield* writtenLedger(`${dir}/ledger.sqlite`)
    const before = filesOf(dir)
    const reader = yield* openLedgerReader(`${dir}/ledger.sqlite`, busyMillis)
    const snapshot = yield* Effect.flatMap(
      Effect.fromOption(reader),
      (ledger) => ledger.read,
    )
    expect(Option.isSome(reader)).toBe(true)
    expect(Arr.isReadonlyArrayNonEmpty(snapshot.entries)).toBe(true)
    expect(filesOf(dir)).toEqual(before)
  })

// Review finding F8: a reader holds one connection, and each read is a
// transaction on it, so two reads at once on one reader must queue. The
// stores hold enough rows that the reads' decoding yields and overlaps.
const manyRows = 30_000

/** A log holding `manyRows` events. */
const manyEventsLog = (path: string) =>
  Effect.scoped(
    Effect.flatMap(openProjectLog(path, busyMillis), (log) =>
      log.append(
        LogPosition.make(0),
        Arr.makeBy(
          manyRows,
          () => new LedgerBound({ path: "/ledger/ledger.sqlite" }),
        ),
      ),
    ),
  )

/** A ledger holding `manyRows` readings. */
const manyRowsLedger = (path: string) =>
  Effect.scoped(
    Effect.flatMap(openLedger(path, busyMillis), (ledger) =>
      ledger.transact((tx) =>
        tx.append(Arr.makeBy(manyRows, () => reading(Windows.FiveHour))),
      ),
    ),
  )

const concurrentLogReads = (dir: string) =>
  Effect.gen(function* () {
    yield* manyEventsLog(logAt(dir))
    const log = yield* Effect.flatMap(
      openLogReader(logAt(dir), busyMillis),
      Effect.fromOption,
    )
    const [events, versioned] = yield* Effect.all(
      [
        log.readFrom(LogPosition.make(0)),
        log.versionedFrom(LogPosition.make(0)),
      ],
      { concurrency: "unbounded" },
    )
    expect(events).toHaveLength(manyRows)
    expect(versioned.events).toHaveLength(manyRows)
  })

const concurrentLedgerReads = (dir: string) =>
  Effect.gen(function* () {
    yield* manyRowsLedger(ledgerAt(dir))
    const ledger = yield* Effect.flatMap(
      openLedgerReader(ledgerAt(dir), busyMillis),
      Effect.fromOption,
    )
    const [rows, versioned] = yield* Effect.all(
      [ledger.read, ledger.snapshot],
      { concurrency: "unbounded" },
    )
    expect(rows.entries).toHaveLength(manyRows)
    expect(versioned.rows).toEqual(Result.succeed(rows))
  })

describe("two reads at once on one reader", () => {
  it.live(
    "both return every event of the log",
    () => withDir(concurrentLogReads),
    60_000,
  )
  it.live(
    "both return every row of the ledger",
    () => withDir(concurrentLedgerReads),
    60_000,
  )
})

describe("the read-only readers after a writer has closed", () => {
  it.live(
    "read the project log and leave its directory as it was, apart from -shm",
    () => withDir(logReadLeavesFiles),
  )
  it.live(
    "read the ledger and leave its directory as it was, apart from -shm",
    () => withDir(ledgerReadLeavesFiles),
  )
})
