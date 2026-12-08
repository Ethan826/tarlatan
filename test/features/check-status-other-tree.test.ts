// A running check on another tree (correction F10): after an interrupted
// launch leaves a live group and the owner records a change, status shows
// the check in progress with the tree it checks, the old tree, and shows
// nothing of it as the current tree's latest or satisfying check.
// Counterexample: the old tree's check shown under the new current tree
// with no tree named.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import { sessionChecksOf } from "../../src/features/check-status.ts"
import {
  holderOf,
  intendedOn,
  launcherOf,
  recordOf,
  row,
  treeA,
  treeB,
} from "./check-record-fixtures.ts"

/** A check of `treeA` with no end, its command's group alive. */
const live = recordOf(intendedOn("op-l", treeA), {
  launcher: launcherOf("op-l"),
  started: holderOf("op-l", 1),
})

/** The listing with `live`'s holder group alive and its launcher gone. */
const groupAlive = Result.succeed([row(701, 700, 1002)])

describe("a running check on another tree (correction F10)", () => {
  it("names the tree it checks, not the current one", () => {
    const shown = sessionChecksOf([live], Option.some(treeB), groupAlive, [
      live,
    ])
    expect(shown).toEqual({
      inProgress: Option.some({
        opId: OpId.make("op-l"),
        tree: treeA,
        holderPid: Option.some(700),
        command: Option.some("test"),
      }),
      latest: Option.none(),
      satisfied: Option.none(),
      listingFailed: Option.none(),
    })
  })
})
