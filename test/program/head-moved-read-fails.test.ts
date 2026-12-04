// A moved HEAD in the session commands (owner ruling of 2026-11-23,
// dogfood-3a). A HEAD read that fails keeps its own failure and the
// waiver.
// Split from head-moved.test.ts; its full header is in head-moved.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { GitOutputUndecodable } from "../../src/domain/worktree-errors.ts"
import { implement } from "../../src/program/implement.ts"
import { attestedClose } from "./handoff-commands.ts"
import { afterClean } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { armed, expiredOf, stopOf } from "./head-moved-fixtures.ts"

const launchReadFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness)
    const failure = new GitOutputUndecodable({
      args: ["rev-parse", "HEAD"],
      reason: "injected",
    })
    const context = {
      ...harness.context,
      capabilities: {
        ...harness.context.capabilities,
        checkWorktree: () => Effect.fail(failure),
      },
    }
    expect(yield* stopOf(implement(context, { waive: false }))).toMatchObject({
      _tag: "GitOutputUndecodable",
      reason: "injected",
    })
    expect(yield* expiredOf(harness)).toEqual([])
    expect(harness.client.launches.length).toBe(0)
  })

const finishReadFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    yield* armed(harness)
    const before = yield* eventsOf(harness)
    harness.inject.gitFails = Option.some(
      (args) => args[0] === "rev-parse" && args[1] === "HEAD",
    )
    expect(yield* stopOf(attestedClose(harness))).toMatchObject({
      _tag: "GitCommandFailed",
      stderr: "injected",
    })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(yield* expiredOf(harness)).toEqual([])
  })

describe("a HEAD read that fails keeps its own failure and the waiver", () => {
  it.effect("in a launch's startup check", () =>
    withHarness({}, launchReadFails),
  )
  it.effect(
    "in close --finished",
    () => withHarness({ repository: true }, finishReadFails),
    repositoryHarnessMillis,
  )
})
