// `tl change --settles` through Program over a disposable repository
// (dogfood-56 rulings 6 and 7, facts 1 and 3): after a review that raised
// F1 and F2 on `greeting.txt` and F3 on no file, a change that settles F2
// and F1 returns both qualified ids in the order given and appends, in
// one append, `SnapshotKept(KeptAtChange)`, `ChangeRecorded` and one
// `FindingSettled` per finding, in that order, logged by the coordinator.
// When one finding of two is refused, nothing is appended, no change ref
// is kept and no patch is published; a first finding that passes and a
// second that step 4 refuses are in change-settles-batch.test.ts. The
// steps run in ruling 7's order: a finding that names no file is refused
// before the snapshot finds nothing to log, which is refused before the
// path is checked, and the path is checked before the snapshot is kept.
// The shared steps are in change-settles-steps.ts. Counterexamples: one
// event for both findings; a second append; two checks in the wrong
// order; the path checked after the patch is published; the other finding
// recorded alone.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import {
  ChangeRecorded,
  FindingSettled,
  SnapshotKept,
} from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  changeKeeps,
  evidence,
  patches,
  raised,
  settling,
} from "./change-settles-steps.ts"
import { reasonTags } from "./drift-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { type Harness } from "./session-harness-types.ts"

/** The tags of the reasons a refused settling change gives. */
const refusedWith = (
  harness: Harness,
  settles: ReadonlyArray<string>,
  reviewOpId: OpId,
) => Effect.map(Effect.exit(settling(harness, settles, reviewOpId)), reasonTags)

/** What a settlement here records beside its change. */
const recordedOf = (event: ProjectEvent | undefined) =>
  Schema.is(FindingSettled)(event)
    ? [event.findingId, event.changeOpId, event.evidence, event.summary]
    : []

/** The batch's kinds, in order. */
const batchKinds = [
  Schema.is(SnapshotKept),
  Schema.is(ChangeRecorded),
  Schema.is(FindingSettled),
  Schema.is(FindingSettled),
]

const settlesTwo = (harness: Harness) =>
  Effect.gen(function* () {
    const reviewOpId = yield* raised(harness)
    writeFileSync(`${harness.worktree.path}/greeting.txt`, "Hello, Ada.\n")
    const before = yield* eventsOf(harness)
    const appends: Array<ReadonlyArray<ProjectEvent>> = []
    const logged = yield* settling(harness, ["F2", "F1"], reviewOpId, appends)
    expect(logged.settled).toEqual([`${reviewOpId}:F2`, `${reviewOpId}:F1`])
    expect(appends.length).toBe(1)
    const added = (yield* eventsOf(harness)).slice(before.length)
    expect(added.length).toBe(batchKinds.length)
    expect(batchKinds.map((is, index) => is(added[index]))).toEqual(
      batchKinds.map(() => true),
    )
    const change = added[1]
    expect(Schema.is(ChangeRecorded)(change) && change.by).toBe(
      ChangeAuthors.Coordinator,
    )
    expect([recordedOf(added[2]), recordedOf(added[3])]).toEqual([
      ["F2", logged.opId, evidence, "The greeting lacks a stop."],
      ["F1", logged.opId, evidence, "The greeting lacks a name."],
    ])
  })

const leavesNothing = (harness: Harness) =>
  Effect.gen(function* () {
    const reviewOpId = yield* raised(harness)
    writeFileSync(`${harness.worktree.path}/other.txt`, "Elsewhere.\n")
    const before = yield* eventsOf(harness)
    const keeps = changeKeeps(harness)
    expect(yield* refusedWith(harness, ["F1", "F3"], reviewOpId)).toEqual([
      "FindingNamesNoFile",
    ])
    expect(yield* refusedWith(harness, ["F1"], reviewOpId)).toEqual([
      "ChangeMissesFinding",
    ])
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(changeKeeps(harness)).toBe(keeps)
    expect(patches(harness)).toEqual([])
  })

const inStepOrder = (harness: Harness) =>
  Effect.gen(function* () {
    const reviewOpId = yield* raised(harness)
    expect(yield* refusedWith(harness, ["F3"], reviewOpId)).toEqual([
      "FindingNamesNoFile",
    ])
    expect(yield* refusedWith(harness, ["F1"], reviewOpId)).toEqual([
      "NothingChanged",
    ])
  })

describe("tl change --settles through Program", () => {
  it.effect(
    "settles two findings in one append, in the order given",
    () => withHarness({ repository: true }, settlesTwo),
    repositoryHarnessMillis,
  )
  it.effect(
    "appends nothing and keeps nothing when one of two is refused",
    () => withHarness({ repository: true }, leavesNothing),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses in ruling 7's order of steps",
    () => withHarness({ repository: true }, inStepOrder),
    repositoryHarnessMillis,
  )
})
