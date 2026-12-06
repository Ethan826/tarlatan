// `tl change`'s run through Program over the made-up worktree (dogfood-22
// owner rulings 7 and 10): the snapshot kept on the change's ref, then
// the patch read and published, then one append of
// [`SnapshotKept(KeptAtChange)`, `ChangeRecorded`] at the position read,
// and `ChangeLogged` returned. A failed patch read, a failed publish and a
// moved position each leave the ref an orphan and append nothing, and a
// rerun succeeds under a fresh op id. Drift paths that cannot be read are
// change-paths-unread.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { existsSync, readFileSync } from "node:fs"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import {
  LogPosition,
  PositionMoved,
  SnapshotKept,
} from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { KeptAtChange } from "../../src/domain/kept-points.ts"
import { foldSession } from "../../src/features/session.ts"
import { currentTreeOf } from "../../src/features/session-current-tree.ts"
import { ChangePatchUnread } from "../../src/program/change-git.ts"
import { ChangeLogged } from "../../src/program/change.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import {
  changed,
  changeNote,
  fakeChangeGit,
  fakePatchBytes,
  freshPatchScript,
  type PatchCall,
  type PatchScript,
} from "./change-steps.ts"
import { driftedTo, editedTree } from "./drift-fixtures.ts"
import { sessionIdOf } from "./handoff-steps.ts"
import {
  eventsOf,
  logBatch,
  published,
  withHarness,
} from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { head } from "./session-harness-constants.ts"
import { emptyDigest, fakeKeptTree } from "./session-harness-fakes.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { failsWith, opened } from "./session-steps.ts"

/** `tl change` over `harness` with the fake patch read of `script`. */
const fakeChanged = (
  harness: Harness,
  calls: Array<PatchCall>,
  script: PatchScript,
) => changed(harness, Option.some(fakeChangeGit(calls, script)))

/** The op ids of the change refs the fake keeper kept, in order. */
const changeRefOps = (harness: Harness): ReadonlyArray<OpId> =>
  Arr.flatMap(harness.keeperCalls, (call) =>
    call.kind === "keep" && Schema.is(KeptAtChange)(call.request.point)
      ? [call.request.point.opId]
      : [],
  )

const logsTheChange = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const sessionId = yield* sessionIdOf(harness)
    driftedTo(harness, editedTree, ["greeting.txt"])
    const calls: Array<PatchCall> = []
    const result = yield* fakeChanged(harness, calls, freshPatchScript())
    const paths = [
      { path: "greeting.txt", status: PathChangeStatuses.Modified },
    ]
    expect(result).toEqual(
      new ChangeLogged({
        opId: result.opId,
        from: fakeKeptTree,
        to: editedTree,
        paths,
      }),
    )
    expect(calls).toEqual([{ from: fakeKeptTree, to: editedTree }])
    expect(harness.snapshotCalls).toEqual([head])
    expect(harness.trace).toMatchObject([
      published(".change.patch"),
      logBatch("SnapshotKept", "ChangeRecorded"),
    ])
    expect(Arr.last(harness.keeperCalls)).toEqual(
      Option.some({
        kind: "keep",
        tree: editedTree,
        request: {
          sessionId,
          point: new KeptAtChange({ opId: result.opId }),
          base: head,
        },
      }),
    )
    const patchFile = `${harness.dir}/${sessionId}.${result.opId}.change.patch`
    const events = yield* eventsOf(harness)
    expect(Arr.takeRight(events, 2)).toEqual([
      new SnapshotKept({
        sessionId,
        point: new KeptAtChange({ opId: result.opId }),
        tree: editedTree,
        ref: `refs/tarlatan/${sessionId}/${result.opId}/change`,
        excludeDigest: emptyDigest,
      }),
      new ChangeRecorded({
        sessionId,
        opId: result.opId,
        by: ChangeAuthors.Owner,
        note: changeNote,
        from: fakeKeptTree,
        to: editedTree,
        paths,
        patchFile,
        patchDigest: Sha256.make(sha256Of(fakePatchBytes)),
      }),
    ])
    expect(Array.from(readFileSync(patchFile))).toEqual(
      Array.from(fakePatchBytes),
    )
    expect(currentTreeOf(foldSession(events).state)).toEqual(
      Option.some(editedTree),
    )
  })

/**
 * A change that fails after its ref with `fail` set, then a rerun: the
 * failure appends nothing and leaves the ref, and the rerun logs under a
 * fresh op id.
 */
const failsThenReruns =
  (
    fail: (harness: Harness, script: PatchScript) => void,
    guard: (error: unknown) => boolean,
    afterFailure: (
      harness: Harness,
      orphan: OpId | undefined,
    ) => Effect.Effect<void> = () => Effect.void,
  ) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      driftedTo(harness, editedTree, ["greeting.txt"])
      const script = freshPatchScript()
      fail(harness, script)
      const before = yield* eventsOf(harness)
      const exit = yield* Effect.exit(fakeChanged(harness, [], script))
      failsWith(exit, guard)
      expect(yield* eventsOf(harness)).toEqual(before)
      const [orphan] = changeRefOps(harness)
      expect(changeRefOps(harness)).toHaveLength(1)
      yield* afterFailure(harness, orphan)
      script.fails = false
      const rerun = yield* fakeChanged(harness, [], script)
      expect(rerun.opId).not.toBe(orphan)
      expect(changeRefOps(harness)).toEqual([orphan, rerun.opId])
      const events = yield* eventsOf(harness)
      expect(Arr.length(events)).toBe(Arr.length(before) + 2)
    })

const patchReadFails = failsThenReruns((_harness, script) => {
  script.fails = true
}, Schema.is(ChangePatchUnread))

const publishFails = failsThenReruns((harness) => {
  harness.inject.publishFails = Option.some((path) =>
    path.endsWith(".change.patch"),
  )
}, Schema.is(StateFileFailed))

/**
 * After a moved position the patch the failed change published is still
 * there, unnamed, with the fake patch's bytes (F4 of review
 * mxbokj7h-fa2gsv).
 */
const patchRemains = (harness: Harness, orphan: OpId | undefined) =>
  Effect.gen(function* () {
    const sessionId = yield* sessionIdOf(harness)
    const name = `${sessionId}.${String(orphan)}.change.patch`
    const patchFile = `${harness.dir}/${name}`
    expect(orphan).toBeDefined()
    expect(existsSync(patchFile)).toBe(true)
    expect(Array.from(readFileSync(patchFile))).toEqual(
      Array.from(fakePatchBytes),
    )
  }).pipe(Effect.orDie)

const positionMoved = failsThenReruns(
  (harness) => {
    harness.inject.appendFails = Option.some((events) =>
      Arr.some(events, Schema.is(ChangeRecorded))
        ? Option.some(
            new PositionMoved({
              expected: LogPosition.make(0),
              actual: LogPosition.make(1),
            }),
          )
        : Option.none(),
    )
  },
  Schema.is(PositionMoved),
  patchRemains,
)

describe("tl change through Program", () => {
  it.effect(
    "keeps the ref, publishes the patch, then appends [SnapshotKept, " +
      "ChangeRecorded] in one batch and returns ChangeLogged",
    () => withHarness({}, logsTheChange),
  )
  it.effect("a failed patch read leaves the ref and appends nothing", () =>
    withHarness({}, patchReadFails),
  )
  it.effect("a failed publish leaves the ref and appends nothing", () =>
    withHarness({}, publishFails),
  )
  it.effect(
    "a moved position leaves the ref and the published patch and appends " +
      "nothing",
    () => withHarness({}, positionMoved),
  )
})
