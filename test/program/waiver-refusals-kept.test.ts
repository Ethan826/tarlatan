// The one-attempt waiver rule against kinds of stop (design "Waivers";
// review items B15 and R01): an unsafe profile path or a refused check
// command, deliberate refusals before `Intended`, expire every armed
// waiver, while a failed brief publication or a crash expires nothing, so
// the retry still launches with its waiver.
// Split from waiver-refusals.test.ts; its full header is in
// waiver-refusals-expire.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import type { RecordedGitIdentity } from "../../src/domain/session.ts"
import {
  CheckCommandRefused,
  ProfilePathUnsafe,
} from "../../src/format/claude-settings.ts"
import { implement } from "../../src/program/implement.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, intendedOf, opened } from "./session-steps.ts"
import {
  waiverOf,
  armed,
  expiredOf,
  expiresWaiver,
} from "./waiver-refusals-fixtures.ts"

/**
 * Runs `attempt`, which must fail with an error `guard` accepts, and requires
 * that no waiver expired.
 */
const keepsWaiver = (
  attempt: Effect.Effect<unknown, unknown>,
  guard: (error: unknown) => boolean,
) =>
  Effect.gen(function* () {
    failsWith(yield* Effect.exit(attempt), guard)
  })

/** A context whose profile publication fails with `ProfilePathUnsafe`. */
const unsafeProfile = (harness: Harness) => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    publishClaudeProfile: (identity: RecordedGitIdentity) =>
      Effect.fail(new ProfilePathUnsafe({ path: identity.path })),
  },
})

/** A context whose profile publication crashes with a defect. */
const crashingProfile = (harness: Harness) => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    publishClaudeProfile: () => Effect.die("crashed"),
  },
})

const profileRefused = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    const attempt = implement(unsafeProfile(harness), { waive: false })
    yield* expiresWaiver(
      harness,
      Clients.Claude,
      attempt,
      Schema.is(ProfilePathUnsafe),
    )
  })

/**
 * A context whose settings name a check command the profile refuses, as a
 * configuration that bypassed decoding would; the harness publishes the
 * profile with production's renderer.
 */
const refusedCheckCommand = (harness: Harness) => ({
  ...harness.context,
  settings: {
    ...harness.context.settings,
    checkCommands: ["bun run verify", "git commit"],
  },
})

const checkCommandRefused = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    const attempt = implement(refusedCheckCommand(harness), { waive: false })
    yield* expiresWaiver(
      harness,
      Clients.Claude,
      attempt,
      Schema.is(CheckCommandRefused),
    )
  })

/**
 * The retry after a stop that expired nothing: it launches with Claude's armed
 * waiver.
 */
const retryUsesWaiver = (harness: Harness) =>
  Effect.gen(function* () {
    expect(yield* expiredOf(harness)).toEqual([])
    yield* implement(harness.context, { waive: false })
    const [intent] = yield* intendedOf(harness)
    expect(intent?.waiverId).toEqual(Option.some(waiverOf[Clients.Claude]))
    expect(harness.client.launches.length).toBe(1)
  })

const storageFailureKeeps = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    harness.inject.publishFails = Option.some((path) =>
      path.endsWith(".brief.md"),
    )
    yield* keepsWaiver(
      implement(harness.context, { waive: false }),
      Schema.is(StateFileFailed),
    )
    yield* retryUsesWaiver(harness)
  })

const crashKeeps = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    const exit = yield* Effect.exit(
      implement(crashingProfile(harness), { waive: false }),
    )
    expect(Exit.hasDies(exit)).toBe(true)
    yield* retryUsesWaiver(harness)
  })

describe(
  "a deliberate refusal before Intended " + "expires every armed waiver",
  () => {
    it.effect("an unsafe profile path, with Claude's waiver armed", () =>
      withHarness({}, profileRefused),
    )
    it.effect("a refused check command, with Claude's waiver armed", () =>
      withHarness({}, checkCommandRefused),
    )
  },
)

describe("a storage failure or a crash expires nothing", () => {
  it.effect("a failed brief publication keeps the waiver for the retry", () =>
    withHarness({}, storageFailureKeeps),
  )
  it.effect("a crash keeps the waiver for the retry", () =>
    withHarness({}, crashKeeps),
  )
})
