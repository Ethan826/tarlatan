// Drift with a waiver armed (design section 3; dogfood-22 correction
// finding 3): drift is a refusal computed by the command, for which nothing
// is appended, so a `Drift` from `implement`, `review` or `correct` leaves
// every armed waiver armed and the log as it was. Without the exception in
// `isRefusal`, the one-attempt waiver rule would append a `WaiverExpired`
// for each armed waiver after the refusal.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Waived, WaiverExpired } from "../../src/domain/events.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { Drift } from "../../src/features/command-rules.ts"
import { implement } from "../../src/program/implement.ts"
import { attestedCorrect, attestedReview } from "./handoff-commands.ts"
import { afterFindings, afterImplement } from "./handoff-steps.ts"
import { reasonsOf } from "./drift-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, opened } from "./session-steps.ts"
import { armedNow } from "./waiver-expiry-fixtures.ts"

/** Claude's armed waiver. */
const claudeWaiver = WaiverId.make("w-claude-drift")

/** Codex's armed waiver. */
const codexWaiver = WaiverId.make("w-codex-drift")

/** Arms a waiver for each provider, as commands stopped after batch W do. */
const armBoth = (harness: Harness) =>
  append(harness, [
    new Waived({ provider: Clients.Claude, waiverId: claudeWaiver }),
    new Waived({ provider: Clients.Codex, waiverId: codexWaiver }),
  ])

/**
 * Arms both waivers after `setup`, makes a hand edit, runs `command` and
 * expects a refusal holding `Drift`, the log unchanged (no `WaiverExpired`)
 * and both waivers still armed.
 */
const keepsWaivers =
  (
    setup: (harness: Harness) => Effect.Effect<unknown, unknown>,
    command: (harness: Harness) => Effect.Effect<unknown, unknown>,
  ) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* setup(harness)
      yield* armBoth(harness)
      writeFileSync(`${harness.worktree.path}/greeting.txt`, "By hand.\n")
      const before = yield* eventsOf(harness)
      const armed = yield* armedNow(harness)
      const reasons = reasonsOf(yield* Effect.exit(command(harness)))
      expect(Arr.some(reasons, Schema.is(Drift))).toBe(true)
      const after = yield* eventsOf(harness)
      expect(after).toEqual(before)
      expect(Arr.filter(after, Schema.is(WaiverExpired))).toEqual([])
      expect(yield* armedNow(harness)).toEqual(armed)
      expect(armed[Clients.Claude]).toEqual(Option.some(claudeWaiver))
      expect(armed[Clients.Codex]).toEqual(Option.some(codexWaiver))
    })

const implementNoWaive = (harness: Harness) =>
  implement(harness.context, { waive: false })

describe("a Drift refusal with waivers armed", () => {
  it.effect(
    "from implement appends nothing and expires no waiver",
    () =>
      withHarness({ repository: true }, keepsWaivers(opened, implementNoWaive)),
    repositoryHarnessMillis,
  )
  it.effect(
    "from review appends nothing and expires no waiver",
    () =>
      withHarness(
        { repository: true },
        keepsWaivers(afterImplement, attestedReview),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "from correct, with TreeChanged, appends nothing and expires no waiver",
    () =>
      withHarness(
        { repository: true },
        keepsWaivers(afterFindings, attestedCorrect),
      ),
    repositoryHarnessMillis,
  )
})
