// Whether a check with no end still runs (dogfood-26 ruling 5, C8): its
// launcher listed, or a process of its last holder's group started no
// earlier than the holder. The launcher alone is not liveness: with `tl`
// gone and the group alive the check still runs, and with both gone it is
// interrupted. A reused group id (a member older than the holder) and a
// zombie never keep it running; an ended check stands ended.
import { describe, expect, it } from "@effect/vitest"
import { Passed } from "../../src/domain/check-endings.ts"
import {
  CheckEndedWith,
  CheckInterrupted,
  CheckRunning,
  checkStanding,
} from "../../src/features/check-liveness.ts"
import {
  endOf,
  holderOf,
  intendedOn,
  launcherOf,
  recordOf,
  row,
  treeA,
} from "./check-record-fixtures.ts"

const intended = intendedOn("op-c", treeA)

/** A check whose launcher and second entry's holder were recorded. */
const running = recordOf(intended, {
  launcher: launcherOf("op-c"),
  started: holderOf("op-c", 1),
})

describe("a check's standing (dogfood-26 ruling 5)", () => {
  it("runs while its launcher is listed", () => {
    expect(checkStanding(running, [row(600, 600, 990)])).toEqual(
      new CheckRunning(),
    )
  })

  it("runs while its holder's group lives after the launcher died", () => {
    const groupOnly = [row(701, 700, 1003), row(42, 42, 10)]
    expect(checkStanding(running, groupOnly)).toEqual(new CheckRunning())
  })

  it("is interrupted once neither is listed", () => {
    expect(checkStanding(running, [row(42, 42, 10)])).toEqual(
      new CheckInterrupted(),
    )
    expect(checkStanding(recordOf(intended), [])).toEqual(
      new CheckInterrupted(),
    )
  })

  it("ignores a reused group id, a reused pid and a zombie", () => {
    const reusedGroup = [row(701, 700, 500)]
    expect(checkStanding(running, reusedGroup)).toEqual(new CheckInterrupted())
    const reusedPid = [row(600, 600, 5000)]
    expect(checkStanding(running, reusedPid)).toEqual(new CheckInterrupted())
    const zombies = [row(600, 600, 990, "Z"), row(701, 700, 1003, "Z+")]
    expect(checkStanding(running, zombies)).toEqual(new CheckInterrupted())
  })

  it("stands ended once its end is in the log, whatever is listed", () => {
    const ended = recordOf(intended, {
      launcher: launcherOf("op-c"),
      ended: endOf("op-c", new Passed()),
    })
    expect(checkStanding(ended, [row(600, 600, 990)])).toEqual(
      new CheckEndedWith({ outcome: new Passed() }),
    )
  })
})
