// The read-only readers and the store format version: a log is read at 1 and at
// 2, a store stamped newer after the open is refused with a value, and one
// stamped from 0 to 1 after the open is read normally.
// Split from state-read-files.test.ts; its full header is in
// state-read-files.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result } from "effect"
import {
  FindingsRecorded,
  LedgerBound,
  LogPosition,
} from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  knownLogVersion,
  StoreNewer,
  StoreVersionNewer,
} from "../../src/domain/store-version.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import {
  openLedgerReader,
  openLogReader,
} from "../../src/runtime/state-read.ts"
import { rawExec, setVersion, versionOf } from "./store-version-fixtures.ts"
import {
  busyMillis,
  withDir,
  writtenLog,
  logAt,
  ledgerAt,
  storesAt,
} from "./state-read-files-fixtures.ts"

/**
 * Gives the already-written stores at `dir` one row each that would not
 * decode and stamps them `logVersion` and `ledgerVersion`, all through raw
 * connections, so no writer of this release opens them (review finding
 * F2).
 */
const undecodableStampedRaw = (
  dir: string,
  logVersion: number,
  ledgerVersion: number,
) =>
  Effect.gen(function* () {
    yield* rawExec(
      logAt(dir),
      "INSERT INTO events (position, body) VALUES (2, 'not an event')",
    )
    yield* rawExec(
      ledgerAt(dir),
      "INSERT INTO readings (seq, body, grantId) VALUES (99, 'not a row', " +
        "NULL)",
    )
    yield* setVersion(logAt(dir), logVersion)
    yield* setVersion(ledgerAt(dir), ledgerVersion)
  })

/**
 * Review findings F2 and F6: readers opened on stores at 1, then another
 * connection stamps the log 5 and the ledger 2, each newer than its known
 * version, and gives each a row that would not decode. A read that took
 * its rows before deciding on its own snapshot's version would fail with
 * a decode error; each read fails with `StoreVersionNewer` instead.
 */
const stampedAfterOpenRefused = (dir: string) =>
  Effect.gen(function* () {
    yield* storesAt(dir, 1, 1)
    const log = yield* Effect.flatMap(
      openLogReader(logAt(dir), busyMillis),
      Effect.fromOption,
    )
    const ledger = yield* Effect.flatMap(
      openLedgerReader(ledgerAt(dir), busyMillis),
      Effect.fromOption,
    )
    yield* undecodableStampedRaw(dir, knownLogVersion + 1, 2)
    expect([log.version, ledger.version]).toEqual([1, 1])
    // dogfood-55 ("Rules"): known 6, so the first unknown version is 7;
    // it was found 6 and known 5 from dogfood-22.
    expect(yield* Effect.flip(log.readFrom(LogPosition.make(0)))).toEqual(
      new StoreVersionNewer({ path: logAt(dir), found: 7, known: 6 }),
    )
    expect(yield* Effect.flip(ledger.read)).toEqual(
      new StoreVersionNewer({ path: ledgerAt(dir), found: 2, known: 1 }),
    )
  })

/**
 * Review finding F6: the ledger's snapshot gives a refusal found in its
 * own read as a value, with the version that read found, and reads no
 * row; this is what status turns into its finding.
 */
const stampedAfterOpenSnapshot = (dir: string) =>
  Effect.gen(function* () {
    yield* storesAt(dir, 1, 1)
    const ledger = yield* Effect.flatMap(
      openLedgerReader(ledgerAt(dir), busyMillis),
      Effect.fromOption,
    )
    yield* undecodableStampedRaw(dir, knownLogVersion + 1, 2)
    const read = yield* ledger.snapshot
    expect(read.version).toBe(2)
    expect(read.rows).toEqual(Result.fail(new StoreNewer({ found: 2 })))
  })

/**
 * Review finding F6: readers opened on stores at 0, which another
 * connection then stamps 1, the same format. Each read decides on its own
 * snapshot, so the rows read normally and the snapshot's version is 1,
 * while the version the open read stays 0.
 */
const stampedOneAfterOpenRead = (dir: string) =>
  Effect.gen(function* () {
    yield* storesAt(dir, 0, 0)
    const log = yield* Effect.flatMap(
      openLogReader(logAt(dir), busyMillis),
      Effect.fromOption,
    )
    const ledger = yield* Effect.flatMap(
      openLedgerReader(ledgerAt(dir), busyMillis),
      Effect.fromOption,
    )
    const rowsAtZero = yield* ledger.read
    yield* setVersion(logAt(dir), 1)
    yield* setVersion(ledgerAt(dir), 1)
    const events = yield* log.versionedFrom(LogPosition.make(0))
    const versioned = yield* ledger.snapshot
    expect([log.version, ledger.version]).toEqual([0, 0])
    expect(events.version).toBe(1)
    expect(Arr.map(events.events, (logged) => logged.event)).toEqual([
      new LedgerBound({ path: "/ledger/ledger.sqlite" }),
    ])
    expect(Arr.isReadonlyArrayNonEmpty(rowsAtZero.entries)).toBe(true)
    expect(versioned.version).toBe(1)
    expect(versioned.rows).toEqual(Result.succeed(rowsAtZero))
    expect(yield* ledger.read).toEqual(rowsAtZero)
  })

/** A review's findings, which v0.1.1 does not decode, so appending them raises
 * a log at 1. */
const findingsRecorded = new FindingsRecorded({
  sessionId: SessionId.make("s-1"),
  reviewOpId: OpId.make("op-2"),
  findings: [
    { id: "F1", severity: "major", file: Option.none(), summary: "Wrong." },
  ],
})

/**
 * v0.2.0 (dogfood-6): a reader opened on a log at 1 reads it, and reads it
 * again after a writer raised it to 2 by appending `FindingsRecorded`;
 * a reader opened on the raised log reads it at 2.
 */
const raisedLogRead = (dir: string) =>
  Effect.gen(function* () {
    yield* writtenLog(logAt(dir))
    const atOne = yield* Effect.flatMap(
      openLogReader(logAt(dir), busyMillis),
      Effect.fromOption,
    )
    expect((yield* atOne.versionedFrom(LogPosition.make(0))).version).toBe(1)
    yield* Effect.scoped(
      Effect.flatMap(openProjectLog(logAt(dir), busyMillis), (log) =>
        log.append(LogPosition.make(1), [findingsRecorded]),
      ),
    )
    expect(yield* versionOf(logAt(dir))).toBe(2)
    const expected = [
      new LedgerBound({ path: "/ledger/ledger.sqlite" }),
      findingsRecorded,
    ]
    const raisedSinceOpen = yield* atOne.versionedFrom(LogPosition.make(0))
    expect(raisedSinceOpen.version).toBe(2)
    expect(Arr.map(raisedSinceOpen.events, (logged) => logged.event)).toEqual(
      expected,
    )
    const atTwo = yield* Effect.flatMap(
      openLogReader(logAt(dir), busyMillis),
      Effect.fromOption,
    )
    expect(atTwo.version).toBe(2)
    expect(
      Arr.map(
        yield* atTwo.readFrom(LogPosition.make(0)),
        (logged) => logged.event,
      ),
    ).toEqual(expected)
  })

describe("the read-only readers and the store format version", () => {
  it.live("read a log at 1, and at 2 once a writer raised it", () =>
    withDir(raisedLogRead),
  )

  it.live(
    "refuse a read with StoreVersionNewer when the store was stamped 2 after " +
      "the open",
    () => withDir(stampedAfterOpenRefused),
  )

  it.live(
    "give the ledger's refusal in a read as a value with the version that " +
      "read found",
    () => withDir(stampedAfterOpenSnapshot),
  )

  it.live(
    "read the rows normally when the store was stamped from 0 to 1 after the " +
      "open",
    () => withDir(stampedOneAfterOpenRead),
  )
})
