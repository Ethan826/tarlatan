// A lapsed settlement whose change `changesHeldBy` still holds (dogfood-56
// rulings 8 and 14, fact 12; review my95ox2f-f12lh8 F3), through
// `correct` over a disposable repository. From the reviewed tree A,
// change 1 makes D, change 2 returns to A, change 3 settles F1 from A to
// B, and change 4 goes from B back to D. D's last list, [change 1],
// becomes [change 1, change 4], so change 3 has lapsed, while
// `changesHeldBy` still finds it on the chain A, D, A, B, D. The
// correction brief lists change 3 with the remark on its tree that it has
// today, and no settlement under it. Counterexample: a settlement chosen
// by `changesHeldBy`, or a reviewer asked to check a change the tree does
// not include.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Roles } from "../../src/domain/roles.ts"
import { heldRemark } from "../../src/format/brief-changes-words.ts"
import { paragraphBreak } from "../../src/format/brief-layout.ts"
import {
  greeting,
  lastChangeOp,
  raised,
  settledBy,
  settlementLine,
} from "./brief-settlements-steps.ts"
import { changed } from "./change-steps.ts"
import {
  briefAt,
  correctionWindowHeading,
  sectionOf,
} from "./earlier-changes-steps.ts"
import { corrected } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { type Harness } from "./session-harness-types.ts"

const lapsedYetHeld = (harness: Harness) =>
  Effect.gen(function* () {
    const first = yield* raised(harness)
    greeting(harness, "Hello, Dee.\n")
    yield* changed(harness)
    greeting(harness, "Hello, world.\n")
    yield* changed(harness)
    greeting(harness, "Hello, Ada.\n")
    yield* settledBy(harness, first, ["F1"])
    const settling = yield* lastChangeOp(harness)
    greeting(harness, "Hello, Dee.\n")
    yield* changed(harness)
    yield* corrected(harness)
    const brief = yield* briefAt(harness, Roles.Corrector, 0)
    const window = sectionOf(brief, correctionWindowHeading)
    expect(window).toContain(
      `Change ${settling}, logged by coordinator: "Named Ada by hand."` +
        `${paragraphBreak}${heldRemark}${paragraphBreak}Paths:`,
    )
    expect(brief).not.toContain(settlementLine(first))
  })

describe("a lapsed settlement whose change changesHeldBy holds", () => {
  it.effect(
    "is in no brief, its change listed with its tree remark",
    () => withHarness({ repository: true }, lapsedYetHeld),
    repositoryHarnessMillis,
  )
})
