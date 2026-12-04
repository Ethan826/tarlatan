// A pre-check refusal appends nothing and runs no restore, on the first
// run and on a rerun, where the request stays held.
// Split from back-up.test.ts; its full header is in back-up-held.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { BackUpRequested, BackUpToOpen } from "../../src/domain/events.ts"
import { RestoreRefused } from "../../src/domain/restore.ts"
import { BackUpHeld, BackUpRefused } from "../../src/program/session-errors.ts"
import { status } from "../../src/program/status.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith } from "./session-steps.ts"
import {
  backedUpTo,
  implementedSession,
  failureOf,
  firstOf,
  incompleteRestore,
} from "./back-up-fixtures.ts"

/** A pre-check refusal naming an ignored file in the way. */
const collision = new RestoreRefused({
  paths: ["build.log"],
  why: "an ignored file collides with the target",
})

const precheckRefusesFirstRun = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.restorerScript.precheck = Option.some(collision)
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(backedUpTo(harness, new BackUpToOpen()))
    failsWith(exit, Schema.is(BackUpRefused))
    expect(failureOf(exit)).toMatchObject({
      _tag: "BackUpRefused",
      refusal: collision,
    })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
    ])
    expect((yield* status(harness.status)).heldRestore).toEqual(Option.none())
  })

const precheckRefusesRerun = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    harness.restorerScript.precheck = Option.some(collision)
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(backedUpTo(harness, new BackUpToOpen()))
    failsWith(exit, Schema.is(BackUpRefused))
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
      "apply",
      "precheck",
    ])
    const held = (yield* status(harness.status)).heldRestore
    expect(Option.map(held, (restore) => restore.request)).toEqual(
      Option.some(yield* firstOf(harness, Schema.is(BackUpRequested))),
    )
  })

describe("back-up over a scripted restorer", () => {
  it.effect("a pre-check refusal appends nothing and runs no restore", () =>
    withHarness({}, precheckRefusesFirstRun),
  )
  it.effect(
    "a rerun whose pre-check refuses appends nothing and stays held",
    () => withHarness({}, precheckRefusesRerun),
  )
})
