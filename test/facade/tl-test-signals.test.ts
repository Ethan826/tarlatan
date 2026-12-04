// `tl-test` interrupted, and killed (A6, design ruling 7; dogfood-10
// rulings 5 and 8), end to end under Node. The test signals only the
// `tl-test` it started, after the command has written its started marker,
// so `tl-test`'s handlers are in place. On SIGTERM, SIGINT and SIGHUP
// `tl-test` ends the group (SIGTERM, five seconds, SIGKILL), prints the
// INTERRUPTED line last and exits 6, also when the signal arrives during
// the second of cleanup after an exit 0. Killed with SIGKILL, it cannot
// clean up; the holder sees fd 3 close and kills the group.
import { describe, expect, it } from "@effect/vitest"
import { Duration, Effect } from "effect"
import { readFileSync } from "node:fs"
import { testLimits } from "../../src/domain/test-runs.ts"
import { waitForFile } from "../runtime/child-process.ts"
import {
  beatHere,
  beatTimes,
  beatsAcross,
  faultOwnGroupByParent,
  hang,
  leaveDeafHeartbeat,
  leaveHeartbeat,
  leaveStubbornHeartbeat,
  mark,
  scriptOf,
  signalOwnGroupByParent,
} from "./tl-test-harness.ts"
import { finished, runTlTest, startTlTest } from "./tl-test-running.ts"
import { makeFixture, writeUnder } from "./tl-test-fixture.ts"

/** The bound on each test here, in milliseconds. */
const testMillis = 60_000

/** A fixture whose command beats itself and through a child, marks that it
 * started, and hangs. */
const hangingFixture = () => {
  const fixture = makeFixture({})
  const paths = {
    started: `${fixture.marks}/started`,
    beat: `${fixture.marks}/beat`,
    childBeat: `${fixture.marks}/child-beat`,
  }
  writeUnder(
    fixture.worktree,
    "t/a.test.mjs",
    scriptOf(
      `${beatHere(paths.beat)}\n${leaveHeartbeat(paths.childBeat)}\n` +
        `${mark(paths.started)}\n${hang}\n`,
    ),
  )
  return { fixture, ...paths }
}

/** Waits, bounded, until the command has started and both heartbeats have
 * beaten at least once. */
const waitForBeats = (hanging: ReturnType<typeof hangingFixture>) =>
  Effect.andThen(
    waitForFile(hanging.started),
    Effect.andThen(waitForFile(hanging.beat), waitForFile(hanging.childBeat)),
  )

/** Expects both heartbeats to have stopped. */
const expectStopped = (files: ReadonlyArray<string>) =>
  Effect.forEach(files, (file) =>
    Effect.map(beatsAcross(file), (across) => {
      expect(across.before).toBeGreaterThan(0)
      expect(across.after).toBe(across.before)
    }),
  )

/** Starts a hanging run, sends `signal` to `tl-test` once the command started,
 * and checks the end. */
const interruptedBy = (signal: "SIGTERM" | "SIGINT" | "SIGHUP") =>
  Effect.scoped(
    Effect.gen(function* () {
      const hanging = hangingFixture()
      const started = yield* startTlTest(hanging.fixture, [
        "unit",
        "t/a.test.mjs",
      ])
      yield* waitForBeats(hanging)
      started.child.kill(signal)
      const run = yield* finished(started)
      expect(run.last).toBe(`tl-test unit: INTERRUPTED (signal ${signal})`)
      expect(run.status).toBe(6)
      yield* expectStopped([hanging.beat, hanging.childBeat])
    }),
  )

describe("tl-test interrupted (ruling 8)", () => {
  it.live(
    "on SIGTERM kills the group, prints INTERRUPTED last and exits 6",
    () => interruptedBy("SIGTERM"),
    testMillis,
  )
  it.live(
    "on SIGINT kills the group, prints INTERRUPTED last and exits 6",
    () => interruptedBy("SIGINT"),
    testMillis,
  )
  it.live(
    "on SIGHUP kills the group, prints INTERRUPTED last and exits 6",
    () => interruptedBy("SIGHUP"),
    testMillis,
  )

  it.live(
    "is INTERRUPTED when the signal arrives during the cleanup after an exit 0",
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const fixture = makeFixture({})
          const exiting = `${fixture.marks}/exiting`
          writeUnder(
            fixture.worktree,
            "t/a.test.mjs",
            scriptOf(`${mark(exiting)}\nprocess.exit(0);\n`),
          )
          const started = yield* startTlTest(fixture, ["unit", "t/a.test.mjs"])
          yield* waitForFile(exiting)
          yield* Effect.sleep(Duration.millis(300))
          started.child.kill("SIGTERM")
          const run = yield* finished(started)
          expect(run.last).toBe("tl-test unit: INTERRUPTED (signal SIGTERM)")
          expect(run.status).toBe(6)
        }),
      ),
    testMillis,
  )

  it.live(
    "gives a process that ignores SIGTERM the full 5-second grace from an " +
      "interruption during that cleanup (F3)",
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const fixture = makeFixture({})
          const exiting = `${fixture.marks}/exiting`
          const beat = `${fixture.marks}/stubborn-beat`
          const exitLater =
            `setTimeout(() => { ${mark(exiting)} ` +
            `process.exit(0); }, 1000);`
          writeUnder(
            fixture.worktree,
            "t/a.test.mjs",
            scriptOf(`${leaveStubbornHeartbeat(beat)}\n${exitLater}\n`),
          )
          const started = yield* startTlTest(fixture, ["unit", "t/a.test.mjs"])
          yield* waitForFile(exiting)
          yield* Effect.sleep(Duration.millis(300))
          const interruptedAt = Date.now()
          started.child.kill("SIGTERM")
          const run = yield* finished(started)
          expect(run.last).toBe("tl-test unit: INTERRUPTED (signal SIGTERM)")
          expect(run.status).toBe(6)
          const lastBeat = Math.max(...beatTimes(beat))
          expect(lastBeat - interruptedAt).toBeGreaterThanOrEqual(
            testLimits.graceAtEndSeconds * 1000 - 500,
          )
          yield* expectStopped([beat])
        }),
      ),
    testMillis,
  )
})

describe("a command that signals its own group (F1 of correction 2)", () => {
  it.live(
    "cannot end the holder short of SIGKILL: the run passes and the member " +
      "that survived the signals is cleaned up",
    () =>
      Effect.gen(function* () {
        const fixture = makeFixture({})
        const beat = `${fixture.marks}/deaf-beat`
        const sent = `${fixture.marks}/signals-sent`
        writeUnder(
          fixture.worktree,
          "t/a.test.mjs",
          scriptOf(
            `${leaveDeafHeartbeat(beat)}\n` +
              signalOwnGroupByParent(beat, sent),
          ),
        )
        const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
        expect(run.last).toMatch(/^tl-test unit: PASSED in /)
        expect(run.status).toBe(0)
        const sentAt = Number(readFileSync(sent, "utf8"))
        expect(Math.max(...beatTimes(beat))).toBeGreaterThan(sentAt + 200)
        yield* expectStopped([beat])
      }),
    testMillis,
  )
})

describe(
  "a command that sends a fault signal to its own group (R4(c), F2 of " +
    "correction 3)",
  () => {
    it(
      "kills the holder, which keeps the fault signals' default: KILLED, the " +
        "holder named, exit 2",
      () => {
        const fixture = makeFixture({})
        writeUnder(
          fixture.worktree,
          "t/a.test.mjs",
          scriptOf(faultOwnGroupByParent),
        )
        const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
        expect(run.last).toBe(
          "tl-test unit: KILLED (the run's holder died before reporting)",
        )
        expect(run.status).toBe(2)
      },
      testMillis,
    )
  },
)

describe("tl-test killed by SIGKILL (design step 4)", () => {
  it.live(
    "leaves the holder to kill the group",
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const hanging = hangingFixture()
          const started = yield* startTlTest(hanging.fixture, [
            "unit",
            "t/a.test.mjs",
          ])
          yield* waitForBeats(hanging)
          started.child.kill("SIGKILL")
          const run = yield* finished(started)
          expect(run.lines).toEqual([])
          yield* Effect.sleep(Duration.millis(1000))
          yield* expectStopped([hanging.beat, hanging.childBeat])
        }),
      ),
    testMillis,
  )
})
