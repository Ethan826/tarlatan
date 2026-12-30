// A settling change's batch in a real SQLite log (dogfood-56, facts 1 and
// 2): `[SnapshotKept(KeptAtChange), ChangeRecorded, FindingSettled,
// FindingSettled]` raises a log at 3, and one at 5, to 6 in its own
// append, the rows in that order, and a batch made to fail at its third
// row, the first settlement, leaves the version and the log as they were.
// A change with no settlement raises a log at 3 to 5 and leaves one at 5
// or 6 as it is. Counterexamples: one event for both findings; the version
// raised in a transaction of its own; a version left at 6 after the third
// insert fails; every change raising the log to 6.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  ChangeAuthors,
  ChangeRecorded,
} from "../../src/domain/change-events.ts"
import {
  FindingSettled,
  ProjectLogError,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtChange } from "../../src/domain/kept-points.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"
import { rawExec, setVersion, versionOf } from "./store-version-fixtures.ts"
import {
  at,
  bound,
  eventsOf,
  logIn,
  openedOnce,
  withDir,
} from "./project-log-fixtures.ts"

const sessionId = SessionId.make("s-1")
const changeOp = OpId.make("op-c1")
const to = Revision.make("f".repeat(40))

/** The change's kept tree. */
const kept = new SnapshotKept({
  sessionId,
  point: new KeptAtChange({ opId: changeOp }),
  tree: to,
  ref: `refs/tarlatan/s-1/${changeOp}/change`,
  excludeDigest: Sha256.make("d".repeat(64)),
})

/** The change. */
const change = new ChangeRecorded({
  sessionId,
  opId: changeOp,
  by: ChangeAuthors.Coordinator,
  note: "Named the greeting.",
  from: Revision.make("e".repeat(40)),
  to,
  paths: [],
  patchFile: `/state/s-1.${changeOp}.change.patch`,
  patchDigest: Sha256.make("c".repeat(64)),
})

/** The settlement of finding `findingId` of review op-2. */
const settled = (findingId: string) =>
  new FindingSettled({
    sessionId,
    reviewOpId: OpId.make("op-2"),
    findingId,
    changeOpId: changeOp,
    evidence: "The greeting names Ada.",
    summary: `The summary of ${findingId}.`,
  })

/** The batch of a change that settles F1 and F2. */
const settlingBatch = [kept, change, settled("F1"), settled("F2")]

/** A log at `version` with one event, made by the writer and stamped. */
const logAt = (path: string, version: number) =>
  Effect.andThen(
    openedOnce(path, (log) => log.append(at(0), [bound])),
    setVersion(path, version),
  )

const raisesToSix = (version: number, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    yield* openedOnce(path, (log) => log.append(at(1), settlingBatch))
    expect(yield* versionOf(path)).toBe(6)
    expect(yield* openedOnce(path, eventsOf)).toEqual([
      [1, bound],
      [2, kept],
      [3, change],
      [4, settled("F1")],
      [5, settled("F2")],
    ])
  })

/** A trigger that aborts the insert of position 4, the first settlement. */
const failsAtThirdRow =
  "CREATE TRIGGER t BEFORE INSERT ON events WHEN NEW.position = 4 " +
  "BEGIN SELECT RAISE(ABORT, 'x'); END"

const rolledBack = (version: number, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    const failed = yield* openedOnce(path, (log) =>
      Effect.andThen(
        rawExec(path, failsAtThirdRow),
        Effect.flip(log.append(at(1), settlingBatch)),
      ),
    )
    expect(failed).toEqual(new ProjectLogError({ reason: "x" }))
    expect(yield* versionOf(path)).toBe(version)
    expect(yield* openedOnce(path, eventsOf)).toEqual([[1, bound]])
  })

const plainChange = (version: number, expected: number, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    yield* openedOnce(path, (log) => log.append(at(1), [kept, change]))
    expect(yield* versionOf(path)).toBe(expected)
  })

describe("a settling change's batch in the project log", () => {
  for (const version of [3, 5]) {
    it.effect(`raises a log at ${String(version)} to 6 in one append`, () =>
      withDir((dir) => raisesToSix(version, dir)),
    )
    it.effect(`leaves a log at ${String(version)} when a row fails`, () =>
      withDir((dir) => rolledBack(version, dir)),
    )
  }

  it.effect("raises a log at 3 to 5 for a change with no settlement", () =>
    withDir((dir) => plainChange(3, 5, dir)),
  )

  it.effect("leaves a log at 5 or 6 as it is for such a change", () =>
    Effect.andThen(
      withDir((dir) => plainChange(5, 5, dir)),
      withDir((dir) => plainChange(6, 6, dir)),
    ),
  )
})
