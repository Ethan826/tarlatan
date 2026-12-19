// Dogfood-29 rulings 3 and 4: the task review's two pin checks, each on
// its own. Before the lock, `productionTaskReview` reads the configuration
// file and judges its pin before any log exists: with no project log, an
// unaccepted 0.174.0 is refused with `CodexPinUnverified`, so the refusal
// cannot come from the locked path, and an accepted one passes it and
// reaches the empty log's rules (`WorktreeCheckFailed`). Under the lock,
// `allowedOn` (task-review-checks.ts), called directly, refuses the
// unaccepted pin and passes the accepted one. Counterexamples: either
// check left on the verified version, or deleted.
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
  accepted,
  acceptedEntry,
  acceptedVersion,
  unaccepted,
  verifiedVersion,
} from "./accepted-pin-harness.ts"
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

/** The refusal of the pin 0.174.0 that no entry accepts. */
const unacceptedRefusal = new CodexPinUnverified({
  configured: acceptedVersion,
  verified: verifiedVersion,
})

/**
 * The layout's configuration with the Codex pin 0.174.0 and, when given,
 * `acceptedPins` holding `entries`. Without entries the key is absent, so
 * the base decoder (761b8ba) reads the file and reaches the pin check
 * (ruling 9).
 */
const pinnedConfig = (layout: Layout, entries?: ReadonlyArray<unknown>) =>
  writeConfig(
    layout,
    configOf(layout, {
      pins: { ...pins, [Clients.Codex]: acceptedVersion },
      ...(entries === undefined ? {} : { acceptedPins: entries }),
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
      pinnedConfig(layout)
      expect(existsSync(log)).toBe(false)
      expect(yield* Effect.flip(productionRun(layout))).toEqual(
        unacceptedRefusal,
      )
      pinnedConfig(layout, [acceptedEntry])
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
    expect(yield* Effect.flip(underLock(unaccepted(harness)))).toEqual(
      unacceptedRefusal,
    )
    const passed = yield* Effect.exit(underLock(accepted(harness)))
    expect(Exit.isSuccess(passed)).toBe(true)
  })

describe("the task review's two pin checks (rulings 3 and 4)", () => {
  it.effect(
    "before the lock: refuses an unaccepted pin with no log, passes one " +
      "accepted",
    preLockCheck,
    endToEndMillis,
  )
  it.effect(
    "under the lock: refuses an unaccepted pin, passes one accepted",
    () => withHarness({}, underLockCheck),
  )
})
