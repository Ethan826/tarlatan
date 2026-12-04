// `retry --note <reason> --attest` through the Program (v0.2.0 design,
// "Retry", "The restore"; dogfood-8b owner rulings 5 to 7). Over the
// made-up worktree the restorer is scripted: an incomplete or unverified
// restore appends its result, holds the session and fails with
// `RetryHeld`; while held every command but the rerun and
// `close --interrupted` is refused with `RestoreHeld`; the rerun appends
// no second request; a crash after `RetryRequested` is redone by the
// rerun; a pre-check refusal appends nothing; and `retry` is refused
// outside `Interrupted`, with a failing worktree check, without
// `--attest` and with no kept start tree. Over a real repository the
// restore puts back the ended attempt's start tree exactly, keeps an
// ignored file, moves neither HEAD nor the base, and returns the session
// to the state before the attempt, whose relaunch writes new refs under a
// fresh opId; a real pre-check refusal leaves the files as they were.

// `retry --note <reason> --attest` through the Program (v0.2.0 design,
// "Retry", "The restore"; dogfood-8b owner rulings 5 to 7). Over the
// made-up worktree the restorer is scripted: an incomplete or unverified
// restore appends its result, holds the session and fails with
// `RetryHeld`; while held every command but `status` and `close
// --interrupted` is refused with `RestoreHeld` and its other reasons, and
// `status` shows the held restore.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  Intended,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
} from "../../src/domain/events.ts"
import { RestoreUnverified } from "../../src/domain/restore.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { Interrupted } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { correct } from "../../src/program/correct.ts"
import { closeFinished, reject } from "../../src/program/handoff.ts"
import { review } from "../../src/program/review.ts"
import { addRuling, overrule } from "../../src/program/rulings.ts"
import { RetryHeld } from "../../src/program/session-errors.ts"
import { closeSession, stepEnded } from "../../src/program/session.ts"
import { grantRounds } from "../../src/program/rounds.ts"
import { status } from "../../src/program/status.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, refusedFor } from "./session-steps.ts"
import {
  retried,
  plainImplement,
  endedImplement,
  failureOf,
  restoreSteps,
  lastEvent,
  firstOf,
  incompleteRestore,
  heldAmong,
} from "./retry-fixtures.ts"

/**
 * The commands of ruling 5 that {@link heldRefusals} does not run with
 * their exact reasons, each through its Program entry point: every launch
 * and handoff, `reject`, `ruling add`, `overrule` and `close --finished`.
 */
const heldLaunchesAndHandoffs = (harness: Harness) =>
  Effect.gen(function* () {
    const { context } = harness
    yield* heldAmong(harness, plainImplement(harness))
    yield* heldAmong(harness, review(context, { waive: false, attest: true }))
    yield* heldAmong(
      harness,
      correct(context, {
        findingsFile: `${harness.dir}/findings.md`,
        waive: false,
        attest: true,
      }),
    )
    yield* heldAmong(harness, reject(context, { note: "no" }))
    yield* heldAmong(
      harness,
      addRuling(context, { text: "A ruling.", supersedes: Option.none() }),
    )
    yield* heldAmong(
      harness,
      overrule(context, {
        findingId: "F1",
        note: "Not a defect.",
        reviewOpId: Option.none(),
      }),
    )
    yield* heldAmong(
      harness,
      closeFinished(context, { note: "", attest: true }),
    )
  })

/**
 * Every command but `status` the owner might try while a retry is held, with
 * the reasons each is refused for.
 */
const heldRefusals = (harness: Harness) =>
  Effect.gen(function* () {
    yield* heldLaunchesAndHandoffs(harness)
    yield* refusedFor(harness, plainImplement(harness), [
      "RestoreHeld",
      "WrongState",
    ])
    yield* refusedFor(
      harness,
      grantRounds(harness.context, { count: 1, note: "more" }),
      ["RestoreHeld", "WrongState"],
    )
    const intent = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(Intended)),
    )
    yield* refusedFor(
      harness,
      stepEnded(harness.context, {
        opId: intent.opId,
        grantId: intent.grantId,
      }),
      ["RestoreHeld", "AlreadyAttested"],
    )
    yield* refusedFor(
      harness,
      closeSession(harness.context, { how: CloseKinds.Abandoned, note: "" }),
      ["RestoreHeld", "WrongState"],
    )
    yield* refusedFor(
      harness,
      closeSession(harness.context, { how: CloseKinds.Unconverged, note: "" }),
      ["RestoreHeld", "WrongState", "CorrectionsRemain"],
    )
  })

const incompleteHolds = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* endedImplement(harness)
    const before = yield* lastEvent(harness)
    harness.restorerScript.results = [incompleteRestore]
    const exit = yield* Effect.exit(retried(harness))
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
    ])
    const event = new RetryIncomplete({
      sessionId: request.sessionId,
      endedOpId: intent.opId,
      paths: incompleteRestore.paths,
      messages: incompleteRestore.messages,
    })
    failsWith(exit, Schema.is(RetryHeld))
    expect(failureOf(exit)).toMatchObject({ _tag: "RetryHeld", event })
    expect(harness.trace).toMatchObject([
      logBatch("RetryRequested"),
      logBatch("RetryIncomplete"),
    ])
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
      "apply",
    ])
    const events = yield* eventsOf(harness)
    expect(foldSession(events).state).toBeInstanceOf(Interrupted)
    yield* heldRefusals(harness)
    const shown = yield* status(harness.status)
    expect(Option.map(shown.heldRestore, (held) => held.last)).toEqual(
      Option.some(Option.some(event)),
    )
    yield* closeSession(harness.context, {
      how: CloseKinds.Interrupted,
      note: "giving up",
    })
  })

const unverifiedHolds = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* endedImplement(harness)
    harness.restorerScript.results = [
      new RestoreUnverified({
        reason: "the fresh snapshot could not be taken",
      }),
    ]
    const exit = yield* Effect.exit(retried(harness))
    failsWith(exit, Schema.is(RetryHeld))
    const last = Arr.last(yield* eventsOf(harness))
    expect(Option.exists(last, Schema.is(RetryUnverified))).toBe(true)
    expect(Option.getOrUndefined(last)).toMatchObject({
      endedOpId: intent.opId,
      reason: "the fresh snapshot could not be taken",
    })
    expect(failureOf(exit)).toMatchObject({
      _tag: "RetryHeld",
      event: Option.getOrUndefined(last),
    })
    yield* heldRefusals(harness)
    yield* closeSession(harness.context, {
      how: CloseKinds.Interrupted,
      note: "giving up",
    })
  })

describe("retry over a scripted restorer", () => {
  it.effect(
    "an incomplete restore holds the session; every command but the " +
      "rerun and close --interrupted names RestoreHeld",
    () => withHarness({}, incompleteHolds),
  )
  it.effect("an unverified restore holds the session the same way", () =>
    withHarness({}, unverifiedHolds),
  )
})
