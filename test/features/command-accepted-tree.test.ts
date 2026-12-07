// The accepted-set rule in the command matrix (dogfood-25 owner ruling 1):
// `correct` and `close --finished` judge the observed snapshot against the
// accepted set, not the reviewed tree alone, and `onCurrentTree` still
// judges drift apart. A change logged after the review accepts its tree; a
// hand-built change from a tree outside the set refuses `TreeChanged`
// alone (C6); an accepted tree that is not current refuses `Drift` alone.
// Guards: after a usable correction, close is refused for its state; a
// correction's end tree outside the set refuses `TreeChanged`.
import { describe, expect, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { Correct } from "../../src/domain/session.ts"
import {
  Drift,
  TreeChanged,
  WrongState,
} from "../../src/features/command-rules.ts"
import {
  changesAsked,
  corrected,
  decide,
  good,
  ok,
  refusals,
  reviewClean,
} from "./command-fixtures.ts"
import { closeFinished } from "./command-rulings-fixtures.ts"
import { observed } from "./command-snapshot-fixtures.ts"
import { changeRecorded } from "./line-changes.ts"
import { endTree } from "./line-requests.ts"
import { treeA, treeB } from "./session-fixtures.ts"

/** A tree no fixture uses. */
const treeC = Revision.make("7".repeat(40))

/** The checks with the snapshot on `tree`. */
const on = (tree: Revision) => ({ ...good, snapshot: observed(tree) })

/** The tags of `command`'s refusals after `log` with the snapshot on `tree`. */
const tagsOf = (
  command: Parameters<typeof refusals>[0],
  log: Parameters<typeof refusals>[1],
  tree: Revision,
) =>
  refusals(command, log, on(tree)).map((reason) =>
    Schema.is(TreeChanged)(reason)
      ? "TreeChanged"
      : Schema.is(Drift)(reason)
        ? "Drift"
        : Schema.is(WrongState)(reason)
          ? "WrongState"
          : "other",
  )

describe("the accepted set in the matrix (dogfood-25)", () => {
  it("lets correct and close run on a change logged after the review", () => {
    const change = changeRecorded(1, treeA, treeB)
    const correcting = [...changesAsked, change]
    expect(decide(new Correct(), correcting, on(treeB))).toEqual(ok)
    const closing = [...reviewClean, change]
    expect(decide(closeFinished, closing, on(treeB))).toEqual(ok)
  })

  it("refuses TreeChanged alone off a change from outside the set (C6)", () => {
    const log = [...changesAsked, changeRecorded(1, treeC, treeB)]
    expect(refusals(new Correct(), log, on(treeB))).toEqual([
      new TreeChanged({ reviewed: Option.some(treeA), current: treeB }),
    ])
    const closing = [...reviewClean, changeRecorded(1, treeC, treeB)]
    expect(tagsOf(closeFinished, closing, treeB)).toEqual(["TreeChanged"])
  })

  it("guard: refuses Drift alone on an accepted tree not current", () => {
    const log = [...changesAsked, changeRecorded(1, treeA, treeB)]
    expect(tagsOf(new Correct(), log, treeA)).toEqual(["Drift"])
  })

  it("guard: close after a usable correction is refused for its state", () => {
    expect(tagsOf(closeFinished, corrected, endTree(3))).toContain("WrongState")
  })

  it("guard: a correction's end tree outside the set is TreeChanged", () => {
    expect(tagsOf(new Correct(), changesAsked, endTree(3))).toContain(
      "TreeChanged",
    )
  })
})
