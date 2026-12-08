// The checks and the encoding that precede a `tl-test` run's holder: the
// graces within their limits, the command as the holder's one-line JSON
// request, and the notice of the holder's start that comes before the
// request is sent. They touch no process, so they stand apart from
// test-group.ts.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { TestDidNotStart, testLimits } from "../domain/test-runs.ts"
import { HolderRequestJson } from "../domain/test-holder.ts"
import type { GroupStart, StartedHolder } from "./test-group-types.ts"

/** Passes when both graces are within 0 to 10 seconds (A14, ruling 6). */
export const refuseLongGrace = (
  start: GroupStart,
): Effect.Effect<void, TestDidNotStart> =>
  Arr.every(
    [start.graceAfterExitSeconds, start.graceAtEndSeconds],
    isAllowedGrace,
  )
    ? Effect.void
    : Effect.fail(
        new TestDidNotStart({
          reason: `a grace above ${String(testLimits.maxGraceSeconds)} seconds`,
        }),
      )

/** The holder's request as one line of JSON. */
export const encodedRequest = (
  start: GroupStart,
): Effect.Effect<string, TestDidNotStart> =>
  Effect.mapError(
    Effect.map(
      Effect.fromResult(
        Schema.encodeResult(HolderRequestJson)({
          argv: start.argv,
          cwd: start.cwd,
          env: start.env,
        }),
      ),
      (line) => `${line}\n`,
    ),
    () =>
      new TestDidNotStart({
        reason: "the command could not be encoded for the holder",
      }),
  )

/**
 * `started` called with the holder's pid, when it has one (dogfood-26
 * ruling 5); nothing when the holder has none, since it never started.
 */
export const startNoticed = <E>(
  holder: StartedHolder,
  started: (holderPid: number) => Effect.Effect<void, E>,
): Effect.Effect<void, E> =>
  Option.match(holder.pid, { onNone: () => Effect.void, onSome: started })

/** The send of a holder that never started: nothing is sent. */
export const sentNowhere = (): boolean => false

/** Whether a grace in seconds lies within 0 to the most allowed. */
const isAllowedGrace = (seconds: number): boolean =>
  seconds >= 0 && seconds <= testLimits.maxGraceSeconds
