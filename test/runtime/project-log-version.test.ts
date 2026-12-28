// The project log's format version: a new log at 1, a log at 0 stamped, and a
// newer log or one below 0 refused with its bytes untouched. Opening a log
// at the known version or at 1 commits nothing, checked with `data_version`.
// Split from project-log.test.ts; its full header is in project-log.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readFileSync } from "node:fs"
import { ProjectLogError } from "../../src/domain/events.ts"
import {
  knownLogVersion,
  StoreVersionNewer,
} from "../../src/domain/store-version.ts"
import {
  dataVersionWatch,
  hasWalFiles,
  rollbackStoreAt,
  setVersion,
  versionOf,
} from "./store-version-fixtures.ts"
import {
  at,
  bound,
  released,
  adopted,
  withDir,
  eventsOf,
  logIn,
  openedOnce,
} from "./project-log-fixtures.ts"
import {
  overruledElsewhere,
  stepCostRecorded,
} from "../domain/store-version-fixtures.ts"
import { changeRecorded } from "../domain/change-fixtures.ts"

const newLogAtOne = (dir: string) =>
  Effect.gen(function* () {
    yield* openedOnce(logIn(dir), () => Effect.void)
    expect(yield* versionOf(logIn(dir))).toBe(1)
  })

const unstampedLogStamped = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) =>
      log.append(at(0), [bound, released, adopted]),
    )
    yield* setVersion(path, 0)
    expect(yield* versionOf(path)).toBe(0)
    const events = yield* openedOnce(path, eventsOf)
    expect(yield* versionOf(path)).toBe(1)
    expect(events).toEqual([
      [1, bound],
      [2, released],
      [3, adopted],
    ])
  })

const newerLogUntouched = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* rollbackStoreAt(path, knownLogVersion + 1)
    const before = readFileSync(path)
    const refused = yield* Effect.flip(openedOnce(path, () => Effect.void))
    // dogfood-55 ("Rules"): known 6, so the first unknown version is 7;
    // it was found 6 and known 5 from dogfood-22.
    expect(refused).toEqual(new StoreVersionNewer({ path, found: 7, known: 6 }))
    expect(readFileSync(path)).toEqual(before)
    expect(hasWalFiles(path)).toBe(false)
  })

const negativeLogUntouched = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* rollbackStoreAt(path, -1)
    const before = readFileSync(path)
    const refused = yield* Effect.flip(openedOnce(path, () => Effect.void))
    expect(refused).toEqual(
      new ProjectLogError({
        reason: "store format version -1 is not one tarlatan writes",
      }),
    )
    expect(readFileSync(path)).toEqual(before)
    expect(hasWalFiles(path)).toBe(false)
  })

// A current log's open commits nothing: the log is seeded at format 6
// (the known version since dogfood-55; 5 from dogfood-22, seeded then by
// `ChangeRecorded` alone) by appending `FindingOverruledElsewhere`, and
// another connection's `data_version` is the same before and after the
// open. The control at the end shows the watch sees a commit: an
// unconditional `user_version = 6` from another connection, the same
// version, as a write on open without a condition would run, changes it.
const currentLogCommitsNothing = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) =>
      log.append(at(0), [bound, changeRecorded, overruledElsewhere]),
    )
    expect(yield* versionOf(path)).toBe(knownLogVersion)
    const dataVersion = yield* dataVersionWatch(path)
    const before = yield* dataVersion
    yield* openedOnce(path, () => Effect.void)
    expect(yield* dataVersion).toBe(before)
    yield* setVersion(path, knownLogVersion)
    expect(yield* dataVersion).not.toBe(before)
  })

// An older-readable log's open commits nothing either: the log is seeded
// at format 1 with existing events only, and another connection's
// `data_version` is the same before and after the open. A writer that
// rewrote `user_version = 1` on every open at 1 would keep the header
// value the same and pass the header-value tests; this watch catches it.
// The control is the same as above: an unconditional `user_version = 1`
// from another connection, the same version, changes it.
const olderReadableLogCommitsNothing = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) => log.append(at(0), [bound, released]))
    expect(yield* versionOf(path)).toBe(1)
    const dataVersion = yield* dataVersionWatch(path)
    const before = yield* dataVersion
    yield* openedOnce(path, () => Effect.void)
    expect(yield* dataVersion).toBe(before)
    yield* setVersion(path, 1)
    expect(yield* dataVersion).not.toBe(before)
  })

// A log at 4, the coordinator's format and now older readable (dogfood-22),
// is opened without being raised and its open commits nothing, by the same
// watch and control as above.
const formatFourLogCommitsNothing = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) =>
      log.append(at(0), [bound, stepCostRecorded]),
    )
    expect(yield* versionOf(path)).toBe(4)
    const dataVersion = yield* dataVersionWatch(path)
    const before = yield* dataVersion
    yield* openedOnce(path, () => Effect.void)
    expect(yield* dataVersion).toBe(before)
    expect(yield* versionOf(path)).toBe(4)
    yield* setVersion(path, 4)
    expect(yield* dataVersion).not.toBe(before)
  })

// A log at 5, the known version until dogfood-55 and now older readable,
// is opened without being raised and its open commits nothing, by the same
// watch and control as above.
const formatFiveLogCommitsNothing = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) => log.append(at(0), [bound, changeRecorded]))
    expect(yield* versionOf(path)).toBe(5)
    const dataVersion = yield* dataVersionWatch(path)
    const before = yield* dataVersion
    yield* openedOnce(path, () => Effect.void)
    expect(yield* dataVersion).toBe(before)
    expect(yield* versionOf(path)).toBe(5)
    yield* setVersion(path, 5)
    expect(yield* dataVersion).not.toBe(before)
  })

describe("project log format version", () => {
  it.effect("creates a new log at version 1", () => withDir(newLogAtOne))
  it.effect("stamps a log at 0 with 1 and keeps every event", () =>
    withDir(unstampedLogStamped),
  )
  it.effect(
    "refuses a newer log with StoreVersionNewer and leaves its bytes and no " +
      "WAL files",
    () => withDir(newerLogUntouched),
  )
  it.effect(
    "refuses a log below 0 with ProjectLogError and leaves its bytes and no " +
      "WAL files",
    () => withDir(negativeLogUntouched),
  )
  it.effect("commits nothing when it opens a current log", () =>
    withDir(currentLogCommitsNothing),
  )
  it.effect(
    "commits nothing when it opens a log at 1, which it reads without raising",
    () => withDir(olderReadableLogCommitsNothing),
  )
  it.effect(
    "commits nothing when it opens a log at 4, which it reads without raising",
    () => withDir(formatFourLogCommitsNothing),
  )
  it.effect(
    "commits nothing when it opens a log at 5, which it reads without raising",
    () => withDir(formatFiveLogCommitsNothing),
  )
})
