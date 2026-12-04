// A moved HEAD in the session commands (owner ruling of 2026-11-23,
// dogfood-3a). While a session is open, a supervisor HEAD that differs
// from the session's base refuses the launches, from the startup check's
// HEAD read, and `session close --finished`, from its own narrow
// `git rev-parse HEAD`. A launch's refusal expires the armed waivers as
// any launch refusal does; a refused close leaves them armed (owner
// ruling, dogfood-3a round 1). A HEAD read that fails keeps its own
// failure and the waiver. A worktree judged unready keeps the HEAD it
// read, so a launch is refused for both and `status` shows both (owner
// finding F2). `reject` and `session close --abandoned` still run, and
// `status` reports the moved HEAD as a finding and writes nothing.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { WaiverExpired } from "../../src/domain/events.ts"
import { implement } from "../../src/program/implement.ts"
import { attestedClose } from "./handoff-commands.ts"
import { afterClean } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened, refusedFor } from "./session-steps.ts"
import {
  moved,
  waiverId,
  armed,
  expiredOf,
  reportingHead,
  stopOf,
  movedHeadOf,
} from "./head-moved-fixtures.ts"

const launchRefused = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness)
    const attempt = implement(reportingHead(harness, moved), { waive: false })
    expect(yield* stopOf(attempt)).toMatchObject({
      _tag: "CommandRefused",
      reasons: [{ _tag: "HeadMoved", base: harness.base, head: moved }],
    })
    expect(yield* expiredOf(harness)).toEqual([new WaiverExpired({ waiverId })])
    expect(harness.client.launches.length).toBe(0)
  })

const finishRefused = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const head = yield* movedHeadOf(harness)
    yield* refusedFor(harness, attestedClose(harness), ["HeadMoved"])
    expect(yield* stopOf(attestedClose(harness))).toMatchObject({
      reasons: [{ _tag: "HeadMoved", base: harness.base, head }],
    })
  })

const finishRefusedKeepsWaiver = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    yield* armed(harness)
    yield* movedHeadOf(harness)
    yield* refusedFor(harness, attestedClose(harness), ["HeadMoved"])
    expect(yield* expiredOf(harness)).toEqual([])
  })

describe("a moved HEAD", () => {
  it.effect("refuses a launch and expires the armed waiver", () =>
    withHarness({}, launchRefused),
  )
  it.effect(
    "refuses close --finished from its own HEAD read",
    () => withHarness({ repository: true }, finishRefused),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses close --finished and leaves an armed waiver armed",
    () => withHarness({ repository: true }, finishRefusedKeepsWaiver),
    repositoryHarnessMillis,
  )
})
