// Shared steps of the schedule's Program tests (dogfood-24): the client
// and scope a review recorded, the close refused for the gate, `next`'s
// lines and `status`'s encoded state.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Result, Schema } from "effect"
import { String as Str } from "effect"
import { Intended, ReviewScoped } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { SessionState } from "../../src/domain/session-state.ts"
import { renderNext } from "../../src/format/next.ts"
import { next } from "../../src/program/next.ts"
import { statusObserved } from "../../src/program/status.ts"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"
import { eventsWhere, finished } from "./handoff-steps.ts"
import { type Harness } from "./session-harness-types.ts"

/** The client, scope and since tree review `opId` recorded. */
export const launchedAs = (harness: Harness, opId: OpId) =>
  Effect.gen(function* () {
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    const scopes = yield* eventsWhere(harness, Schema.is(ReviewScoped))
    const intent = Arr.findFirst(intents, (each) => each.opId === opId)
    const scoped = Arr.findFirst(scopes, (each) => each.opId === opId)
    return {
      client: Option.map(intent, (each) => each.client),
      scope: Option.map(scoped, (each) => each.scope),
      sinceTree: Option.flatMap(scoped, (each) => each.sinceTree),
    }
  })

/** Asserts `close --finished` is refused with `GateReviewOwed { gate }`. */
export const gateOwedAtClose = (harness: Harness, gate: string) =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(finished(harness))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(Option.getOrUndefined(Exit.findErrorOption(exit))).toMatchObject({
      reasons: [{ _tag: "GateReviewOwed", gate }],
    })
  })

/** `next`'s report over the harness's status reads. */
export const nextOf = (harness: Harness) =>
  next({
    status: harness.status,
    stateDir: harness.dir,
    present: regularFilePresent,
  })

/** Whether `next`'s text has a line that starts with `words`. */
export const nextShows = (harness: Harness, words: string) =>
  Effect.map(nextOf(harness), (report) =>
    Arr.some(Str.split(renderNext(report), "\n"), Str.startsWith(words)),
  )

/** The state `status` reads, encoded as `status` prints it. */
export const encodedState = (harness: Harness) =>
  Effect.map(statusObserved(harness.status), (observed) =>
    Result.getOrElse(
      Schema.encodeUnknownResult(Schema.toCodecJson(SessionState))(
        observed.report.state,
      ),
      () => ({}),
    ),
  )
