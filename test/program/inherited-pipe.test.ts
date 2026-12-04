// A descendant that keeps the client's stdout open after the leader
// exits (limit L01; owner ruling of 2026-11-20). Tarlatan keeps waiting
// for the pipes to close and never signals, so the command does not
// return while the descendant lives. The owner's way out is to interrupt
// tarlatan: the attempt is left incomplete, `status` shows it, and
// `step-ended` and `session close --interrupted` close it. A real `sh`
// leader starts a background `sh` that inherits stdout, then exits.
//
// The order holds by construction (dogfood-6e, owner ruling 4 of
// 2026-11-27): the descendant sets its deadline, writes its pid to a
// started marker, then waits, sleeping between checks, for a release file
// that the test creates only after its watch. Before it watches, the test
// sees, in one
// listing that `ps` gave and that decoded, the leader gone and the
// descendant in the leader's process group, so no clock decides whether
// the command is still waiting. The descendant ends on its own after
// `waitBoundSeconds` if never released, accepts a release only when a
// clock read taken after it saw the release file is still before that
// deadline, so expiry wins once it has passed, and
// writes in its done marker, at the moment its wait ends, whether the
// release or the expiry ended it; both tests require the release.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Duration, Effect, Exit, Fiber, Schema } from "effect"
import { SessionClosed } from "../../src/domain/events.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { closeSession, stepEnded } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import { clientStartMillis } from "../runtime/client-start.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { firstIntent } from "./session-steps.ts"
import { waitBoundSeconds, releasedText } from "./inherited-pipe-paths.ts"
import {
  release,
  releasingAfter,
  leaderExited,
  stillRunning,
  descendantDone,
  doneText,
} from "./inherited-pipe-steps.ts"

const commandWaits = (harness: Harness) =>
  Effect.gen(function* () {
    const { command } = yield* leaderExited(harness)
    expect(yield* descendantDone(harness)).toBe(false)
    expect(yield* stillRunning(command)).toBe(true)
    expect(yield* stillRunning(command)).toBe(true)
    yield* release(harness)
    const exit = yield* Effect.timeout(
      Fiber.await(command),
      Duration.seconds(waitBoundSeconds),
    )
    expect(Exit.isSuccess(exit)).toBe(true)
    expect(yield* descendantDone(harness)).toBe(true)
    expect(yield* doneText(harness)).toBe(releasedText)
  })

const interruptLeavesIncomplete = (harness: Harness) =>
  Effect.gen(function* () {
    const { command, running } = yield* leaderExited(harness)
    expect(yield* stillRunning(command)).toBe(true)
    yield* Effect.timeout(
      Fiber.interrupt(command),
      Duration.seconds(waitBoundSeconds),
    )
    const intent = yield* firstIntent(harness)
    const report = yield* status(harness.status)
    expect(report.state).toMatchObject({ _tag: "AttemptIncomplete" })
    expect(report.incomplete).toEqual([
      { opId: intent.opId, grantId: intent.grantId },
    ])
    expect(report.launches).toMatchObject([
      { opId: intent.opId, finished: false, launched: { _tag: "Some" } },
    ])
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
    yield* closeSession(harness.context, {
      how: CloseKinds.Interrupted,
      note: "a descendant held the pipe",
    })
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(SessionClosed)),
    ).toMatchObject([{ how: CloseKinds.Interrupted }])
    expect(yield* descendantDone(harness)).toBe(false)
    yield* release(harness)
    yield* Effect.timeout(
      Effect.exit(running.exit),
      Duration.seconds(waitBoundSeconds),
    )
    expect(yield* descendantDone(harness)).toBe(true)
    expect(yield* doneText(harness)).toBe(releasedText)
  })

describe("a descendant holding the client's inherited stdout", () => {
  it.live(
    "keeps the command waiting after the leader exits, until the " +
      "descendant ends",
    () => withHarness({}, releasingAfter(commandWaits)),
    clientStartMillis,
  )
  it.live(
    "leaves an incomplete attempt that status, step-ended and close " +
      "--interrupted handle when tarlatan is interrupted",
    () => withHarness({}, releasingAfter(interruptLeavesIncomplete)),
    clientStartMillis,
  )
})
