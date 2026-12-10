// What `tl check` whose command passes its limit appends (dogfood-35 ruling
// 1, task review F5), against a fixed 0.3.4 golden: with fixed inputs (the
// harness's ids and launcher pid, its empty listing, a monotonic clock
// frozen for the run, the stand-in holder's `RunStoppedAtLimit` and the
// gate's one command, `test` running `true` within 30 s), the appended
// sequence, serialized as the log stores it, is exactly what 0.3.4 appends:
// the intent and the launcher with no start, the entry's record with its
// own `TimedOut`, a duration of 0 ms, its argv and its published empty
// output, and `CheckEnded` holding `Failed`. Only the run's own session id,
// op id, tree and state directory are filled in. Regression guard: no base
// stub, passes on the base. Counterexamples: `NotRun(TimedOut)` appended;
// any persisted field of the entry, the launcher or the intent changed; an
// event added or dropped.
import { describe, expect, it } from "@effect/vitest"
import { Clock, Effect, Schema } from "effect"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import { checkTimedOut } from "./check-timed-out-steps.ts"
import {
  currentTreeOf,
  openSessionNow,
  withChecks,
} from "./check-gate-steps.ts"
import { afterImplement } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  launcherPid,
  repositoryHarnessMillis,
} from "./session-harness-constants.ts"

/** The SHA-256 of no bytes: the stand-in run writes no output. */
const emptyDigest =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

/** The run's own values the golden is filled in with. */
interface RunValues {
  readonly sessionId: string
  readonly opId: string
  readonly tree: string
  readonly stateDir: string
}

/** What 0.3.4 appends for the timed-out check, serialized as the log is. */
const goldenOf = (run: RunValues) => [
  {
    _tag: "CheckIntended",
    sessionId: run.sessionId,
    opId: run.opId,
    tree: run.tree,
    commands: [
      {
        name: "test",
        argv: ["true"],
        timeoutSeconds: 30,
        stopOnFailure: false,
      },
    ],
    again: false,
  },
  { _tag: "LauncherRecorded", opId: run.opId, pid: launcherPid },
  {
    _tag: "CheckCommandRecorded",
    opId: run.opId,
    index: 0,
    name: "test",
    argv: ["true"],
    ending: { _tag: "TimedOut" },
    durationMs: 0,
    outputFile:
      `${run.stateDir}/${run.sessionId}.${run.opId}` + ".check.0.output",
    outputDigest: emptyDigest,
  },
  { _tag: "CheckEnded", opId: run.opId, outcome: { _tag: "Failed" } },
]

/** The log's encoding of the events, as JSON values. */
const encodeEvents = Schema.encodeUnknownResult(
  Schema.toCodecJson(Schema.Array(ProjectEvent)),
)

/**
 * `effect` with the monotonic clock frozen at 0 and every other part of
 * the clock in force, so a measured duration is 0 ms.
 */
const frozenMonotonic = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.clockWith((clock) =>
    Effect.provideService(effect, Clock.Clock, {
      currentTimeMillisUnsafe: () => clock.currentTimeMillisUnsafe(),
      currentTimeMillis: clock.currentTimeMillis,
      currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
      currentTimeNanos: clock.currentTimeNanos,
      monotonicTimeNanosUnsafe: () => 0n,
      monotonicTimeNanos: Effect.succeed(0n),
      sleep: (duration) => clock.sleep(duration),
    }),
  )

const appendsAsTheBase = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const session = yield* openSessionNow(harness)
    const tree = yield* currentTreeOf(harness)
    const before = (yield* eventsOf(harness)).length
    const result = yield* frozenMonotonic(checkTimedOut(harness))
    const appended = (yield* eventsOf(harness)).slice(before)
    const serialized = yield* Effect.fromResult(encodeEvents(appended))
    expect(serialized).toEqual(
      goldenOf({
        sessionId: session.opened.sessionId,
        opId: result.opId,
        tree,
        stateDir: harness.dir,
      }),
    )
    expect(JSON.stringify(serialized)).not.toContain('"reason":"TimedOut"')
  })

describe("the log of a check whose command timed out (dogfood-35)", () => {
  it.effect(
    "appends exactly what 0.3.4 appends",
    () => withHarness({ repository: true }, appendsAsTheBase),
    repositoryHarnessMillis,
  )
})
