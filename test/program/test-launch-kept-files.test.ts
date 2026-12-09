// `implement` with test commands keeps its launch files: the temporary
// directory is left when the attempt kept it, and is fresh per launch.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import { existsSync, lstatSync, realpathSync } from "node:fs"
import { OpId } from "../../src/domain/ids.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import {
  checkedTestLaunch,
  keptLaunchPath,
} from "../../src/program/test-launch.ts"
import { admittedTestLaunch } from "../../src/program/test-launch-admitted.ts"
import { clientWatch } from "../../src/program/client-watch.ts"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"
import { sessionIdOf } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { firstIntent, opened } from "./session-steps.ts"
import { realStateDir, testContext } from "./test-launch-fixtures.ts"
import { launchAt } from "./test-launch-run-fixtures.ts"

/**
 * A start that hands back the client with an exit that interrupts the command.
 */
const interruptingStart = (context: SessionContext) => (launch: ClientLaunch) =>
  Effect.map(context.capabilities.startClient(launch), (running) => ({
    ...running,
    exit: Effect.interrupt,
  }))

const leftOnInterruption = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = testContext(harness)
    const interrupted = {
      ...context,
      capabilities: {
        ...context.capabilities,
        startClient: interruptingStart(context),
      },
    }
    const exit = yield* Effect.exit(implement(interrupted, { waive: false }))
    expect(Exit.hasInterrupts(exit)).toBe(true)
    const intent = yield* firstIntent(harness)
    const kept = yield* launchAt(
      keptLaunchPath(
        realStateDir(harness),
        yield* sessionIdOf(harness),
        intent.opId,
      ),
    )
    expect(existsSync(kept.tmpDir)).toBe(true)
    expect(harness.warned).toEqual([
      `tarlatan: left ${kept.tmpDir} in place: ` +
        "the client may still be running",
    ])
  })

const freshPerLaunch = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = testContext(harness)
    const session = yield* Effect.fromOption(
      openSessionOf(foldSession(yield* eventsOf(harness)).state),
    )
    const checked = yield* checkedTestLaunch(context, session)
    const watch = yield* clientWatch
    const opA = OpId.make("op-a")
    const opB = OpId.make("op-b")
    yield* admittedTestLaunch(context, session, checked, opA, watch)
    yield* admittedTestLaunch(context, session, checked, opB, watch)
    const { sessionId } = session.opened
    const first = yield* launchAt(
      keptLaunchPath(checked.stateDir, sessionId, "op-a"),
    )
    const second = yield* launchAt(
      keptLaunchPath(checked.stateDir, sessionId, "op-b"),
    )
    expect(first.tmpDir).not.toBe(second.tmpDir)
    expect(
      first.tmpDir.startsWith(`${checked.scratchRoot}/${sessionId}.op-a.`),
    ).toBe(true)
    expect(
      second.tmpDir.startsWith(`${checked.scratchRoot}/${sessionId}.op-b.`),
    ).toBe(true)
    expect(realpathSync(first.tmpDir)).toBe(first.tmpDir)
    expect(lstatSync(second.tmpDir).mode & 0o777).toBe(0o700)
  })

describe("implement with test commands (owner's check)", () => {
  it.effect(
    "leaves the temporary directory, and names it in one warning, when " +
      "the attempt is interrupted (dogfood-33 ruling 2)",
    () => withHarness({}, leftOnInterruption),
  )
})

describe("the temporary directory (rulings 3 and 8; owner's check)", () => {
  it.effect(
    "is fresh per launch, and each kept launch file holds its own op's " +
      "directory",
    () => withHarness({}, freshPerLaunch),
  )
})
