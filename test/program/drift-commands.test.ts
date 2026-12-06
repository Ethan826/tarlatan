// Drift per command through Program (dogfood-22 owner rulings 5 to 7, F1,
// F8): a tracked hand edit refuses `implement`, `review` and `correct`
// with `Drift` naming the current tree, the snapshot and the path, and
// `correct` also with `TreeChanged`, each launching, keeping, writing a
// ref and appending nothing (re-review and `close --finished` are in
// drift-handoff.test.ts); 53 differing paths show the first 50 in git's
// order and the 3 beyond; and a legacy session whose review was handed a
// tree R other than the current tree C refuses `correct` with `Drift`
// alone until `tl change` logs R, after which `correct` runs.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { PathChangeStatuses } from "../../src/domain/change-events.ts"
import { SnapshotKept } from "../../src/domain/events.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { implement } from "../../src/program/implement.ts"
import { attestedCorrect, attestedReview } from "./handoff-commands.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { changed } from "./change-steps.ts"
import {
  keptOf,
  launchedAt,
  snapshotNow,
} from "./back-up-repository-fixtures.ts"
import { driftedTo, editedTree, reasonsOf } from "./drift-fixtures.ts"
import { driftRefuses, greetingModified, handEdit } from "./drift-refusals.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { fakeKeptTree } from "./session-harness-fakes.ts"
import { append, opened } from "./session-steps.ts"

const implementDrifts = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const open = yield* keptOf(harness, "open")
    handEdit(harness)
    yield* driftRefuses(
      harness,
      implement(harness.context, { waive: false }),
      ["Drift"],
      open.tree,
    )
  })

const reviewDrifts = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    const end = yield* keptOf(harness, "end", Option.some(implementation.opId))
    handEdit(harness)
    yield* driftRefuses(harness, attestedReview(harness), ["Drift"], end.tree)
  })

const correctDrifts = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    const end = yield* keptOf(harness, "end", Option.some(implementation.opId))
    handEdit(harness)
    yield* driftRefuses(
      harness,
      attestedCorrect(harness),
      ["TreeChanged", "Drift"],
      end.tree,
    )
  })

/** The number of differing paths past what `Drift` lists. */
const beyond = 3

/** The paths `Drift` lists at most. */
const shown = 50

const manyPathsShowFifty = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const paths = Arr.makeBy(
      shown + beyond,
      (index) => `file-${String(index).padStart(2, "0")}.txt`,
    )
    driftedTo(harness, editedTree, paths)
    const reasons = reasonsOf(
      yield* Effect.exit(implement(harness.context, { waive: false })),
    )
    expect(reasons).toHaveLength(1)
    expect(reasons[0]).toMatchObject({
      _tag: "Drift",
      current: fakeKeptTree,
      found: editedTree,
      paths: Arr.map(Arr.take(paths, shown), (path) => ({
        path,
        status: PathChangeStatuses.Modified,
      })),
      pathsBeyond: beyond,
    })
  })

/**
 * The legacy session: the review was handed R, a tree an unlogged edit
 * made, while the fold's current tree is C, the implementation's end. It
 * is built by keeping the implementation's end at R for the review, then
 * at C again, as only a log written before this release could be.
 */
const legacyCorrect = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const sessionId = yield* sessionIdOf(harness)
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    const opId = implementation.opId
    const end = yield* keptOf(harness, "end", Option.some(opId))
    handEdit(harness, "Edited before the review.\n")
    const edited = yield* snapshotNow(harness)
    const keptEndAt = (tree: typeof edited) =>
      new SnapshotKept({
        sessionId,
        point: new KeptAtEnd({ opId }),
        tree,
        ref: end.ref,
        excludeDigest: end.excludeDigest,
      })
    yield* append(harness, [keptEndAt(edited)])
    yield* reviewed(harness)
    yield* append(harness, [keptEndAt(end.tree)])
    const reasons = reasonsOf(yield* Effect.exit(attestedCorrect(harness)))
    expect(reasons).toHaveLength(1)
    expect(reasons[0]).toMatchObject({
      _tag: "Drift",
      current: end.tree,
      found: edited,
      paths: greetingModified,
    })
    const logged = yield* changed(harness)
    expect([logged.from, logged.to]).toEqual([end.tree, edited])
    expect((yield* corrected(harness)).outcome).toEqual(new Success())
  })

describe("drift through Program", () => {
  it.effect(
    "a hand edit refuses implement with Drift",
    () => withHarness({ repository: true }, implementDrifts),
    repositoryHarnessMillis,
  )
  it.effect(
    "a hand edit refuses review with Drift",
    () => withHarness({ repository: true }, reviewDrifts),
    repositoryHarnessMillis,
  )
  it.effect(
    "a hand edit refuses correct with TreeChanged and Drift",
    () => withHarness({ repository: true }, correctDrifts),
    repositoryHarnessMillis,
  )
  it.effect("53 paths show the first 50 in git's order and 3 beyond", () =>
    withHarness({}, manyPathsShowFifty),
  )
  it.effect(
    "a legacy session refuses correct with Drift alone until tl change " +
      "logs the reviewed tree",
    () => withHarness({ repository: true }, legacyCorrect),
    repositoryHarnessMillis,
  )
})
