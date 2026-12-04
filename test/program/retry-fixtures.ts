// Shared steps of the `retry` tests: a retried and an ended implement, a
// failing append, the restore steps recorded, an incomplete restore, event
// readers, and `heldAmong`, which checks that a command is refused with
// `RestoreHeld` while a retry is held.
// Split from retry.test.ts; its full header is in retry-held-refusals.test.ts.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import {
  Finished,
  Intended,
  ProjectLogError,
  RetryRequested,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { Interrupted } from "../../src/domain/session-state.ts"
import { RestoreHeld } from "../../src/features/command-rules.ts"
import { foldSession } from "../../src/features/session.ts"
import { implement } from "../../src/program/implement.ts"
import { retry } from "../../src/program/retry.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { stepEnded } from "../../src/program/session.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, opened } from "./session-steps.ts"

/** The owner's `retry` with a note and `--attest`. */
export const retried = (harness: Harness, attest = true) =>
  retry(harness.context, { note: "The step stalled.", attest })

/** Fails the next log append that holds an event `has` accepts. */
export const failAppendOf = (
  harness: Harness,
  has: (event: ProjectEvent) => boolean,
) => {
  harness.inject.appendFails = Option.some((events) =>
    Arr.some(events, has)
      ? Option.some(new ProjectLogError({ reason: "injected" }))
      : Option.none(),
  )
}

/**
 * `implement` with the harness's own client script, which edits nothing, for
 * the made-up worktree.
 */
export const plainImplement = (harness: Harness) =>
  implement(harness.context, { waive: false })

/**
 * Opens a session and runs `launch`, an `implement` whose batch F fails,
 * so the attempt stays incomplete with its start tree kept; then the
 * owner's `step-ended`. Returns the attempt's `Intended`.
 */
export const endedImplement = (
  harness: Harness,
  launch: (
    harness: Harness,
  ) => Effect.Effect<unknown, unknown> = plainImplement,
) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failAppendOf(harness, Schema.is(Finished))
    expect(Exit.isFailure(yield* Effect.exit(launch(harness)))).toBe(true)
    harness.inject.appendFails = Option.none()
    const intent = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(Intended)),
    )
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
    expect(foldSession(yield* eventsOf(harness)).state).toBeInstanceOf(
      Interrupted,
    )
    harness.trace.length = 0
    return intent
  })

/** The events `guard` accepts. */
export const count = (
  events: ReadonlyArray<ProjectEvent>,
  guard: (event: ProjectEvent) => boolean,
) => Arr.length(Arr.filter(events, guard))

/** The failure of `exit`, or undefined when it did not fail with one. */
export const failureOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit)
    ? Option.getOrUndefined(Exit.findErrorOption(exit))
    : undefined

/**
 * Each restorer call's step with the last event the log held when it ran:
 * the combined order of the pre-check, the committed request, the restore
 * and the result (task review finding F3).
 */
export const restoreSteps = (harness: Harness) =>
  Arr.map(harness.restorerCalls, (call) => [
    call.kind,
    Option.getOrUndefined(call.lastLogged),
  ])

/** The last event in the log now. */
export const lastEvent = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) =>
    Option.getOrUndefined(Arr.last(events)),
  )

/**
 * The first event of the log `guard` accepts; the test fails when there is
 * none.
 */
export const firstOf = <A extends ProjectEvent>(
  harness: Harness,
  guard: (event: ProjectEvent) => event is A,
) =>
  Effect.flatMap(eventsOf(harness), (events) =>
    Effect.fromOption(Arr.findFirst(events, guard)),
  )

/** An incomplete restore that left `greeting.txt` different. */
export const incompleteRestore = new RestoreIncomplete({
  paths: ["greeting.txt"],
  messages: ["git clean -fd exited 1: busy"],
})

/** The refusal `exit` failed with, if it failed with `CommandRefused`. */
export const refusalOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit)
    ? Option.filter(Exit.findErrorOption(exit), Schema.is(CommandRefused))
    : Option.none()

/**
 * `effect`, a command run through its own Program entry point while a
 * retry is held, is refused with `RestoreHeld` naming the held request
 * among its reasons, and appends nothing (task review finding F2): an
 * entry point that skipped the rules, or decided them without the hold,
 * fails here, which the pure rules matrix cannot see.
 */
export const heldAmong = (
  harness: Harness,
  effect: Effect.Effect<unknown, unknown>,
) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
    const exit = yield* Effect.exit(effect)
    failsWith(exit, Schema.is(CommandRefused))
    const reasons = Option.getOrElse(
      Option.map(refusalOf(exit), (refused) => refused.reasons),
      () => [],
    )
    expect(Arr.filter(reasons, Schema.is(RestoreHeld))).toEqual([
      new RestoreHeld({ request }),
    ])
    expect(yield* eventsOf(harness)).toEqual(before)
  })
