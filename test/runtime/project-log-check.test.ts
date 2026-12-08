// A check's intent batch in a real SQLite log (dogfood-26 ruling 2):
// `[CheckIntended, LauncherRecorded]` raises a log at 1, 2, 3 or 4 to 5 in
// its own append, and a batch made to fail at its second row, the launcher
// record, leaves the version and the rows as they were, so neither the
// header nor the launcher row is written. A header left below 5 fails here.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import { ProjectLogError } from "../../src/domain/events.ts"
import { checkIntended, checkLauncher } from "../domain/check-fixtures.ts"
import { rawExec, setVersion, versionOf } from "./store-version-fixtures.ts"
import {
  at,
  bound,
  eventsOf,
  logIn,
  openedOnce,
  withDir,
} from "./project-log-fixtures.ts"

/** The versions a log is raised from. */
const olderVersions = [1, 2, 3, 4]

/** The intent's batch, as `tl check` appends it. */
const intentBatch = [checkIntended, checkLauncher]

/** A log at `version` with one event, made by the writer and then stamped. */
const logAt = (path: string, version: number) =>
  Effect.andThen(
    openedOnce(path, (log) => log.append(at(0), [bound])),
    setVersion(path, version),
  )

const raisesFrom = (version: number, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    yield* openedOnce(path, (log) => log.append(at(1), intentBatch))
    expect(yield* versionOf(path)).toBe(5)
    expect(yield* openedOnce(path, eventsOf)).toEqual([
      [1, bound],
      [2, checkIntended],
      [3, checkLauncher],
    ])
  })

/** A trigger that aborts the insert of position 3, the launcher row. */
const failsAtLauncherRow =
  "CREATE TRIGGER t BEFORE INSERT ON events WHEN NEW.position = 3 " +
  "BEGIN SELECT RAISE(ABORT, 'x'); END"

const rolledBack = (version: number, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    const failed = yield* openedOnce(path, (log) =>
      Effect.andThen(
        rawExec(path, failsAtLauncherRow),
        Effect.flip(log.append(at(1), intentBatch)),
      ),
    )
    expect(failed).toEqual(new ProjectLogError({ reason: "x" }))
    expect(yield* versionOf(path)).toBe(version)
    expect(yield* openedOnce(path, eventsOf)).toEqual([[1, bound]])
  })

/** The two tests from one version. */
const testsFrom = (version: number) => {
  it.effect(`raises a log at ${String(version)} to 5`, () =>
    withDir((dir) => raisesFrom(version, dir)),
  )
  it.effect(`leaves a log at ${String(version)} when the batch fails`, () =>
    withDir((dir) => rolledBack(version, dir)),
  )
}

describe("a check's intent batch in the log (dogfood-26 ruling 2)", () => {
  Arr.forEach(olderVersions, testsFrom)
})
