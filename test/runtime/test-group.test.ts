// Bounding a run (C5, C14, A1, F3; dogfood-10 rulings 5 and 6). The
// guard is tested on literal values only: these tests never call it with
// a value it should refuse, since a guard that let one through would
// signal this test's own group or every process of the user. The group's
// behavior is tested end to end through `tl-test` under Node, with the
// real graces (one second after an exit, five at the limit): processes the
// command leaves in its group write heartbeats, and a heartbeat that stops
// growing is a dead process, since `ps` is denied in the sandbox.
import { describe, expect, it } from "@effect/vitest"
import { Effect, MutableRef, Option, Queue } from "effect"
import { existsSync, readFileSync } from "node:fs"
import { testLimits } from "../../src/domain/test-runs.ts"
import { mayKillGroup, runTestGroup } from "../../src/runtime/test-group.ts"
import type { RunEvent } from "../../src/runtime/test-events.ts"
import {
  beatHere,
  beatTimes,
  beatsAcross,
  hang,
  heartbeatSource,
  leaveHeartbeat,
  mark,
  scriptOf,
} from "../facade/tl-test-harness.ts"
import {
  makeFixture,
  unitCommand,
  writeUnder,
} from "../facade/tl-test-fixture.ts"
import { node } from "../facade/tl-test-environment.ts"
import { runTlTest } from "../facade/tl-test-running.ts"

describe("the guard on every signal (C14)", () => {
  it.each([0, 1, -1, 1.5, Number.NaN])("refuses group id %s", (groupId) => {
    expect(mayKillGroup(groupId, groupId)).toBe(false)
  })

  it("refuses a group id that is not the holder's pid", () => {
    expect(mayKillGroup(4242, 4243)).toBe(false)
  })

  it("allows the holder's own pid", () => {
    expect(mayKillGroup(4242, 4242)).toBe(true)
  })
})

describe("runTestGroup's limits (ruling 6)", () => {
  it.effect("refuses a grace above 10 seconds before starting anything", () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<RunEvent>()
      const watch = {
        received: MutableRef.make(Option.none<string>()),
        events,
        listener: () => undefined,
      }
      const start = {
        node: "/nonexistent/node",
        holderScript: "/nonexistent/holder.ts",
        argv: ["true"] as const,
        cwd: "/",
        env: {},
        runDirectory: "/nonexistent",
        outputDescriptor: -1,
        timeLimitSeconds: 1,
        graceAfterExitSeconds: testLimits.maxGraceSeconds + 1,
        graceAtEndSeconds: 1,
      }
      expect((yield* Effect.flip(runTestGroup(start, watch))).reason).toBe(
        "a grace above 10 seconds",
      )
      const longAtEnd = {
        ...start,
        graceAfterExitSeconds: 1,
        graceAtEndSeconds: testLimits.maxGraceSeconds + 1,
      }
      expect((yield* Effect.flip(runTestGroup(longAtEnd, watch))).reason).toBe(
        "a grace above 10 seconds",
      )
      expect(yield* Queue.size(events)).toBe(0)
    }),
  )
})

describe("the group, end to end under Node (C5)", () => {
  it("finds Node 26 or later on PATH, and not Bun", () => {
    expect(node.path).not.toBe("")
    expect(node.major).toBeGreaterThanOrEqual(26)
  })

  it.live(
    "passes a command that exits 0 leaving a heartbeat in its group, and the " +
      "heartbeat stops by the return",
    () =>
      Effect.gen(function* () {
        const fixture = makeFixture({})
        const beat = `${fixture.marks}/beat`
        const ignoring =
          `spawn(process.execPath, ["-e", ` +
          `${JSON.stringify(heartbeatSource(beat))}], ` +
          `{ stdio: "ignore" }).unref();`
        const script = scriptOf(
          `${ignoring}\nsetTimeout(() => process.exit(0), 500);\n`,
        )
        writeTestFile(fixture.worktree, script)
        const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
        expect(run.last).toMatch(/^tl-test unit: PASSED in \d+\.\ds$/)
        expect(run.status).toBe(0)
        const across = yield* beatsAcross(beat)
        expect(across.before).toBeGreaterThan(0)
        expect(across.after).toBe(across.before)
      }),
    60_000,
  )

  it.live(
    "kills a grandchild that sleeps with stdout inherited after the command " +
      "exits",
    () =>
      Effect.gen(function* () {
        const fixture = makeFixture({})
        const beat = `${fixture.marks}/beat`
        writeTestFile(
          fixture.worktree,
          scriptOf(
            `${leaveHeartbeat(beat)}\nsetTimeout(() => process.exit(0), ` +
              `500);\n`,
          ),
        )
        const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
        expect(run.status).toBe(0)
        const across = yield* beatsAcross(beat)
        expect(across.before).toBeGreaterThan(0)
        expect(across.after).toBe(across.before)
      }),
    60_000,
  )

  it.live(
    "times out a command that hangs past a 2-second limit, within the limit, " +
      "the grace and 2 s",
    () =>
      Effect.gen(function* () {
        const fixture = makeFixture({}, [unitCommand({ timeLimitSeconds: 2 })])
        const beat = `${fixture.marks}/beat`
        const child = `${fixture.marks}/child-beat`
        writeTestFile(
          fixture.worktree,
          scriptOf(`${beatHere(beat)}\n${leaveHeartbeat(child)}\n${hang}\n`),
        )
        const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
        expect(run.last).toBe("tl-test unit: TIMED OUT after 2s")
        expect(run.status).toBe(3)
        expect(run.elapsedMillis).toBeGreaterThanOrEqual(2000)
        expect(run.elapsedMillis).toBeLessThanOrEqual(
          (2 + testLimits.graceAtEndSeconds + 2) * 1000,
        )
        for (const file of [beat, child]) {
          const across = yield* beatsAcross(file)
          expect(across.before).toBeGreaterThan(0)
          expect(across.after).toBe(across.before)
        }
      }),
    60_000,
  )

  it.live(
    "times out a command that ignores SIGTERM, whose heartbeat goes on " +
      "through the grace and then stops",
    () =>
      Effect.gen(function* () {
        const fixture = makeFixture({}, [unitCommand({ timeLimitSeconds: 2 })])
        const beat = `${fixture.marks}/beat`
        const term = `${fixture.marks}/term`
        const ignore = `process.on("SIGTERM", () => { ${mark(term)} });`
        writeTestFile(
          fixture.worktree,
          scriptOf(`${ignore}\n${beatHere(beat)}\n${hang}\n`),
        )
        const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
        expect(run.last).toBe("tl-test unit: TIMED OUT after 2s")
        expect(run.status).toBe(3)
        expect(run.elapsedMillis).toBeGreaterThanOrEqual(
          (2 + testLimits.graceAtEndSeconds) * 1000,
        )
        expect(existsSync(term)).toBe(true)
        const termAt = Number(readFileSync(term, "utf8"))
        const lastBeat = Math.max(...beatTimes(beat))
        expect(lastBeat - termAt).toBeGreaterThanOrEqual(
          testLimits.graceAtEndSeconds * 1000 - 500,
        )
        const across = yield* beatsAcross(beat)
        expect(across.after).toBe(across.before)
      }),
    60_000,
  )

  it(
    "returns without waiting for a grandchild in a new session that holds " +
      "the output open (the blind spot)",
    () => {
      const fixture = makeFixture({})
      const done = `${fixture.marks}/escaped-done`
      const escaped =
        `setTimeout(() => ` +
        `require("node:fs").writeFileSync(${JSON.stringify(done)}, "1"), 6000);`
      const start =
        `spawn(process.execPath, ["-e", ${JSON.stringify(escaped)}], ` +
        `{ detached: true, stdio: ["ignore", "inherit", "inherit"] }).unref();`
      writeTestFile(
        fixture.worktree,
        scriptOf(`${start}\nconsole.log("left");\n`),
      )
      const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
      expect(run.last).toMatch(/^tl-test unit: PASSED in /)
      expect(run.lines).toContain("| left")
      expect(run.elapsedMillis).toBeLessThan(5000)
      expect(existsSync(done)).toBe(false)
    },
    60_000,
  )
})

/** Writes the fixture's one test file, `t/a.test.mjs`. */
const writeTestFile = (worktree: string, script: string) => {
  writeUnder(worktree, "t/a.test.mjs", script)
}
