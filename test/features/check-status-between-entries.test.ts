// A check between entries (correction F4 of review mxe4ebka-qkut4m): the
// last started entry's `CheckCommandRecorded` is in the log and its group
// has exited, while the launcher lives on before the next entry starts or
// before `CheckEnded`. Status shows the check in progress with no command
// running. Counterexample: the recorded entry shown as the command running.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import { sessionChecksOf } from "../../src/features/check-status.ts"
import {
  holderOf,
  intendedOn,
  launcherOf,
  passedEntry,
  recordOf,
  row,
  treeA,
} from "./check-record-fixtures.ts"

/** A check of `treeA` whose command, entry 1, was recorded; no end. */
const between = recordOf(intendedOn("op-b", treeA), {
  launcher: launcherOf("op-b"),
  started: holderOf("op-b", 1),
  entries: [passedEntry("op-b")],
})

/** The listing with the launcher alive and the holder's group gone. */
const launcherAlive = Result.succeed([row(600, 600, 990)])

describe("a check between entries (correction F4)", () => {
  it("is in progress with no command running", () => {
    const shown = sessionChecksOf(
      [between],
      Option.some(treeA),
      launcherAlive,
      [between],
    )
    expect(shown).toEqual({
      inProgress: Option.some({
        opId: OpId.make("op-b"),
        tree: treeA,
        holderPid: Option.some(700),
        command: Option.none(),
      }),
      latest: Option.none(),
      satisfied: Option.none(),
      listingFailed: Option.none(),
    })
  })
})
