// A logged change's patch file (dogfood-25 owner ruling 14; finding F9 of
// review mxdgizrc-u04zr5), through Program with real snapshots. After a
// review and a change logged with `tl change`, `correct` reads the
// change's published patch for its brief. A patch whose bytes changed
// refuses it with `ChangePatchChanged`; a missing patch, and one whose
// read fails (a directory where the file was), fail it with
// `ChangePatchUnreadable`, as does a FIFO with no writer, which the read
// must not block on (finding F2 of review mxdipt2p-ex8mkr); each error
// names the change's operation and
// the patch's path. Each stops before batch I, as `FindingsFileUnreadable`
// does: with no waiver armed the log is unchanged and nothing launches;
// with Claude's waiver armed it expires, as that precedent asserts
// (waiver-refusals-expire.test.ts).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { spawnSync } from "node:child_process"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { ChangeRecorded } from "../../src/domain/change-events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { Intended } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import {
  ChangePatchChanged,
  ChangePatchUnreadable,
} from "../../src/program/session-errors.ts"
import { afterFindings, corrected, eventsWhere } from "./handoff-steps.ts"
import { changed } from "./change-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { armed, expiresWaiver } from "./waiver-refusals-fixtures.ts"

/** The error a spoiled patch must fail `correct` with. */
type PatchError = ChangePatchChanged | ChangePatchUnreadable

/** Whether an error is one of the two patch errors. */
const isPatchError = Schema.is(
  Schema.Union([ChangePatchChanged, ChangePatchUnreadable]),
)

/** How a test spoils the patch at `path`, and the error that follows. */
interface Spoiling {
  readonly spoil: (path: string) => void
  readonly error: (opId: OpId, path: string) => PatchError
}

/** Rewrites the patch with other bytes: `ChangePatchChanged`. */
const tampered: Spoiling = {
  spoil: (path) => {
    writeFileSync(path, "tampered\n")
  },
  error: (opId, path) => new ChangePatchChanged({ opId, path }),
}

/** Removes the patch: `ChangePatchUnreadable`. */
const removed: Spoiling = {
  spoil: (path) => {
    rmSync(path, { recursive: false, force: true })
  },
  error: (opId, path) => new ChangePatchUnreadable({ opId, path }),
}

/**
 * Puts a directory where the patch was, so the file's read fails rather
 * than finding nothing: `ChangePatchUnreadable`.
 */
const unreadable: Spoiling = {
  spoil: (path) => {
    rmSync(path, { recursive: false, force: true })
    mkdirSync(path)
  },
  error: (opId, path) => new ChangePatchUnreadable({ opId, path }),
}

/**
 * After a review, a change logged on `greeting.txt` whose patch `spoiling`
 * then alters; returns the error `correct` must fail with.
 */
const spoiledAfterReview = (harness: Harness, spoiling: Spoiling) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    writeFileSync(
      `${harness.worktree.path}/greeting.txt`,
      "Fixed by the owner.\n",
    )
    yield* changed(harness)
    const all = yield* eventsWhere(harness, Schema.is(ChangeRecorded))
    const change = yield* Effect.fromOption(Arr.last(all))
    spoiling.spoil(change.patchFile)
    return spoiling.error(change.opId, change.patchFile)
  })

/**
 * With no waiver armed: `correct` fails with exactly the expected error,
 * the log is unchanged (no `Intended` beyond the implementation's and the
 * review's) and nothing launches.
 */
const stopsWithLogUnchanged = (spoiling: Spoiling) => (harness: Harness) =>
  Effect.gen(function* () {
    const expected = yield* spoiledAfterReview(harness, spoiling)
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    const exit = yield* Effect.exit(corrected(harness))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(Option.getOrUndefined(Exit.findErrorOption(exit))).toEqual(expected)
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(Arr.filter(before, Schema.is(Intended))).toHaveLength(2)
    expect(harness.client.launches.length).toBe(launches)
  })

/**
 * With Claude's waiver armed: `correct` fails with exactly the expected
 * error, launches nothing and expires the waiver.
 */
const expiresTheWaiver = (spoiling: Spoiling) => (harness: Harness) =>
  Effect.gen(function* () {
    const expected = yield* spoiledAfterReview(harness, spoiling)
    yield* armed(harness, Clients.Claude)
    const isChanged = Schema.is(ChangePatchChanged)
    const exactly = (error: unknown) =>
      isPatchError(error) &&
      isChanged(error) === isChanged(expected) &&
      error.opId === expected.opId &&
      error.path === expected.path
    yield* expiresWaiver(harness, Clients.Claude, corrected(harness), exactly)
  })

/**
 * Puts a FIFO with no writer where the patch was (finding F2 of review
 * mxdipt2p-ex8mkr): a read that opened it blocking would hang `correct`
 * while it holds the project lock, past the test's time limit, so it must
 * be `ChangePatchUnreadable` at once.
 */
const fifo: Spoiling = {
  spoil: (path) => {
    rmSync(path, { recursive: false, force: true })
    const made = spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" })
    expect(made.status).toBe(0)
  },
  error: (opId, path) => new ChangePatchUnreadable({ opId, path }),
}

/** Each spoiling, named. */
const spoilings: ReadonlyArray<readonly [string, Spoiling]> = [
  ["ChangePatchChanged when its bytes changed", tampered],
  ["ChangePatchUnreadable when it is missing", removed],
  ["ChangePatchUnreadable when its read fails", unreadable],
  ["ChangePatchUnreadable when a FIFO is there", fifo],
]

describe("a logged change's patch file (dogfood-25 owner ruling 14)", () => {
  Arr.forEach(spoilings, ([name, spoiling]) => {
    it.effect(
      `stops correct with ${name}, before batch I, the log unchanged`,
      () => withHarness({ repository: true }, stopsWithLogUnchanged(spoiling)),
      repositoryHarnessMillis,
    )
    it.effect(
      `stops correct with ${name}, expiring Claude's armed waiver`,
      () => withHarness({ repository: true }, expiresTheWaiver(spoiling)),
      repositoryHarnessMillis,
    )
  })
})
