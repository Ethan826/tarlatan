// `back-up <target> [--keep-count] --note <reason> --attest` through the
// Program over the made-up worktree, whose restorer is scripted (v0.2.0
// design, "Back-up", "The restore"; dogfood-8c owner rulings 6 to 9). An
// incomplete or unverified restore appends its result, moves nothing in
// the session and fails with `BackUpHeld`; while held, every command but
// the matching rerun and `close --abandoned` is refused with `RestoreHeld`
// through its own Program entry point, before a busy ledger or a worktree
// check that cannot run, and `close --abandoned` closes; the rerun appends
// no request and one result; a crash after `BackUpRequested` is redone;
// a pre-check refusal appends nothing, on the first run and on a rerun.
// The state and the target are judged from the log before a worktree
// check that cannot run (owner finding F1), and `worktree create` is
// among the entry points the hold refuses (owner finding F3).
// `back-up` is refused in `Interrupted`, with a failing worktree check, to
// an attempt that is not a target and to a tree that was not kept, each
// alone; it clears a rejection and leaves an unusable position for the
// open. Status shows the targets and a held back-up.

// An incomplete or unverified restore appends its result, moves nothing in
// the session and fails with `BackUpHeld`; while held, every command but
// the matching rerun and `close --abandoned` is refused with `RestoreHeld`
// through its own Program entry point, before a busy ledger or a worktree
// check that cannot run (v0.2.0 design, "Back-up", "The restore";
// dogfood-8c owner rulings 6 to 9; owner finding F3).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  BackUpIncomplete,
  BackUpRequested,
  BackUpToOpen,
  BackUpUnverified,
  SessionClosed,
} from "../../src/domain/events.ts"
import { RestoreUnverified } from "../../src/domain/restore.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { AwaitingHandoff } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import { BackUpHeld } from "../../src/program/session-errors.ts"
import { closeSession } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { emptyDigest, fakeKeptTree } from "./session-harness-fakes.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, refusedFor } from "./session-steps.ts"
import {
  firstNote,
  backUpOver,
  backedUpTo,
  plainImplement,
  implementedSession,
  toAttemptOf,
  failureOf,
  restoreSteps,
  lastEvent,
  firstOf,
  incompleteRestore,
  failingObservations,
  unheld,
  positionAfter,
} from "./back-up-fixtures.ts"
import {
  heldAmong,
  heldObserving,
  heldEverywhere,
} from "./back-up-held-steps.ts"

const incompleteHolds = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    const before = yield* eventsOf(harness)
    const lastBefore = yield* lastEvent(harness)
    harness.restorerScript.results = [incompleteRestore]
    const exit = yield* Effect.exit(
      backedUpTo(harness, new BackUpToOpen(), { keepCount: true }),
    )
    const request = yield* firstOf(harness, Schema.is(BackUpRequested))
    expect(request).toMatchObject({
      target: new BackUpToOpen(),
      keepCount: true,
      note: firstNote,
      tree: fakeKeptTree,
      excludeDigest: emptyDigest,
    })
    expect(restoreSteps(harness)).toEqual([
      ["precheck", lastBefore],
      ["apply", request],
    ])
    const event = new BackUpIncomplete({
      sessionId: request.sessionId,
      target: new BackUpToOpen(),
      paths: incompleteRestore.paths,
      messages: incompleteRestore.messages,
    })
    failsWith(exit, Schema.is(BackUpHeld))
    expect(failureOf(exit)).toMatchObject({ _tag: "BackUpHeld", event })
    expect(harness.trace).toMatchObject([
      logBatch("BackUpRequested"),
      logBatch("BackUpIncomplete"),
    ])
    const after = yield* eventsOf(harness)
    const state = foldSession(after).state
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({ opId: implementation.opId })
    expect(unheld(state)).toEqual(unheld(foldSession(before).state))
    expect(positionAfter(after)).toEqual(positionAfter(before))
    yield* heldEverywhere(harness, implementation, true)
    const shown = yield* status(harness.status)
    expect(shown.heldRestore).toEqual(
      Option.some({ request, last: Option.some(event) }),
    )
    const closed = yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "giving up",
    })
    expect(closed).toBeInstanceOf(SessionClosed)
    expect(
      Arr.filter(
        harness.keeperCalls,
        (call) => call.kind === "removeSessionRefs",
      ),
    ).toEqual([])
  })

const unverifiedHolds = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    const before = yield* eventsOf(harness)
    harness.restorerScript.results = [
      new RestoreUnverified({
        reason: "the fresh snapshot could not be taken",
      }),
    ]
    const exit = yield* Effect.exit(
      backedUpTo(harness, toAttemptOf(implementation)),
    )
    failsWith(exit, Schema.is(BackUpHeld))
    const after = yield* eventsOf(harness)
    const last = Arr.last(after)
    expect(Option.exists(last, Schema.is(BackUpUnverified))).toBe(true)
    expect(Option.getOrUndefined(last)).toMatchObject({
      target: toAttemptOf(implementation),
      reason: "the fresh snapshot could not be taken",
    })
    expect(failureOf(exit)).toMatchObject({
      _tag: "BackUpHeld",
      event: Option.getOrUndefined(last),
    })
    expect(unheld(foldSession(after).state)).toEqual(
      unheld(foldSession(before).state),
    )
    yield* heldAmong(harness, plainImplement(harness))
    yield* heldAmong(harness, backedUpTo(harness, new BackUpToOpen()))
    yield* heldAmong(
      harness,
      backedUpTo(harness, toAttemptOf(implementation), { keepCount: true }),
    )
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "giving up",
    })
  })

const holdBeforeObservations = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    const failing = failingObservations(harness)
    yield* heldObserving(harness, failing, implementation, false)
    yield* refusedFor(
      harness,
      backUpOver(failing, toAttemptOf(implementation)),
      ["RestoreHeld"],
    )
    yield* refusedFor(
      harness,
      backUpOver(failing, new BackUpToOpen(), { keepCount: true }),
      ["RestoreHeld"],
    )
    const unattested = {
      target: toAttemptOf(implementation),
      keepCount: false,
      note: firstNote,
      attest: false,
    }
    yield* refusedFor(harness, backUp(failing, unattested), ["RestoreHeld"])
  })

describe("back-up over a scripted restorer", () => {
  it.effect(
    "an incomplete restore moves nothing and holds the session; every " +
      "command but the rerun and close --abandoned names RestoreHeld",
    () => withHarness({}, incompleteHolds),
  )
  it.effect("an unverified restore holds the session the same way", () =>
    withHarness({}, unverifiedHolds),
  )
  it.effect(
    "the hold is reported before a busy ledger or a worktree check that " +
      "cannot run",
    () => withHarness({}, holdBeforeObservations),
  )
})
