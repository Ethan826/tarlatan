// Whether a UTC listing shows the recorded launcher alive (dogfood-21
// owner ruling 2): a row with its pid, a start within 2 seconds of the
// recorded one inclusive in either direction, and a state not beginning
// with Z.
import { describe, expect, it } from "@effect/vitest"
import type { TimedProcess } from "../../src/domain/launcher.ts"
import { launcherAlive } from "../../src/features/launcher-liveness.ts"

const startedAt = 1_796_289_302
const recorded = { pid: 4242, startedAt }

/** A listed process with pid 4242 unless given another. */
const listed = (start: number, state = "S", pid = 4242): TimedProcess => ({
  pid,
  state,
  startedAt: start,
})

/** Whether a listing of `rows` shows the recorded launcher alive. */
const aliveIn = (...rows: ReadonlyArray<TimedProcess>) =>
  launcherAlive(recorded, rows)

describe("launcherAlive", () => {
  it("is alive with the start 2 seconds earlier or 2 seconds later", () => {
    expect(aliveIn(listed(startedAt - 2))).toBe(true)
    expect(aliveIn(listed(startedAt + 2))).toBe(true)
    expect(aliveIn(listed(startedAt))).toBe(true)
  })

  it("is not alive with the start 3 seconds earlier or 3 later", () => {
    expect(aliveIn(listed(startedAt - 3))).toBe(false)
    expect(aliveIn(listed(startedAt + 3))).toBe(false)
  })

  it("is not alive with the right start in state Z or Z+", () => {
    expect(aliveIn(listed(startedAt, "Z"))).toBe(false)
    expect(aliveIn(listed(startedAt, "Z+"))).toBe(false)
  })

  it("is alive in any state that does not begin with Z", () => {
    expect(aliveIn(listed(startedAt, "Ss"))).toBe(true)
    expect(aliveIn(listed(startedAt, "R+"))).toBe(true)
  })

  it("is not alive for another pid with the right start", () => {
    expect(aliveIn(listed(startedAt, "S", 4243))).toBe(false)
  })

  it("is not alive in an empty listing", () => {
    expect(aliveIn()).toBe(false)
  })

  it("finds the launcher among other rows", () => {
    expect(aliveIn(listed(startedAt, "S", 1), listed(startedAt))).toBe(true)
  })
})
