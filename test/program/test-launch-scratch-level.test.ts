// One level of the scratch directory (dogfood-11 ruling 3; correction 3,
// finding F2): its owner is checked after either branch of its
// preparation. The file system is a stand-in, so a lost `mkdir` race,
// where another user's directory appears between the first reading and
// `mkdir`, is the same every run.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import {
  StoreDirectoryAbsent,
  StoreDirectoryFound,
  StoreDirectoryUnreadable,
} from "../../src/domain/store-directory.ts"
import { TestLaunchPathRefused } from "../../src/domain/test-commands.ts"
import {
  preparedLevelWith,
  type ScratchLevelFiles,
} from "../../src/program/test-scratch.ts"

const path = "/Users/o/.tarlatan/scratch"

/** What the stand-in saw: each call by name, in order. */
type Calls = Array<string>

/**
 * A stand-in file system: nothing at the path at the first reading, then
 * a directory; `mkdir` ends as `mkdirFails` says; the directory is owned
 * by the user when `owned` says so.
 */
const standIn = (
  calls: Calls,
  mkdirFails: boolean,
  owned: boolean,
): ScratchLevelFiles => {
  const firstReading = () =>
    calls.filter((call) => call === "read").length === 1
  return {
    read: () =>
      Effect.sync(() => {
        calls.push("read")
        return firstReading()
          ? new StoreDirectoryAbsent({ parentPresent: true })
          : new StoreDirectoryFound({ link: false, directory: true })
      }),
    create: () =>
      Effect.suspend(() => {
        calls.push("create")
        return mkdirFails
          ? Effect.fail(
              new StoreDirectoryUnreadable({
                reason: "EEXIST: file already exists",
              }),
            )
          : Effect.void
      }),
    owned: () =>
      Effect.sync(() => {
        calls.push("owned")
        return owned
      }),
  }
}

/** A reading that finds a real directory every time. */
const foundEachTime = (calls: Calls) => () =>
  Effect.sync(() => {
    calls.push("read")
    return new StoreDirectoryFound({ link: false, directory: true })
  })

const belongsToAnother = new TestLaunchPathRefused({
  role: "the scratch directory",
  path,
  reason: "belongs to another user",
})

describe("a scratch level whose mkdir loses a race (correction 3, F2)", () => {
  it.effect(
    "refuses the directory another user made between the reading and mkdir",
    () =>
      Effect.gen(function* () {
        const calls: Calls = []
        const exit = yield* Effect.exit(
          preparedLevelWith(standIn(calls, true, false))(path),
        )
        expect(
          Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none(),
        ).toEqual(Option.some(belongsToAnother))
        expect(calls).toEqual(["read", "create", "read", "owned"])
      }),
  )

  it.effect("uses the directory the user's own process made in between", () =>
    Effect.gen(function* () {
      const calls: Calls = []
      const exit = yield* Effect.exit(
        preparedLevelWith(standIn(calls, true, true))(path),
      )
      expect(Exit.isSuccess(exit)).toBe(true)
      expect(calls).toEqual(["read", "create", "read", "owned"])
    }),
  )

  it.effect("checks the owner after a mkdir that succeeded too", () =>
    Effect.gen(function* () {
      const calls: Calls = []
      const exit = yield* Effect.exit(
        preparedLevelWith(standIn(calls, false, false))(path),
      )
      expect(
        Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none(),
      ).toEqual(Option.some(belongsToAnother))
      expect(calls).toEqual(["read", "create", "read", "owned"])
    }),
  )

  it.effect(
    "checks the owner of a directory found at the first reading, without " +
      "making one",
    () =>
      Effect.gen(function* () {
        const calls: Calls = []
        const found: ScratchLevelFiles = {
          ...standIn(calls, false, false),
          read: foundEachTime(calls),
        }
        const exit = yield* Effect.exit(preparedLevelWith(found)(path))
        expect(
          Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none(),
        ).toEqual(Option.some(belongsToAnother))
        expect(calls).toEqual(["read", "owned"])
      }),
  )
})
