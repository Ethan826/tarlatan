// The open session's checks as `status` shows them (dogfood-26 ruling 8):
// in progress while running, naming the holder and the entry; the latest
// on the current tree, a `NotRun` after a `Passed` included, with the
// `Passed` still satisfying; a check with no end that nothing lists reads
// as interrupted; a waiver; nothing for another tree, so the latest check
// of any tree is never shown; and the listing's failure when it matters.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result } from "effect"
import {
  CheckNotRunReasons,
  Exited,
  NotRun,
  Passed,
} from "../../src/domain/check-endings.ts"
import { ShownCheck, ShownWaiver } from "../../src/domain/check-status.ts"
import { OpId, type Revision } from "../../src/domain/ids.ts"
import {
  type CheckItem,
  type CheckRecord,
  isWaiver,
} from "../../src/features/check-record.ts"
import {
  type GroupListing,
  sessionChecksOf,
} from "../../src/features/check-status.ts"
import {
  endOf,
  holderOf,
  intendedOn,
  launcherOf,
  passedEntry,
  recordOf,
  row,
  treeA,
  treeB,
  waivedOn,
} from "./check-record-fixtures.ts"

/** A check of `treeA` that passed, its command's entry recorded. */
const passed = recordOf(intendedOn("op-p", treeA), {
  entries: [passedEntry("op-p")],
  ended: endOf("op-p", new Passed()),
})

/** A check of `treeA` with no end, its command running under pid 700. */
const live = recordOf(intendedOn("op-l", treeA), {
  launcher: launcherOf("op-l"),
  started: holderOf("op-l", 1),
})

/** The listing with `live`'s holder group alive and its launcher gone. */
const groupAlive = Result.succeed([row(701, 700, 1002)])

/** A listing with nothing of any check. */
const nothingListed = Result.succeed([row(42, 42, 10)])

/**
 * The checks shown for `items`, the log holding no check but theirs
 * (correction F3 of review mxe0psfa-jmvtk3 added the log's checks).
 */
const shownFor = (
  items: ReadonlyArray<CheckItem>,
  tree: Option.Option<Revision>,
  listing: GroupListing,
) =>
  sessionChecksOf(
    items,
    tree,
    listing,
    Arr.filter(items, (item): item is CheckRecord => !isWaiver(item)),
  )

/** The passed check as shown. */
const passedShown = new ShownCheck({
  opId: OpId.make("op-p"),
  tree: treeA,
  outcome: new Passed(),
  entries: [
    {
      name: "test",
      argv: ["bun", "run", "test"],
      ending: new Exited({ code: 0 }),
      durationMs: 1500,
    },
  ],
})

/** The nothing shown when no check or waiver applies. */
const nothing = {
  inProgress: Option.none(),
  latest: Option.none(),
  satisfied: Option.none(),
  listingFailed: Option.none(),
}

/** `live` as shown once it reads as interrupted. */
const interruptedShown = new ShownCheck({
  opId: OpId.make("op-l"),
  tree: treeA,
  outcome: new NotRun({ reason: CheckNotRunReasons.Interrupted }),
  entries: [],
})

describe("the session's checks in status (dogfood-26 ruling 8)", () => {
  it("shows nothing with no check", () => {
    expect(shownFor([], Option.some(treeA), nothingListed)).toEqual(nothing)
  })

  it("shows a running check in progress, with no latest yet", () => {
    expect(shownFor([live], Option.some(treeA), groupAlive)).toEqual({
      ...nothing,
      inProgress: Option.some({
        opId: OpId.make("op-l"),
        tree: treeA,
        holderPid: Option.some(700),
        command: Option.some("test"),
      }),
    })
  })

  it("shows a NotRun after a Passed as latest, the Passed satisfying", () => {
    const items = [passed, live]
    expect(shownFor(items, Option.some(treeA), nothingListed)).toEqual({
      ...nothing,
      latest: Option.some(interruptedShown),
      satisfied: Option.some(passedShown),
    })
  })

  it("shows a later waiver as latest and satisfying", () => {
    const waived = waivedOn("op-w", treeA)
    const waiverShown = new ShownWaiver({
      opId: OpId.make("op-w"),
      tree: treeA,
      note: "the toolchain is down",
    })
    const shown = shownFor([passed, waived], Option.some(treeA), nothingListed)
    expect(shown.latest).toEqual(Option.some(waiverShown))
    expect(shown.satisfied).toEqual(Option.some(waiverShown))
  })

  it("shows nothing of another tree's checks", () => {
    const items = [passed, waivedOn("op-w", treeA)]
    expect(shownFor(items, Option.some(treeB), nothingListed)).toEqual(nothing)
    expect(shownFor(items, Option.none(), nothingListed)).toEqual(nothing)
  })

  it("names a failed listing only when a check has no end", () => {
    const failed = Result.fail("ps exited 1")
    expect(shownFor([passed], Option.some(treeA), failed)).toEqual({
      ...nothing,
      latest: Option.some(passedShown),
      satisfied: Option.some(passedShown),
    })
    expect(shownFor([live], Option.some(treeA), failed)).toEqual({
      ...nothing,
      listingFailed: Option.some("ps exited 1"),
    })
  })
})
