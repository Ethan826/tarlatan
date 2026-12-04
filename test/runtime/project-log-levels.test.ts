// Project log format levels: a log stays at 0, 2 or 3 when an event of that
// level or below is appended and rises to 3 with a task-review event, even in
// a mixed batch; the raise rolls back with a failed insert, is not made when
// the append is refused with `PositionMoved`, and makes a v0.2 reader refuse
// the log as newer.
// Split from project-log.test.ts; its full header is in project-log.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { PositionMoved, ProjectLogError } from "../../src/domain/events.ts"
import {
  decideStoreVersion,
  StoreCurrent,
  StoreNewer,
} from "../../src/domain/store-version.ts"
import { rawExec, setVersion, versionOf } from "./store-version-fixtures.ts"
import {
  at,
  bound,
  released,
  adopted,
  findingsRecorded,
  taskReviewIntended,
  withDir,
  logIn,
  openedOnce,
} from "./project-log-fixtures.ts"

// The format levels (dogfood-17 owner ruling 1): an append raises the log
// to the highest format its batch needs, only when that is at least 2 and
// above the log's version, so a v0.2 event never raises a log at 2 and
// nothing lowers a log at 3.

/** A log at `version`, made by the release's own writer and then stamped. */
const logAt = (path: string, version: number) =>
  Effect.andThen(
    openedOnce(path, (log) => log.append(at(0), [bound])),
    setVersion(path, version),
  )

const findingsKeepTwo = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) => log.append(at(0), [findingsRecorded]))
    expect(yield* versionOf(path)).toBe(2)
    yield* openedOnce(path, (log) =>
      log.append(at(1), [findingsRecorded, released]),
    )
    expect(yield* versionOf(path)).toBe(2)
  })

const levelTwoKeepsThree = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) => log.append(at(0), [taskReviewIntended]))
    expect(yield* versionOf(path)).toBe(3)
    yield* openedOnce(path, (log) => log.append(at(1), [findingsRecorded]))
    expect(yield* versionOf(path)).toBe(3)
    yield* openedOnce(path, (log) => log.append(at(2), [bound]))
    expect(yield* versionOf(path)).toBe(3)
  })

const taskReviewRaisesFrom = (version: number) => (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    expect(yield* versionOf(path)).toBe(version)
    yield* openedOnce(path, (log) => log.append(at(1), [taskReviewIntended]))
    expect(yield* versionOf(path)).toBe(3)
  })

const taskReviewRaiseRolledBack = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, 2)
    const failed = yield* openedOnce(path, (log) =>
      Effect.andThen(
        rawExec(
          path,
          "CREATE TRIGGER t BEFORE INSERT ON events BEGIN SELECT " +
            "RAISE(ABORT, 'x'); END",
        ),
        Effect.flip(log.append(at(1), [taskReviewIntended])),
      ),
    )
    expect(failed).toEqual(new ProjectLogError({ reason: "x" }))
    expect(yield* versionOf(path)).toBe(2)
  })

const mixedBatchRaisesToThree = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) => log.append(at(0), [bound]))
    expect(yield* versionOf(path)).toBe(1)
    yield* openedOnce(path, (log) =>
      log.append(at(1), [findingsRecorded, taskReviewIntended]),
    )
    expect(yield* versionOf(path)).toBe(3)
  })

const levelOneKeepsZero = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) =>
      Effect.gen(function* () {
        yield* log.append(at(0), [bound])
        yield* setVersion(path, 0)
        yield* log.append(at(1), [released, adopted])
      }),
    )
    expect(yield* versionOf(path)).toBe(0)
  })

const movedTaskReviewKeepsTwo = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, 2)
    const moved = yield* openedOnce(path, (log) =>
      Effect.flip(log.append(at(0), [taskReviewIntended])),
    )
    expect(moved).toEqual(new PositionMoved({ expected: at(0), actual: at(1) }))
    expect(yield* versionOf(path)).toBe(2)
  })

/** v0.2.x's known log version, which its `store-version.ts` decides a log with.
 * */
const v02Known = 2

const refusedByV02 = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) => log.append(at(0), [findingsRecorded]))
    expect(decideStoreVersion(yield* versionOf(path), v02Known)).toEqual(
      new StoreCurrent(),
    )
    yield* openedOnce(path, (log) => log.append(at(1), [taskReviewIntended]))
    expect(decideStoreVersion(yield* versionOf(path), v02Known)).toEqual(
      new StoreNewer({ found: 3 }),
    )
  })

describe("project log format levels", () => {
  it.effect("leaves a log at 2 at 2 when FindingsRecorded is appended", () =>
    withDir(findingsKeepTwo),
  )
  it.effect(
    "leaves a log at 3 at 3 when a level-2 or level-1 event is appended",
    () => withDir(levelTwoKeepsThree),
  )
  it.effect(
    "raises a log at 1 to 3 with the append that holds TaskReviewIntended",
    () => withDir(taskReviewRaisesFrom(1)),
  )
  it.effect(
    "raises a log at 2 to 3 with the append that holds TaskReviewIntended",
    () => withDir(taskReviewRaisesFrom(2)),
  )
  it.effect(
    "rolls the raise to 3 back with an insert that fails in the same " +
      "transaction",
    () => withDir(taskReviewRaiseRolledBack),
  )
  it.effect(
    "raises a log at 1 to 3 with a batch of a v0.2 event and a level-3 event",
    () => withDir(mixedBatchRaisesToThree),
  )
  it.effect("leaves a log at 0 at 0 for a batch of level-1 events", () =>
    withDir(levelOneKeepsZero),
  )
  it.effect(
    "leaves a log at 2 when a task review's append is refused with " +
      "PositionMoved",
    () => withDir(movedTaskReviewKeepsTwo),
  )
  it.effect(
    "is refused as newer, found 3, by a reader that knows 2 once a task " +
      "review raised it",
    () => withDir(refusedByV02),
  )
})
