// Dogfood-37 ruling 6: the earlier section counts toward the brief's byte
// limit as text, and the fitter still chooses pointers only among the
// window's patches. Three window patches fit without the section; an
// earlier section of multibyte paths makes exactly one pointer necessary:
// the largest window patch becomes the pointer, the smaller stay inline,
// the section is intact. A section that crosses the limit with every
// window patch a pointer fails with the brief's size, for Program's
// `BriefTooLarge`. Counterexamples: the section truncated or dropped; a
// character count in place of bytes (the brief here is under the limit
// in characters). New behavior. The base run needs a stub of
// src/format/brief-earlier.ts, `reviewEarlierSection` returning []
// (correction F5); with it each case reaches its first sizing assertion,
// that an earlier path adds bytes, and fails there.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Record, Result, String as Str } from "effect"
import { TextEncoder } from "node:util"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import type { EarlierChange } from "../../src/domain/earlier-changes.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { maxBriefBytes } from "../../src/domain/task-review.ts"
import { reviewBrief } from "../../src/format/brief.ts"
import { briefBytes, fittedBrief } from "../../src/format/brief-budget.ts"
import type { ReviewChanges } from "../../src/format/brief-changes.ts"
import { reviewEarlierSection } from "../../src/format/brief-earlier.ts"
import { filledSlots, pointerLine } from "../../src/format/brief-patch.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { hash, sessionId } from "../features/session-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

/** Change `name`, writing `paths`, all added. */
const change = (name: string, paths: ReadonlyArray<string>) =>
  new ChangeRecorded({
    sessionId,
    opId: OpId.make(`op-${name}`),
    by: ChangeAuthors.Owner,
    note: `Hand edit ${name}.`,
    from: Revision.make("9".repeat(40)),
    to: tree,
    paths: Arr.map(paths, (path) => ({
      path,
      status: PathChangeStatuses.Added,
    })),
    patchFile: `/state/s-1.op-${name}.change.patch`,
    patchDigest: hash,
  })

/** A patch of `count` lines of 81 bytes, each `+` and `letter`s. */
const patchOf = (letter: string, count: number) =>
  new TextEncoder().encode(`+${letter.repeat(79)}\n`.repeat(count))

const large = change("large", ["l.txt"])
const medium = change("medium", ["m.txt"])
const small = change("small", ["s.txt"])

/** Three window patches under the inline cap, largest first by size. */
const window: ReviewChanges = {
  changes: [
    { change: medium, patch: patchOf("b", 380) },
    { change: large, patch: patchOf("a", 395) },
    { change: small, patch: patchOf("c", 370) },
  ],
  utf8: strictUtf8,
  inTree: [],
  inStart: [],
}

/** Path `index` of the earlier change: 24 bytes of UTF-8, 13 characters. */
const multibytePath = (index: number) =>
  `資料/説明書-${String(index).padStart(4, "0")}.md`

/** One earlier change writing `count` multibyte paths, all the same. */
const earlierWith = (count: number): ReadonlyArray<EarlierChange> => {
  const earlier = change(
    "earlier",
    Arr.makeBy(count, (index) => multibytePath(index)),
  )
  return [
    {
      change: earlier,
      paths: Arr.map(earlier.paths, (changed) => ({
        changed,
        treeHasIt: true,
      })),
    },
  ]
}

/** The review brief renderer with `count` earlier paths. */
const renderWith = (count: number) => (logged: ReviewChanges) =>
  reviewBrief({
    ...reviewInput,
    loggedChanges: logged,
    earlierChanges: earlierWith(count),
  })

/** The brief's bytes with every window patch inline, `count` paths. */
const inlineBytes = (count: number) => briefBytes(renderWith(count)(window))

/**
 * The brief's bytes with every window patch a pointer, `count` paths: the
 * brief rendered with a placeholder for each window patch, each holding
 * its pointer, as the fitter's last step would fill it.
 */
const allPointerBytes = (count: number) => {
  const changes = Arr.map(window.changes, (shown) => shown.change)
  const slotted = renderWith(count)({
    ...window,
    slots: Arr.map(changes, (each) => each.opId),
  })
  return briefBytes(
    filledSlots(
      slotted,
      Record.fromEntries(
        Arr.map(changes, (each) => [each.opId, pointerLine(each)] as const),
      ),
    ),
  )
}

/**
 * The fewest earlier paths that take a brief of `bytesOf` past the limit.
 * Asserts first that each path adds bytes, so a renderer that leaves the
 * section out (the base) fails here instead of sizing an endless list.
 */
const pathsPastLimitOf = (bytesOf: (count: number) => number) => {
  const one = bytesOf(1)
  const perPath = bytesOf(2) - one
  expect(perPath).toBeGreaterThan(0)
  return Math.floor((maxBriefBytes - one) / perPath) + 2
}

/** The fewest earlier paths that take the all-inline brief past the limit. */
const pathsPastLimit = () => pathsPastLimitOf(inlineBytes)

describe("the earlier section in the byte budget (dogfood-37 ruling 6)", () => {
  it("makes exactly the largest window patch a pointer", () => {
    const alone = reviewBrief({ ...reviewInput, loggedChanges: window })
    expect(briefBytes(alone)).toBeLessThanOrEqual(maxBriefBytes)
    const count = pathsPastLimit()
    expect(inlineBytes(count - 1)).toBeLessThanOrEqual(maxBriefBytes)
    const unfitted = renderWith(count)(window)
    expect(briefBytes(unfitted)).toBeGreaterThan(maxBriefBytes)
    expect(Arr.length(Arr.fromIterable(unfitted))).toBeLessThanOrEqual(
      maxBriefBytes,
    )
    const brief = Result.getOrElse(
      fittedBrief(window, renderWith(count)),
      () => "",
    )
    expect(briefBytes(brief)).toBeLessThanOrEqual(maxBriefBytes)
    expect(
      Arr.map([large, medium, small], (each) =>
        Str.includes(pointerLine(each))(brief),
      ),
    ).toEqual([true, false, false])
    expect(
      Arr.map(["a", "b", "c"], (letter) =>
        Str.includes(`\`\`\`diff\n+${letter.repeat(79)}\n`)(brief),
      ),
    ).toEqual([false, true, true])
    const section = Option.getOrElse(
      Arr.head(reviewEarlierSection(earlierWith(count))),
      () => "no section",
    )
    expect(brief).toContain(`${section}\n\n## Handoff from the previous step`)
  })

  it("fails with its size when every window pointer does not fit", () => {
    const count = pathsPastLimitOf(allPointerBytes)
    expect(allPointerBytes(count - 1)).toBeLessThanOrEqual(maxBriefBytes)
    expect(allPointerBytes(count)).toBeGreaterThan(maxBriefBytes)
    const failure = Result.getFailure(fittedBrief(window, renderWith(count)))
    expect(Option.exists(failure, (bytes) => bytes > maxBriefBytes)).toBe(true)
  })
})
