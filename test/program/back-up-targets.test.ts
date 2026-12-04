// `back-up` clears a rejection and leaves an unusable position for the
// open. Status shows the targets.
// Split from back-up.test.ts; its full header is in back-up-held.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  BackUpToOpen,
  Intended,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import {
  AwaitingHandoff,
  OpenNoAttempt,
  Rejected,
} from "../../src/domain/session-state.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { reject } from "../../src/program/handoff.ts"
import { status } from "../../src/program/status.ts"
import { claudeCrash } from "../fixtures/clients/claude-crash.ts"
import { implemented } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened, refusedFor } from "./session-steps.ts"
import {
  backedUpTo,
  implementedSession,
  toAttemptOf,
  firstOf,
  stateNow,
} from "./back-up-fixtures.ts"

const clearsRejection = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    yield* reject(harness.context, { note: "not this" })
    expect(yield* stateNow(harness)).toBeInstanceOf(Rejected)
    yield* backedUpTo(harness, toAttemptOf(implementation))
    const state = yield* stateNow(harness)
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({ opId: implementation.opId, usable: true })
    yield* reject(harness.context, { note: "still not this" })
    expect(yield* stateNow(harness)).toBeInstanceOf(Rejected)
    yield* backedUpTo(harness, new BackUpToOpen())
    expect(yield* stateNow(harness)).toBeInstanceOf(OpenNoAttempt)
  })

const fromUnusablePosition = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* Effect.exit(implemented(harness, claudeCrash))
    const crashed = yield* firstOf(harness, Schema.is(Intended))
    expect(yield* stateNow(harness)).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: crashed.opId,
      usable: false,
    })
    yield* refusedFor(harness, backedUpTo(harness, toAttemptOf(crashed)), [
      "NotABackUpTarget",
    ])
    const openKept = yield* firstOf(harness, Schema.is(SnapshotKept))
    expect(openKept.point).toEqual(new KeptAtOpen())
    yield* backedUpTo(harness, new BackUpToOpen())
    expect(Arr.map(harness.restorerCalls, (call) => call.target)).toEqual([
      { tree: openKept.tree, excludeDigest: openKept.excludeDigest },
      { tree: openKept.tree, excludeDigest: openKept.excludeDigest },
    ])
    expect(yield* stateNow(harness)).toBeInstanceOf(OpenNoAttempt)
  })

const statusShowsTargets = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    const shown = yield* status(harness.status)
    expect(
      Option.map(
        openSessionOf(shown.state),
        (session) => session.backUpTargets,
      ),
    ).toEqual(Option.some([new BackUpToOpen(), toAttemptOf(implementation)]))
    expect(shown.noKeptBackUpTree).toEqual([])
    yield* backedUpTo(harness, new BackUpToOpen())
    const after = yield* status(harness.status)
    expect(
      Option.map(
        openSessionOf(after.state),
        (session) => session.backUpTargets,
      ),
    ).toEqual(Option.some([new BackUpToOpen()]))
  })

describe("back-up over a scripted restorer", () => {
  it.effect(
    "clears a rejection, back to the rejected attempt and to the open",
    () => withHarness({}, clearsRejection),
  )
  it.effect(
    "returns an unusable position to the open, whose kept tree it restores",
    () => withHarness({}, fromUnusablePosition),
  )
  it.effect("status shows the open session's back-up targets", () =>
    withHarness({}, statusShowsTargets),
  )
})
