// `implement`'s start snapshot through Program (dogfood-22 owner ruling 8,
// F9): after a change logged in `OpenNoAttempt`, `implement` runs, taking
// exactly one snapshot, whose tree, the change's `to`, the keeper keeps
// at its start with `keep`, never `takeAndKeep`. The snapshot comes before
// admission: one the raw checks refuse is `SnapshotRefused` with no
// grant, and drift paths git cannot give stop it with `ChangedPathsUnread`
// with no grant and nothing appended.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { KeptAtStart } from "../../src/domain/kept-points.ts"
import { Grant } from "../../src/domain/ledger-rows.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { implement } from "../../src/program/implement.ts"
import { ChangedPathsUnread } from "../../src/program/session-errors.ts"
import { changed, fakeChangeGit, freshPatchScript } from "./change-steps.ts"
import { driftedTo, editedTree, reasonTags } from "./drift-fixtures.ts"
import { eventsOf, rowsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, opened } from "./session-steps.ts"

/** The keeper's calls at an attempt's start. */
const startCalls = (harness: Harness) =>
  Arr.filter(harness.keeperCalls, (call) =>
    call.kind === "removeSessionRefs"
      ? false
      : Schema.is(KeptAtStart)(call.request.point),
  )

/** The grants in the ledger. */
const grants = (harness: Harness) =>
  Effect.map(rowsOf(harness), (rows) =>
    Arr.length(Arr.filter(rows, Schema.is(Grant))),
  )

const startsOnTheChange = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    driftedTo(harness, editedTree, ["greeting.txt"])
    const logged = yield* changed(
      harness,
      Option.some(fakeChangeGit([], freshPatchScript())),
    )
    const taken = harness.snapshotCalls.length
    const recorded = yield* implement(harness.context, { waive: false })
    expect(recorded.outcome).toEqual(new Success())
    expect(harness.snapshotCalls.length - taken).toBe(1)
    expect(startCalls(harness)).toMatchObject([
      {
        kind: "keep",
        tree: logged.to,
        request: { point: { _tag: "KeptAtStart", opId: recorded.opId } },
      },
    ])
    expect(logged.to).toBe(editedTree)
  })

const rawRefusalBeforeAdmission = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.snapshotScript.refused = true
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(
      implement(harness.context, { waive: false }),
    )
    expect(reasonTags(exit)).toEqual(["SnapshotRefused"])
    expect(yield* grants(harness)).toBe(0)
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(startCalls(harness)).toEqual([])
  })

/**
 * The drift paths' read answers `output`: `implement` stops before
 * admission.
 */
const pathsUnread =
  (output: { exitCode: number; stdout: string; stderr: string }) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      driftedTo(harness, editedTree, [])
      harness.snapshotScript.pathChanges = Option.some(output)
      const before = yield* eventsOf(harness)
      failsWith(
        yield* Effect.exit(implement(harness.context, { waive: false })),
        Schema.is(ChangedPathsUnread),
      )
      expect(yield* grants(harness)).toBe(0)
      expect(yield* eventsOf(harness)).toEqual(before)
      expect(harness.client.launches).toEqual([])
    })

describe("implement's start snapshot", () => {
  it.effect(
    "after a change in OpenNoAttempt, takes one snapshot and keeps the " +
      "change's tree at its start",
    () => withHarness({}, startsOnTheChange),
  )
  it.effect("a raw-check refusal is SnapshotRefused, before any grant", () =>
    withHarness({}, rawRefusalBeforeAdmission),
  )
  it.effect("drift paths git exits non-zero on are ChangedPathsUnread", () =>
    withHarness(
      {},
      pathsUnread({ exitCode: 128, stdout: "", stderr: "fatal: bad tree" }),
    ),
  )
  it.effect("undecodable drift paths are ChangedPathsUnread", () =>
    withHarness(
      {},
      pathsUnread({ exitCode: 0, stdout: "garbage", stderr: "" }),
    ),
  )
})
