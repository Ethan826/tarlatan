// `retry` over a scripted restorer: `status` shows the line, the corrections
// with the limit and a held retry.
// Split from retry.test.ts; its full header is in retry-held-refusals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import {
  type LineReport,
  OnCurrentLine,
  Unfinished,
  Withdrawn,
} from "../../src/domain/session-line.ts"
import { RetryHeld } from "../../src/program/session-errors.ts"
import { status } from "../../src/program/status.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith } from "./session-steps.ts"
import {
  retried,
  plainImplement,
  endedImplement,
  incompleteRestore,
} from "./retry-fixtures.ts"

const statusShowsTheLine = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* endedImplement(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(RetryHeld))
    const held = yield* status(harness.status)
    expect(held.line).toEqual(
      Option.some({
        position: Option.none(),
        attempts: [
          {
            opId: intent.opId,
            parent: Option.none(),
            standing: new Unfinished(),
          },
        ],
        corrections: 0,
        limit: 2,
      }),
    )
    expect(
      Option.getOrUndefined(
        Option.flatMap(held.heldRestore, (restore) => restore.last),
      ),
    ).toMatchObject({
      _tag: "RetryIncomplete",
      paths: ["greeting.txt"],
      messages: incompleteRestore.messages,
    })
    yield* retried(harness)
    const after = yield* status(harness.status)
    expect(attemptsShown(after.line)).toEqual([
      { opId: intent.opId, parent: Option.none(), standing: new Withdrawn() },
    ])
    expect(after.heldRestore).toEqual(Option.none())
    const relaunch = yield* plainImplement(harness)
    const relaunched = yield* status(harness.status)
    expect(attemptsShown(relaunched.line)).toEqual([
      { opId: intent.opId, parent: Option.none(), standing: new Withdrawn() },
      {
        opId: relaunch.opId,
        parent: Option.none(),
        standing: new OnCurrentLine(),
      },
    ])
    expect(Option.map(relaunched.line, (line) => line.position)).toEqual(
      Option.some(Option.some(relaunch.opId)),
    )
  })

/** The attempts a status line shows; empty with no line. */
const attemptsShown = (line: Option.Option<LineReport>) =>
  Option.getOrElse(
    Option.map(line, (shown) => shown.attempts),
    () => [],
  )

describe("retry over a scripted restorer", () => {
  it.effect(
    "status shows the line, the corrections with the limit, and a held " +
      "retry's paths",
    () => withHarness({}, statusShowsTheLine),
  )
})
