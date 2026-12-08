// A check's endings and outcome (dogfood-26 ruling 4): the holder's results
// as endings (a reported end, the limit first or alone, and the three lost
// results), which endings stop the rest, and the outcome rules: an all-zero
// run passes, a setup failure and a lost entry are `NotRun`, and a skipped
// command after a `stopOnFailure` failure fails the check, never passes it.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  CheckNotRunReasons,
  Exited,
  Failed,
  Lost,
  NotRun,
  NotStarted,
  Passed,
  Signaled,
  Skipped,
  TimedOut,
} from "../../src/domain/check-endings.ts"
import {
  CommandExited,
  CommandSignaled,
  RunEnded,
  RunGroupSurvived,
  RunHolderDied,
  RunStoppedAtLimit,
  RunStoppedForInterruption,
} from "../../src/domain/test-holder.ts"
import {
  checkOutcome,
  endingOfRun,
  stopsTheRest,
} from "../../src/features/check-outcome.ts"

const zero = new Exited({ code: 0 })
const one = new Exited({ code: 1 })

const ended = (end: CommandExited | CommandSignaled, limitFirst: boolean) =>
  new RunEnded({ end, limitSignalFirst: limitFirst, elapsedMillis: 12 })

describe("an entry's ending from its run (dogfood-26 ruling 4)", () => {
  it("maps a reported end, the limit and the lost results", () => {
    expect(endingOfRun(ended(new CommandExited({ code: 3 }), false))).toEqual(
      new Exited({ code: 3 }),
    )
    const killed = new CommandSignaled({ signal: "SIGKILL" })
    expect(endingOfRun(ended(killed, false))).toEqual(
      new Signaled({ signal: "SIGKILL" }),
    )
    expect(endingOfRun(ended(killed, true))).toEqual(new TimedOut())
    const atLimit = new RunStoppedAtLimit({ limitSignalSent: true })
    expect(endingOfRun(atLimit)).toEqual(new TimedOut())
    expect(endingOfRun(new RunHolderDied())).toEqual(
      new Lost({ reason: "RunHolderDied" }),
    )
    expect(endingOfRun(new RunGroupSurvived())).toEqual(
      new Lost({ reason: "RunGroupSurvived" }),
    )
    const stopped = new RunStoppedForInterruption({ signal: "SIGTERM" })
    expect(endingOfRun(stopped)).toEqual(
      new Lost({ reason: "RunStoppedForInterruption" }),
    )
  })

  it("stops the rest after a lost entry or a failing stopping one", () => {
    const lost = new Lost({ reason: "RunHolderDied" })
    expect(stopsTheRest(lost, false)).toBe(true)
    expect(stopsTheRest(one, true)).toBe(true)
    expect(stopsTheRest(new TimedOut(), true)).toBe(true)
    expect(stopsTheRest(one, false)).toBe(false)
    expect(stopsTheRest(zero, true)).toBe(false)
  })
})

describe("a check's outcome (dogfood-26 ruling 4)", () => {
  it("passes when setup and every command exited 0", () => {
    const withSetup = { setup: Option.some(zero), commands: [zero, zero] }
    expect(checkOutcome(withSetup)).toEqual(new Passed())
    const noSetup = { setup: Option.none(), commands: [zero] }
    expect(checkOutcome(noSetup)).toEqual(new Passed())
  })

  it("fails a run with a skipped command after a stopping failure", () => {
    const stopped = { setup: Option.none(), commands: [one, new Skipped()] }
    expect(checkOutcome(stopped)).toEqual(new Failed())
    const skippedOnly = {
      setup: Option.none(),
      commands: [zero, new Skipped()],
    }
    expect(checkOutcome(skippedOnly)).toEqual(new Failed())
    const unstarted = {
      setup: Option.none(),
      commands: [new NotStarted({ reason: "spawn ENOENT" })],
    }
    expect(checkOutcome(unstarted)).toEqual(new Failed())
  })

  it("is NotRun after a setup failure and after a lost entry", () => {
    const setupFailed = {
      setup: Option.some(one),
      commands: [new Skipped(), new Skipped()],
    }
    expect(checkOutcome(setupFailed)).toEqual(
      new NotRun({ reason: CheckNotRunReasons.SetupFailed }),
    )
    const lost = {
      setup: Option.some(zero),
      commands: [new Lost({ reason: "RunHolderDied" }), new Skipped()],
    }
    expect(checkOutcome(lost)).toEqual(
      new NotRun({ reason: CheckNotRunReasons.CommandLost }),
    )
  })
})
