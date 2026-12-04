// The log format of the task rulings' events (dogfood-18 owner ruling 4):
// a `RulingAdded` carrying `fromTaskRuling` needs format 3, so an append
// of it alone raises a log at 2 to 3, and v0.2.x's decision (known
// version 2) then refuses the log as newer instead of dropping the field,
// and its store open, run on the raised database, fails with
// `StoreVersionNewer` and leaves the file's bytes as they were;
// one without it stays at 2 and encodes with no `fromTaskRuling` key.
// `TaskRulingAdded` and `TaskReviewChecked` each need 3 alone. The raised
// log read back with the current reader gives the whole provenance.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import type { Scope } from "effect"
import type { Database } from "bun:sqlite"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import {
  LedgerBound,
  LogPosition,
  ProjectLogError,
  RulingAdded,
  TaskReviewChecked,
  TaskRulingAdded,
} from "../../src/domain/events.ts"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import { Revision, RulingId, TaskRulingId } from "../../src/domain/ids.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"
import {
  decideStoreVersion,
  StoreNewer,
  StoreVersionNewer,
} from "../../src/domain/store-version.ts"
import { formatNeeded } from "../../src/domain/log-format.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { sqliteReason } from "../../src/runtime/sqlite.ts"
import { connectSqlite } from "../../src/runtime/sqlite-store.ts"
import { openWriter } from "../../src/runtime/sqlite-open.ts"
import { versionOf } from "./store-version-fixtures.ts"

const busyMillis = 50
const sessionId = SessionId.make("s-1")
const digest = Sha256.make("a".repeat(64))
const bound = new LedgerBound({ path: "/ledger/ledger.sqlite" })

/** The log's known version in v0.2.x. */
const v02Known = 2

/** A session ruling `R<n>`, copied from task ruling T2 when `copied`. */
const ruling = (n: number, copied: boolean) =>
  new RulingAdded({
    sessionId,
    rulingId: RulingId.make(`R${String(n)}`),
    text: "Keep the greeting in English.",
    supersedes: Option.none(),
    fromTaskRuling: copied
      ? Option.some({
          taskPath: "/owner/Task.md",
          rulingId: TaskRulingId.make("T2"),
          taskSha256: digest,
        })
      : Option.none(),
  })

const taskRuling = new TaskRulingAdded({
  rulingId: TaskRulingId.make("T1"),
  taskPath: "/owner/task.md",
  taskSha256: digest,
  text: "Out of scope.",
  supersedes: Option.none(),
  settles: [],
})

const checked = new TaskReviewChecked({
  sessionId,
  taskPath: "/owner/task.md",
  taskSha256: digest,
  review: Option.none(),
  headNow: Revision.make("b".repeat(40)),
  required: false,
  unsettled: [],
})

/** Runs `use` with the path of a log in a fresh temporary directory, removed
 * afterwards. */
const withLogPath = <A, E>(
  use: (path: string) => Effect.Effect<A, E, Scope.Scope>,
) => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-log-`)
  return Effect.ensuring(
    Effect.scoped(use(`${dir}/log.sqlite`)),
    Effect.sync(() => {
      rmSync(dir, { recursive: true, force: true })
    }),
  )
}

/** A log raised to 2 by a session ruling, then `next` appended alone; the
 * version after it. */
const versionAfter = (path: string, next: ProjectEvent) =>
  Effect.gen(function* () {
    const log = yield* openProjectLog(path, busyMillis)
    yield* log.append(LogPosition.make(0), [bound, ruling(1, false)])
    expect(yield* versionOf(path)).toBe(2)
    yield* log.append(LogPosition.make(2), [next])
    return { log, version: yield* versionOf(path) }
  })

/** Runs a SQLite statement for the v0.2.x open below, mapping a thrown error as
 * the log does. */
const v02Exec = (db: Database, sql: string) =>
  Effect.try({
    try: () => {
      db.exec(sql)
    },
    catch: (error) => new ProjectLogError({ reason: sqliteReason(error) }),
  })

/**
 * The project log's writer open as v0.2.x configured it: the store open
 * `openWriter` (`src/runtime/sqlite.ts`) with the log's table and error
 * mapping and the known version 2, so it decides the stored version on the
 * database itself rather than on a number the test passes.
 */
const openedAsV02 = (path: string) =>
  openWriter<ProjectLogError>({
    path,
    connect: connectSqlite,
    knownVersion: v02Known,
    busyTimeoutMillis: busyMillis,
    schemaSql: [
      "CREATE TABLE IF NOT EXISTS events (position INTEGER PRIMARY KEY, body " +
        "TEXT NOT NULL)",
    ],
    failure: (error) => new ProjectLogError({ reason: sqliteReason(error) }),
    refused: (reason) => new ProjectLogError({ reason }),
    connection: (db) => ({
      begin: v02Exec(db, "BEGIN IMMEDIATE"),
      commit: v02Exec(db, "COMMIT"),
      rollback: v02Exec(db, "ROLLBACK"),
      active: Effect.sync(() => db.inTransaction),
    }),
  })

const raisedByCopy = (path: string) =>
  Effect.gen(function* () {
    const { log, version } = yield* versionAfter(path, ruling(2, true))
    expect(version).toBe(3)
    expect(decideStoreVersion(version, v02Known)).toEqual(
      new StoreNewer({ found: 3 }),
    )
    const before = readFileSync(path)
    expect(yield* Effect.flip(openedAsV02(path))).toEqual(
      new StoreVersionNewer({ path, found: 3, known: v02Known }),
    )
    expect(readFileSync(path)).toEqual(before)
    expect(yield* versionOf(path)).toBe(3)
    const events = Arr.map(
      yield* log.readFrom(LogPosition.make(0)),
      (entry) => entry.event,
    )
    const copied = Arr.filter(events, Schema.is(RulingAdded))
    expect(Arr.map(copied, (each) => each.fromTaskRuling)).toEqual([
      Option.none(),
      Option.some({
        taskPath: "/owner/Task.md",
        rulingId: TaskRulingId.make("T2"),
        taskSha256: digest,
      }),
    ])
  })

const keptBySessionRuling = (path: string) =>
  Effect.map(versionAfter(path, ruling(2, false)), ({ version }) => {
    expect(version).toBe(2)
  })

describe("the format of a RulingAdded with fromTaskRuling", () => {
  it.effect(
    "raises a log at 2 to 3 when appended alone, which v0.2.x's decision " +
      "refuses as newer",
    () => withLogPath(raisedByCopy),
  )
  it.effect(
    "leaves a log at 2 for a RulingAdded without it, appended alone",
    () => withLogPath(keptBySessionRuling),
  )

  it(
    "is 3 with the field and 2 without it; TaskRulingAdded and " +
      "TaskReviewChecked are each 3",
    () => {
      expect(formatNeeded(ruling(1, true))).toBe(3)
      expect(formatNeeded(ruling(1, false))).toBe(2)
      expect(formatNeeded(taskRuling)).toBe(3)
      expect(formatNeeded(checked)).toBe(3)
    },
  )

  it(
    "encodes a RulingAdded without the field with no fromTaskRuling key, " +
      "and one with it in full",
    () => {
      const encoded = (event: ProjectEvent) =>
        Result.map(Schema.encodeUnknownResult(ProjectEvent)(event), (value) =>
          JSON.stringify(value),
        )
      expect(encoded(ruling(1, false))).toEqual(
        Result.succeed(
          '{"_tag":"RulingAdded","sessionId":"s-1","rulingId":"R1",' +
            '"text":"Keep the greeting in English."}',
        ),
      )
      expect(encoded(ruling(2, true))).toEqual(
        Result.succeed(
          '{"_tag":"RulingAdded","sessionId":"s-1","rulingId":"R2",' +
            '"text":"Keep the greeting in English.",' +
            `"fromTaskRuling":{"taskPath":"/owner/Task.md","rulingId":"T2",` +
            `"taskSha256":"${digest}"}}`,
        ),
      )
    },
  )
})
