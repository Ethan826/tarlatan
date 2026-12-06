// `tl await`'s loop holds only the current round (dogfood-22 ruling 13,
// carried from dogfood-21's review 5 and correction 3): 100,000 rounds
// over a fake log and process table whose state is two counters, never a
// growing trace, with sleeps that return at once. The heap is sampled
// after `Bun.gc(true)` from inside a log read near the last round, while
// the loop is still live, and must have grown by less than 64 MB since a
// sample taken the same way in round 10. Then the end record is
// delivered, and the round count and the printed result are checked
// against the one-round wait over the same end. A loop whose rounds
// delegate to the next through a generator's `yield*` keeps every round
// suspended until the wait ends, so its sample, taken while it is live,
// holds them all; sampling after the wait returned would not see them.
import { describe, expect, it } from "@effect/vitest"
import { Clock, Effect, Option } from "effect"
import { Success } from "../../src/domain/outcomes.ts"
import {
  AwaitedResult,
  type AwaitReads,
} from "../../src/program/await-reads.ts"
import { printed } from "../../src/facade/cli-print.ts"
import {
  finished,
  intended,
  launched,
  opened,
  reported,
} from "../features/session-fixtures.ts"
import {
  alive,
  awaitOf,
  fakeReads,
  launcherOf,
  logged,
} from "./await-fixtures.ts"
import type { ProjectLogError } from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"

/** The rounds the wait runs; the end record is read in the last. */
const rounds = 100_000

/** The round whose read samples the heap at the start. */
const firstSampleRound = 10

/** The round whose read samples the heap near the end, the loop live. */
const lastSampleRound = rounds - 10

/** The most the heap may grow between the two samples, in bytes. */
const growthLimit = 64 * 1024 * 1024

/** The test's time limit, in milliseconds. */
const testMillis = 300_000

const step: ReadonlyArray<ProjectEvent> = [
  opened(),
  intended(1),
  launcherOf("op-1"),
  launched(1),
]
const ended: ReadonlyArray<ProjectEvent> = [
  ...step,
  finished(1, new Success()),
  reported(1),
]

/** A clock at 0 whose sleeps return at once, so no round waits. */
const instantClock: Clock.Clock = {
  currentTimeMillisUnsafe: () => 0,
  currentTimeMillis: Effect.succeed(0),
  currentTimeNanosUnsafe: () => 0n,
  currentTimeNanos: Effect.succeed(0n),
  monotonicTimeNanosUnsafe: () => 0n,
  monotonicTimeNanos: Effect.succeed(0n),
  sleep: () => Effect.void,
}

/** The probe's bounded state: two counters and two heap samples. */
interface Probe {
  logReads: number
  listings: number
  first: number
  last: number
}

/** The heap in use after a forced collection, in bytes. */
const heapNow = () => {
  Bun.gc(true)
  return process.memoryUsage().heapUsed
}

/**
 * The reads over `probe`. The first log read is the lookup, so round `n`
 * is read `n + 1`; the end record appears from round {@link rounds}. Every
 * listing holds the launcher alive.
 */
const probeReads = (probe: Probe): AwaitReads<ProjectLogError> => ({
  readEvents: Effect.sync(() => {
    probe.logReads += 1
    const round = probe.logReads - 1
    if (round === firstSampleRound) probe.first = heapNow()
    if (round === lastSampleRound) probe.last = heapNow()
    return round >= rounds ? ended : step
  }),
  readListing: Effect.suspend(() => {
    probe.listings += 1
    return Effect.fromResult(alive())
  }),
})

/** `await op-1` over `reads`, printed as the CLI prints it. */
const printedAwait = (reads: AwaitReads<ProjectLogError>) =>
  printed(
    AwaitedResult,
    awaitOf({ reads, log: [], listings: [], trace: [] }, Option.some("op-1")),
  )

const longWait = Effect.gen(function* () {
  const probe: Probe = { logReads: 0, listings: 0, first: 0, last: 0 }
  const out = yield* Effect.provideService(
    printedAwait(probeReads(probe)),
    Clock.Clock,
    instantClock,
  )
  expect(probe.logReads - 1).toBe(rounds)
  expect(probe.listings).toBe(rounds - 1)
  expect(probe.first).toBeGreaterThan(0)
  expect(probe.last).toBeGreaterThan(0)
  expect(probe.last - probe.first).toBeLessThan(growthLimit)
  const reference = yield* printedAwait(fakeReads([logged(...ended)]).reads)
  expect(out).toBe(reference)
  expect(JSON.parse(out)).toMatchObject({
    _tag: "AttemptRecorded",
    opId: "op-1",
  })
})

describe("await's loop over 100,000 rounds (dogfood-22 ruling 13)", () => {
  it.live(
    "keeps the heap bounded while live, then prints the end",
    () => longWait,
    testMillis,
  )
})
