// A check still running from another session (dogfood-26 ruling 3,
// correction F5): a check whose `tl` died under an earlier session, its
// launcher still listed, blocks `tl check` and `tl check waive` in the
// session open now, with the log unchanged; once nothing of it is listed,
// the check runs. The completed-check rule stays per tree and per session.
// Counterexample: liveness judged only over the open session's checks.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { CheckIntended } from "../../src/domain/check-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { SessionId } from "../../src/domain/session.ts"
import { readLog } from "../../src/program/command-start.ts"
import { launcherOf, listingOf, row } from "./await-fixtures.ts"
import { checkContextOf, checked, oneCommand, waived } from "./check-harness.ts"
import { afterImplement } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Checks configured: one command. */
const configured = Option.some(oneCommand())

/** A check of an earlier session, with no end. */
const earlier = new CheckIntended({
  sessionId: SessionId.make("s-earlier"),
  opId: OpId.make("ck-earlier"),
  tree: Revision.make("1".repeat(40)),
  setup: Option.none(),
  commands: oneCommand().commands,
  again: false,
})

const blockedAcrossSessions = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const { log } = harness.context.capabilities
    const read = yield* readLog(log)
    yield* log.append(read.position, [earlier, launcherOf(earlier.opId)])
    const listed = checkContextOf(harness, configured, {
      readProcesses: () => Effect.succeed(listingOf(row(4242))),
    })
    const before = yield* eventsOf(harness)
    const running = yield* Effect.flip(checked(listed))
    expect(running).toMatchObject({
      reasons: [{ _tag: "CheckStillRunning", opId: earlier.opId }],
    })
    const waiver = yield* Effect.flip(waived(listed))
    expect(waiver).toMatchObject({
      reasons: [{ _tag: "CheckStillRunning", opId: earlier.opId }],
    })
    expect(yield* eventsOf(harness)).toEqual(before)
    const gone = checkContextOf(harness, configured, {
      readProcesses: () => Effect.succeed(listingOf(row(1))),
    })
    const ran = yield* checked(gone)
    expect(ran.outcome).toMatchObject({ _tag: "Passed" })
  })

describe("a check running from another session (correction F5)", () => {
  it.effect(
    "blocks the open session's check and waiver while it lives",
    () => withHarness({ repository: true }, blockedAcrossSessions),
    repositoryHarnessMillis,
  )
})
