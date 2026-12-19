// Dogfood-31 rulings 2 and 3: the task review's two pin checks judge the
// (version, model) pair, each on its own. Before the lock,
// `productionTaskReview` reads the configuration file and judges the pair
// before any log exists: with `models.codex` `gpt-6-sol` and only
// `codex-cli 0.174.0` accepted, it refuses `CodexPinUnverified`, so the
// refusal cannot come from the locked path; with the pair accepted it
// passes and reaches the empty log's rules (`WorktreeCheckFailed`). Under
// the lock, `allowedOn` (task-review-checks.ts), called directly, refuses
// the version-only acceptance and passes the pair. Counterexamples: either
// check judging the version alone, or deleted.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Schema } from "effect"
import { existsSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { memberName } from "../../src/domain/member-name.ts"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import { Refusal } from "../../src/features/command-rules.ts"
import { readLog } from "../../src/program/command-start.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { productionTaskReview } from "../../src/program/task-review.ts"
import { allowedOn } from "../../src/program/task-review-checks.ts"
import {
  acceptedEntry,
  acceptedVersion,
  verifiedVersion,
} from "./accepted-pin-harness.ts"
import {
  offeredModel,
  pairAccepted,
  pairEntry,
  versionOnly,
} from "./codex-model-harness.ts"
import { endToEndMillis, pins } from "./production-harness-clients.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { reviewContext } from "./task-review-fixtures.ts"

/** The refusal of the pin 0.174.0 whose pair no entry accepts. */
const unacceptedRefusal = new CodexPinUnverified({
  configured: acceptedVersion,
  verified: verifiedVersion,
})

/**
 * The layout's configuration with the Codex pin 0.174.0, `models.codex`
 * `gpt-6-sol` and `acceptedPins` holding `entries`.
 */
const pairConfig = (layout: Layout, entries: ReadonlyArray<unknown>) =>
  writeConfig(
    layout,
    configOf(layout, {
      pins: { ...pins, [Clients.Codex]: acceptedVersion },
      models: { [Clients.Codex]: offeredModel },
      acceptedPins: entries,
    }),
  )

/** `task review <task file>` in production over `layout`'s configuration. */
const productionRun = (layout: Layout) =>
  Effect.scoped(
    productionTaskReview(
      layout.configPath,
      { PATH: `${layout.bin}:/usr/bin:/bin` },
      { taskFile: layout.taskFile, includes: [], follow: false },
    ),
  )

/** A refusal's reasons by name, or the failure as text. */
const reasonsOf = (failure: unknown): ReadonlyArray<string> =>
  Schema.is(CommandRefused)(failure)
    ? Arr.map(failure.reasons, (reason) => memberName(Refusal.members, reason))
    : [String(failure)]

const preLockCheck = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const log = `${layout.state}/log.sqlite`
      pairConfig(layout, [acceptedEntry])
      expect(existsSync(log)).toBe(false)
      expect(yield* Effect.flip(productionRun(layout))).toEqual(
        unacceptedRefusal,
      )
      pairConfig(layout, [acceptedEntry, pairEntry])
      expect(reasonsOf(yield* Effect.flip(productionRun(layout)))).toEqual([
        "WorktreeCheckFailed",
      ])
      expect(existsSync(log)).toBe(false)
    }),
  )

/** The task review's check under the lock, over `harness`'s whole log. */
const underLock = (harness: Harness) =>
  Effect.flatMap(readLog(harness.context.capabilities.log), (read) =>
    allowedOn(reviewContext(harness), read, Clients.Codex),
  )

const underLockCheck = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    expect(yield* Effect.flip(underLock(versionOnly(harness)))).toEqual(
      unacceptedRefusal,
    )
    const passed = yield* Effect.exit(underLock(pairAccepted(harness)))
    expect(Exit.isSuccess(passed)).toBe(true)
  })

describe("the task review's two pin checks judge the pair (ruling 2)", () => {
  it.effect(
    "before the lock: refuses a version-only acceptance with no log, " +
      "passes the pair",
    preLockCheck,
    endToEndMillis,
  )
  it.effect(
    "under the lock: refuses a version-only acceptance, passes the pair",
    () => withHarness({}, underLockCheck),
  )
})
