// The project log's compare-and-append and the project lock, against real
// files in a temporary directory.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit } from "effect"
import type { Scope } from "effect"
import {
  LockHeld,
  PositionMoved,
  type ProjectLog,
} from "../../src/domain/events.ts"
import {
  openProjectLog,
  openProjectLogWith,
} from "../../src/runtime/project-log.ts"
import { tryLock } from "../../src/runtime/project-lock.ts"
import { expectConfiguredBusyTimeout } from "./recording-connect.ts"
import {
  busyMillis,
  at,
  bound,
  released,
  adopted,
  withDir,
  eventsOf,
} from "./project-log-fixtures.ts"

const withLog = <A, E>(
  use: (log: ProjectLog, dir: string) => Effect.Effect<A, E, Scope.Scope>,
) =>
  withDir((dir) =>
    Effect.flatMap(openProjectLog(`${dir}/log.sqlite`, busyMillis), (log) =>
      use(log, dir),
    ),
  )

const appendsInOrder = (log: ProjectLog) =>
  Effect.gen(function* () {
    expect(yield* log.append(at(0), [bound, released])).toBe(2)
    expect(yield* log.append(at(2), [adopted])).toBe(3)
    expect(yield* eventsOf(log)).toEqual([
      [1, bound],
      [2, released],
      [3, adopted],
    ])
    expect(Arr.map(yield* log.readFrom(at(2)), (l) => l.position)).toEqual([3])
  })

const staleAppendRefused = (log: ProjectLog) =>
  Effect.gen(function* () {
    yield* log.append(at(0), [bound])
    const moved = yield* Effect.flip(log.append(at(0), [released, adopted]))
    expect(moved).toEqual(new PositionMoved({ expected: at(0), actual: at(1) }))
    expect(yield* eventsOf(log)).toEqual([[1, bound]])
  })

const secondHolderRefused = (dir: string) =>
  Effect.gen(function* () {
    const path = `${dir}/project.lock`
    yield* tryLock(path)
    const refused = yield* Effect.flip(Effect.scoped(tryLock(path)))
    expect(refused).toEqual(new LockHeld({ path }))
  })

const lockFreedAtScopeEnd = (dir: string) =>
  Effect.gen(function* () {
    const path = `${dir}/project.lock`
    yield* Effect.scoped(tryLock(path))
    yield* Effect.scoped(tryLock(path))
  })

// Two appends at the same expected position, run concurrently on one log:
// one wins, the other fails with PositionMoved, and nothing else fails.
const overlappingAppendsSerialize = (log: ProjectLog) =>
  Effect.gen(function* () {
    const exits = yield* Effect.all(
      [
        Effect.exit(log.append(at(0), [bound])),
        Effect.exit(log.append(at(0), [released])),
      ],
      { concurrency: 2 },
    )
    expect(Arr.map(exits, (e) => (Exit.isSuccess(e) ? "ok" : "moved"))).toEqual(
      ["ok", "moved"],
    )
    expect(Arr.length(yield* log.readFrom(at(0)))).toBe(1)
  })

/**
 * The busy-wait contract (Domain's `ProjectLog`; dogfood-6f, owner ruling
 * of 2026-11-28): the adapter meets it by setting SQLite's `busy_timeout`
 * to the configured value, and SQLite's documented behaviour is the
 * evidence for the wait. This checks the adapter's half: the connection
 * the production open (`openProjectLogWith`, which `openProjectLog` is
 * with the real connect function) makes carries each configured value.
 */
const busyTimeoutConfigured = (dir: string) =>
  expectConfiguredBusyTimeout(openProjectLogWith, `${dir}/log.sqlite`)

describe("project log busy-wait contract", () => {
  it.effect(
    "opens its connection with busy_timeout set to the configured value",
    () => withDir(busyTimeoutConfigured),
  )
})

describe("project log", () => {
  it.effect("appends at the expected position and reads back in order", () =>
    withLog(appendsInOrder),
  )
  it.effect("refuses an append at a stale position and writes nothing", () =>
    withLog(staleAppendRefused),
  )
  it.effect("serializes overlapping appends on one log", () =>
    withLog(overlappingAppendsSerialize),
  )
})

describe("project lock", () => {
  it.effect("refuses a second holder", () => withDir(secondHolderRefused))
  it.effect("is free again when its holder's scope ends", () =>
    withDir(lockFreedAtScopeEnd),
  )
})
