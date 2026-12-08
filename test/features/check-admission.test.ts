// What the configuration and the log's checks refuse (dogfood-26 rulings 3
// and 7). `AlreadyChecked` is keyed by tree: a completed check on one tree
// refuses there and not on another. After `Failed` a check needs
// `--again`; after `NotRun` it does not, since a `NotRun` is not a
// completed check, nor is a waiver. A waiver is refused over a completed
// check or another waiver. A running check refuses both.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  CheckNotRunReasons,
  Failed,
  NotRun,
  Passed,
} from "../../src/domain/check-endings.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  type CheckFacts,
  runRefusals,
  waiveRefusals,
} from "../../src/features/check-admission.ts"
import {
  AlreadyChecked,
  AlreadyWaived,
  CheckStillRunning,
  ChecksNotConfigured,
} from "../../src/features/command-refusals-check.ts"
import {
  endOf,
  holderOf,
  intendedOn,
  recordOf,
  treeA,
  treeB,
  waivedOn,
} from "./check-record-fixtures.ts"

/** A check of `treeA` that ended `Failed`. */
const failed = recordOf(intendedOn("op-f", treeA), {
  ended: endOf("op-f", new Failed()),
})

/** A setup that did not exit 0. */
const setupFailed = new NotRun({ reason: CheckNotRunReasons.SetupFailed })

/** A later check of `treeA` that ended `NotRun`. */
const notRun = recordOf(intendedOn("op-n", treeA), {
  ended: endOf("op-n", setupFailed),
})

/** A check of `treeB` that passed. */
const passedOnB = recordOf(intendedOn("op-p", treeB), {
  ended: endOf("op-p", new Passed()),
})

/** The facts with checks configured, on `treeA`, nothing running. */
const facts = (items: CheckFacts["items"]): CheckFacts => ({
  configured: true,
  tree: Option.some(treeA),
  items,
  running: [],
})

describe("the check refusals of the log (dogfood-26 ruling 3)", () => {
  it("refuses with no checks configured", () => {
    const unconfigured = { ...facts([]), configured: false }
    expect(runRefusals(unconfigured, false)).toEqual([
      new ChecksNotConfigured(),
    ])
  })

  it("refuses a check of a tree with a completed check unless again", () => {
    expect(runRefusals(facts([failed]), false)).toEqual([
      new AlreadyChecked({ opId: OpId.make("op-f") }),
    ])
    expect(runRefusals(facts([failed]), true)).toEqual([])
  })

  it("names the last completed check, past a later NotRun", () => {
    expect(runRefusals(facts([failed, notRun]), false)).toEqual([
      new AlreadyChecked({ opId: OpId.make("op-f") }),
    ])
  })

  it("lets a check follow a NotRun, a waiver, or another tree's", () => {
    expect(runRefusals(facts([notRun]), false)).toEqual([])
    expect(runRefusals(facts([waivedOn("op-w", treeA)]), false)).toEqual([])
    expect(runRefusals(facts([passedOnB]), false)).toEqual([])
    const onB = { ...facts([passedOnB]), tree: Option.some(treeB) }
    expect(runRefusals(onB, false)).toEqual([
      new AlreadyChecked({ opId: OpId.make("op-p") }),
    ])
  })

  it("refuses while a check runs, again or not", () => {
    const live = recordOf(intendedOn("op-r", treeB), {
      started: holderOf("op-r", 0),
    })
    const busy = { ...facts([live]), running: [live] }
    const stillRunning = new CheckStillRunning({
      opId: OpId.make("op-r"),
      holderPid: Option.some(700),
    })
    expect(runRefusals(busy, true)).toEqual([stillRunning])
    expect(waiveRefusals(busy)).toEqual([stillRunning])
  })
})

describe("the waiver refusals of the log (dogfood-26 ruling 7)", () => {
  it("refuses a waiver over a completed check or a waiver", () => {
    expect(waiveRefusals(facts([failed]))).toEqual([
      new AlreadyChecked({ opId: OpId.make("op-f") }),
    ])
    expect(waiveRefusals(facts([waivedOn("op-w", treeA)]))).toEqual([
      new AlreadyWaived({ opId: OpId.make("op-w") }),
    ])
  })

  it("lets a waiver follow a NotRun or another tree's check", () => {
    expect(waiveRefusals(facts([notRun, passedOnB]))).toEqual([])
    const unconfigured = { ...facts([]), configured: false }
    expect(waiveRefusals(unconfigured)).toEqual([new ChecksNotConfigured()])
  })
})
