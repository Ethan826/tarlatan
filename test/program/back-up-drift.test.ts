// `back-up`'s drift check through Program (dogfood-22 owner ruling 8,
// design finding 2): from a usable `AwaitingHandoff` and from
// `OpenNoAttempt` with a known tree, an unlogged edit refuses it with
// `Drift`, restoring nothing; a snapshot the raw checks refuse refuses it
// with `SnapshotRefused`; a target outside the targets is refused before
// any admission snapshot. After a rate-limited correction and from
// `Rejected` it runs with the edit and takes none; a held back-up's rerun
// takes none; and `retry` never checks drift. Admission snapshots are
// counted apart from the restore's own verification.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { BackUpToAttempt, BackUpToOpen } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  RateLimited,
  Success,
} from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  backedUpTo,
  implementedSession,
  incompleteRestore,
  toAttemptOf,
} from "./back-up-fixtures.ts"
import { endedImplement, retried } from "./retry-fixtures.ts"
import {
  driftedTo,
  editedTree,
  handAttempt,
  reasonTags,
} from "./drift-fixtures.ts"
import { afterImplement, commandOfCall, rejected } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { fakeKeptTree } from "./session-harness-fakes.ts"
import { opened } from "./session-steps.ts"

/**
 * Runs `effect` and expects exactly `tags`, nothing appended, nothing
 * restored and `snapshots` admission snapshots taken.
 */
const refusedTaking = (
  harness: Harness,
  effect: Effect.Effect<unknown, unknown>,
  tags: ReadonlyArray<string>,
  snapshots: number,
) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const taken = harness.snapshotCalls.length
    expect(reasonTags(yield* Effect.exit(effect))).toEqual(tags)
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(harness.restorerCalls).toEqual([])
    expect(harness.snapshotCalls.length - taken).toBe(snapshots)
  })

/** Runs `effect`, which must succeed, taking no admission snapshot. */
const runsTakingNone = (
  harness: Harness,
  effect: Effect.Effect<unknown, unknown>,
) =>
  Effect.gen(function* () {
    const taken = harness.snapshotCalls.length
    yield* effect
    expect(harness.snapshotCalls.length).toBe(taken)
  })

const driftFromAwaiting = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    driftedTo(harness, editedTree, ["greeting.txt"])
    yield* refusedTaking(
      harness,
      backedUpTo(harness, toAttemptOf(implementation)),
      ["Drift"],
      1,
    )
  })

const driftFromOpen = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    driftedTo(harness, editedTree, ["greeting.txt"])
    yield* refusedTaking(
      harness,
      backedUpTo(harness, new BackUpToOpen()),
      ["Drift"],
      1,
    )
  })

const rawChecksRefuse = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.snapshotScript.refused = true
    yield* refusedTaking(
      harness,
      backedUpTo(harness, new BackUpToOpen()),
      ["SnapshotRefused"],
      1,
    )
  })

const notATargetTakesNone = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    driftedTo(harness, editedTree, ["greeting.txt"])
    yield* refusedTaking(
      harness,
      backedUpTo(harness, new BackUpToAttempt({ opId: OpId.make("op-x") })),
      ["NotABackUpTarget"],
      0,
    )
  })

const afterRateLimitedCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const implementation = yield* handAttempt(
      harness,
      "op-impl",
      Roles.Implementer,
      new Success(),
      Option.some(fakeKeptTree),
    )
    yield* handAttempt(
      harness,
      "op-review",
      Roles.Reviewer,
      new ChangesRequested(),
      Option.none(),
    )
    yield* handAttempt(
      harness,
      "op-correct",
      Roles.Corrector,
      new RateLimited({ windows: [] }),
      Option.some(editedTree),
    )
    driftedTo(harness, editedTree, ["greeting.txt"])
    yield* runsTakingNone(
      harness,
      backedUpTo(harness, new BackUpToAttempt({ opId: implementation })),
    )
  })

const fromRejected = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    yield* rejected(harness)
    driftedTo(harness, editedTree, ["greeting.txt"])
    yield* runsTakingNone(harness, backedUpTo(harness, new BackUpToOpen()))
  })

const heldRerunTakesNone = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.restorerScript.results = [incompleteRestore]
    const taken = harness.snapshotCalls.length
    yield* Effect.exit(backedUpTo(harness, new BackUpToOpen()))
    expect(harness.snapshotCalls.length - taken).toBe(1)
    driftedTo(harness, editedTree, ["greeting.txt"])
    yield* runsTakingNone(harness, backedUpTo(harness, new BackUpToOpen()))
  })

const retryWithEdit = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    driftedTo(harness, editedTree, ["greeting.txt"])
    yield* runsTakingNone(harness, retried(harness))
  })

/** How many snapshots a list of git calls wrote. */
const writeTrees = (calls: Harness["gitCalls"]) =>
  Arr.length(
    Arr.filter(calls, (call) => commandOfCall(call)[0] === "write-tree"),
  )

const admissionCountedApart = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const admission = writeTrees(harness.gitCalls)
    const restore = writeTrees(harness.refGitCalls)
    yield* backedUpTo(harness, new BackUpToOpen())
    expect(writeTrees(harness.gitCalls) - admission).toBe(1)
    expect(writeTrees(harness.refGitCalls)).toBeGreaterThan(restore)
  })

describe("back-up's drift check", () => {
  it.effect("refuses an unlogged edit from a usable AwaitingHandoff", () =>
    withHarness({}, driftFromAwaiting),
  )
  it.effect("refuses an unlogged edit from OpenNoAttempt", () =>
    withHarness({}, driftFromOpen),
  )
  it.effect("refuses a snapshot the raw checks refuse", () =>
    withHarness({}, rawChecksRefuse),
  )
  it.effect("refuses a target outside the targets before any snapshot", () =>
    withHarness({}, notATargetTakesNone),
  )
  it.effect("runs with an edit after a rate-limited correction", () =>
    withHarness({}, afterRateLimitedCorrection),
  )
  it.effect("runs with an edit from Rejected", () =>
    withHarness({}, fromRejected),
  )
  it.effect("takes no admission snapshot on a held back-up's rerun", () =>
    withHarness({}, heldRerunTakesNone),
  )
  it.effect("is never checked by retry", () => withHarness({}, retryWithEdit))
  it.effect(
    "counts its admission snapshot apart from the restore's verification",
    () => withHarness({ repository: true }, admissionCountedApart),
    repositoryHarnessMillis,
  )
})
