// The state and the target are judged from the log before a worktree
// check that cannot run (owner finding F1); a back-up or rerun without
// `--attest` is refused; the rerun appends no request and one result, and a
// rerun with a blank note restores the held request; a crash after
// `BackUpRequested` is redone.
// Split from back-up.test.ts; its full header is in back-up-held.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  BackedUp,
  BackUpIncomplete,
  BackUpRequested,
  BackUpToAttempt,
  BackUpToOpen,
  ProjectLogError,
} from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { OpenNoAttempt } from "../../src/domain/session-state.ts"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import { BackUpHeld } from "../../src/program/session-errors.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, opened, refusedFor } from "./session-steps.ts"
import {
  firstNote,
  backUpOver,
  backedUpTo,
  plainImplement,
  implementedSession,
  toAttemptOf,
  failAppendOf,
  count,
  restoreSteps,
  lastEvent,
  firstOf,
  incompleteRestore,
  failingObservations,
} from "./back-up-fixtures.ts"

const logRulesBeforeUnrunCheck = (harness: Harness) =>
  Effect.gen(function* () {
    const failing = failingObservations(harness)
    yield* refusedFor(harness, backUpOver(failing, new BackUpToOpen()), [
      "WrongState",
    ])
    yield* opened(harness)
    const unknown = new BackUpToAttempt({ opId: OpId.make("op-unknown") })
    yield* refusedFor(harness, backUpOver(failing, unknown), [
      "NotABackUpTarget",
    ])
    const before = yield* eventsOf(harness)
    failsWith(
      yield* Effect.exit(backUpOver(failing, new BackUpToOpen())),
      Schema.is(GitCommandFailed),
    )
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(harness.restorerCalls).toEqual([])
  })

/**
 * `--attest` is judged after the hold, the state and the target and before
 * the worktree check (owner finding F1 of the correction): an unattested
 * back-up to a target, first run or matching rerun, is refused with
 * `NotAttested` alone, appending nothing and restoring nothing, even when
 * the worktree check cannot run; a Program that ran the check first fails
 * here with `GitCommandFailed`.
 */
const attestBeforeUnrunCheck = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    const failing = failingObservations(harness)
    const unattested = {
      target: new BackUpToOpen(),
      keepCount: false,
      note: firstNote,
      attest: false,
    }
    yield* refusedFor(harness, backUp(failing, unattested), ["NotAttested"])
    expect(harness.restorerCalls).toEqual([])
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    const callsWhenHeld = Arr.length(harness.restorerCalls)
    yield* refusedFor(harness, backUp(failing, unattested), ["NotAttested"])
    expect(Arr.length(harness.restorerCalls)).toBe(callsWhenHeld)
    expect(yield* lastEvent(harness)).toBeInstanceOf(BackUpIncomplete)
  })

const rerunAppendsOneResult = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    const before = yield* lastEvent(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    const request = yield* firstOf(harness, Schema.is(BackUpRequested))
    const incomplete = yield* firstOf(harness, Schema.is(BackUpIncomplete))
    harness.trace.length = 0
    const result = yield* backedUpTo(harness, new BackUpToOpen(), {
      note: "Another reason.",
    })
    expect(result).toEqual(
      new BackedUp({
        sessionId: request.sessionId,
        target: new BackUpToOpen(),
      }),
    )
    expect(harness.trace).toMatchObject([logBatch("BackedUp")])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(BackUpRequested))).toBe(1)
    expect(count(events, Schema.is(BackedUp))).toBe(1)
    expect(yield* firstOf(harness, Schema.is(BackUpRequested))).toMatchObject({
      note: firstNote,
    })
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
      ["precheck", incomplete],
      ["apply", incomplete],
    ])
    expect(foldSession(events).state).toBeInstanceOf(OpenNoAttempt)
  })

/**
 * A rerun called in memory with a blank note, which the CLI refuses and
 * no request may hold, still runs: the held request is restored and the
 * rerun's note is never built into one (owner finding F1).
 */
const rerunIgnoresBlankNote = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    const request = yield* firstOf(harness, Schema.is(BackUpRequested))
    const result = yield* backedUpTo(harness, new BackUpToOpen(), { note: " " })
    expect(result).toEqual(
      new BackedUp({
        sessionId: request.sessionId,
        target: new BackUpToOpen(),
      }),
    )
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(BackUpRequested))).toBe(1)
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
      "apply",
      "precheck",
      "apply",
    ])
    expect(foldSession(events).state).toBeInstanceOf(OpenNoAttempt)
  })

const crashRedone = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    const before = yield* lastEvent(harness)
    failAppendOf(harness, Schema.is(BackedUp))
    failsWith(
      yield* Effect.exit(backedUpTo(harness, toAttemptOf(implementation))),
      Schema.is(ProjectLogError),
    )
    harness.inject.appendFails = Option.none()
    expect(
      Option.exists(
        Arr.last(yield* eventsOf(harness)),
        Schema.is(BackUpRequested),
      ),
    ).toBe(true)
    const request = yield* firstOf(harness, Schema.is(BackUpRequested))
    yield* refusedFor(harness, plainImplement(harness), [
      "RestoreHeld",
      "WrongState",
    ])
    harness.trace.length = 0
    yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(harness.trace).toMatchObject([logBatch("BackedUp")])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(BackUpRequested))).toBe(1)
    expect(count(events, Schema.is(BackedUp))).toBe(1)
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
      ["precheck", request],
      ["apply", request],
    ])
    expect(foldSession(events).state).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: implementation.opId,
    })
  })

describe("back-up over a scripted restorer", () => {
  it.effect(
    "the state and the target are judged from the log before a worktree " +
      "check that cannot run",
    () => withHarness({}, logRulesBeforeUnrunCheck),
  )
  it.effect(
    "an unattested back-up or matching rerun is refused with NotAttested " +
      "before a worktree check that cannot run",
    () => withHarness({}, attestBeforeUnrunCheck),
  )
  it.effect("the rerun appends no request and one result", () =>
    withHarness({}, rerunAppendsOneResult),
  )
  it.effect("a rerun with a blank note restores the held request", () =>
    withHarness({}, rerunIgnoresBlankNote),
  )
  it.effect(
    "a crash after BackUpRequested is redone by the rerun, with one " +
      "request and one BackedUp",
    () => withHarness({}, crashRedone),
  )
})
