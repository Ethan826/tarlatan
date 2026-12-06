// `tl change`'s refusals through Program (dogfood-22 owner ruling 10, design
// finding 1), each with its exact reasons, appending nothing and keeping
// no ref: no session; an incomplete, interrupted, unusable or rejected
// attempt (`WrongState`); a held restore (`RestoreHeld`); a moved HEAD,
// refused before any snapshot; a snapshot the raw checks refuse; and no
// edit (`NothingChanged`), refused only after a snapshot was taken.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { BackUpToOpen, Finished } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtChange } from "../../src/domain/kept-points.ts"
import { stepEnded } from "../../src/program/session.ts"
import { claudeCrash } from "../fixtures/clients/claude-crash.ts"
import {
  backedUpTo,
  failAppendOf,
  firstOf,
  implementedSession,
  incompleteRestore,
  plainImplement,
} from "./back-up-fixtures.ts"
import {
  changed,
  changeContextOf,
  fakeChangeGit,
  freshPatchScript,
} from "./change-steps.ts"
import { driftedTo, editedTree, reasonTags } from "./drift-fixtures.ts"
import { implemented, rejected } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { fakeKeptTree } from "./session-harness-fakes.ts"
import { opened } from "./session-steps.ts"
import { logChange } from "../../src/program/change.ts"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import { Intended } from "../../src/domain/events.ts"

/** A HEAD other than the session's base. */
const movedHead = Revision.make("3".repeat(40))

/** How a test runs `tl change` over the harness. */
type ChangeRun = (harness: Harness) => Effect.Effect<unknown, unknown>

/** `tl change` with the fake patch read. */
const changedWithFakeGit = (harness: Harness) =>
  changed(harness, Option.some(fakeChangeGit([], freshPatchScript())))

/**
 * `tl change` whose worktree check dies if it runs, for a refusal ruling 10
 * puts in phase 1: reaching the check fails the test (correction finding 2).
 */
const changedBlind = (harness: Harness) => {
  const context = changeContextOf(
    harness,
    fakeChangeGit([], freshPatchScript()),
  )
  return logChange(
    {
      ...context,
      capabilities: {
        ...context.capabilities,
        checkWorktree: () => Effect.die("the worktree check ran in phase 1"),
      },
    },
    { by: ChangeAuthors.Owner, note: "A hand edit." },
  )
}

/**
 * Runs `tl change` after `setup` with an edit in place and expects exactly
 * `reasons`, nothing appended, no change ref and, when `snapshots` is
 * given, that many snapshots taken by the change.
 */
const refusedAfter =
  (
    setup: (harness: Harness) => Effect.Effect<unknown, unknown>,
    reasons: ReadonlyArray<string>,
    snapshots: Option.Option<number> = Option.none(),
    run: ChangeRun = changedWithFakeGit,
  ) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* setup(harness)
      driftedTo(harness, editedTree, ["greeting.txt"])
      const before = yield* eventsOf(harness)
      const taken = harness.snapshotCalls.length
      const exit = yield* Effect.exit(run(harness))
      expect(reasonTags(exit)).toEqual(reasons)
      expect(yield* eventsOf(harness)).toEqual(before)
      expect(
        harness.keeperCalls.some(
          (call) =>
            call.kind === "keep" && Schema.is(KeptAtChange)(call.request.point),
        ),
      ).toBe(false)
      Option.match(snapshots, {
        onNone: () => undefined,
        onSome: (count) => {
          expect(harness.snapshotCalls.length - taken).toBe(count)
        },
      })
    })

/**
 * {@link refusedAfter} for a refusal of phase 1: no snapshot, and the
 * worktree check never reached.
 */
const refusedInPhaseOne = (
  setup: (harness: Harness) => Effect.Effect<unknown, unknown>,
  reasons: ReadonlyArray<string>,
) => refusedAfter(setup, reasons, Option.some(0), changedBlind)

/** No setup: no session was opened. */
const nothing = () => Effect.void

const incomplete = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failAppendOf(harness, Schema.is(Finished))
    expect(Exit.isFailure(yield* Effect.exit(plainImplement(harness)))).toBe(
      true,
    )
    harness.inject.appendFails = Option.none()
  })

const interrupted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* incomplete(harness)
    const intent = yield* firstOf(harness, Schema.is(Intended))
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
  })

const unusable = (harness: Harness) =>
  Effect.andThen(opened(harness), implemented(harness, claudeCrash))

const afterReject = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    yield* rejected(harness)
  })

const heldBackUp = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.restorerScript.results = [incompleteRestore]
    expect(
      Exit.isFailure(
        yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      ),
    ).toBe(true)
  })

const refusedOnMovedHead = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    driftedTo(harness, editedTree, ["greeting.txt"])
    const before = yield* eventsOf(harness)
    const taken = harness.snapshotCalls.length
    const context = changeContextOf(
      harness,
      fakeChangeGit([], freshPatchScript()),
    )
    const exit = yield* Effect.exit(
      logChange(
        {
          ...context,
          capabilities: {
            ...context.capabilities,
            checkWorktree: () => Effect.succeed(movedHead),
          },
        },
        { by: ChangeAuthors.Coordinator, note: "A hand edit." },
      ),
    )
    expect(reasonTags(exit)).toEqual(["HeadMoved"])
    expect(harness.snapshotCalls.length).toBe(taken)
    expect(yield* eventsOf(harness)).toEqual(before)
  })

/** An implementation whose snapshot then fails the raw checks. */
const rawChecksFail = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.snapshotScript.refused = true
  })

const noEdit = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.snapshotScript.tree = Option.some(fakeKeptTree)
    harness.snapshotScript.pathChanges = Option.none()
  })

/**
 * {@link refusedAfter} for a setup that leaves the worktree as the session
 * kept it, so the snapshot equals the current tree.
 */
const refusedUnchanged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* noEdit(harness)
    const before = yield* eventsOf(harness)
    const taken = harness.snapshotCalls.length
    const exit = yield* Effect.exit(
      changed(harness, Option.some(fakeChangeGit([], freshPatchScript()))),
    )
    expect(reasonTags(exit)).toEqual(["NothingChanged"])
    expect(harness.snapshotCalls.length - taken).toBe(1)
    expect(yield* eventsOf(harness)).toEqual(before)
  })

describe("tl change's refusals", () => {
  it.effect("with no session: WrongState, in phase 1", () =>
    withHarness({}, refusedInPhaseOne(nothing, ["WrongState"])),
  )
  it.effect("with an attempt incomplete: WrongState, in phase 1", () =>
    withHarness({}, refusedInPhaseOne(incomplete, ["WrongState"])),
  )
  it.effect("when Interrupted: WrongState, in phase 1", () =>
    withHarness({}, refusedInPhaseOne(interrupted, ["WrongState"])),
  )
  it.effect("after an unusable attempt: WrongState, in phase 1", () =>
    withHarness({}, refusedInPhaseOne(unusable, ["WrongState"])),
  )
  it.effect("when Rejected: WrongState, in phase 1", () =>
    withHarness({}, refusedInPhaseOne(afterReject, ["WrongState"])),
  )
  it.effect("while a restore holds the session: RestoreHeld, in phase 1", () =>
    withHarness({}, refusedInPhaseOne(heldBackUp, ["RestoreHeld"])),
  )
  it.effect("on a moved HEAD: HeadMoved, before any snapshot", () =>
    withHarness({}, refusedOnMovedHead),
  )
  it.effect("on a snapshot the raw checks refuse: SnapshotRefused", () =>
    withHarness(
      {},
      refusedAfter(rawChecksFail, ["SnapshotRefused"], Option.some(1)),
    ),
  )
  it.effect("with no edit: NothingChanged, after a snapshot", () =>
    withHarness({}, refusedUnchanged),
  )
})
