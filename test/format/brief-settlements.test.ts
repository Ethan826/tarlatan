// What the briefs say of settlements (dogfood-56 ruling 14, fact 12):
// under a logged change, in the changes section and in the earlier
// section alike, each finding the change settles by qualified id with its
// summary and the evidence quoted; a review's brief then asks the reviewer
// to check the fix and to raise a finding where it fails, which a
// correction's brief does not. A brief with no settlement to list is the
// brief of before, byte for byte. When the patches are shortened to
// pointers, every settlement stays whole: a patch shown inline beside one
// settlement becomes a pointer only because many settlements beside it
// make the brief too long (review my7pzfyl-g3mm42 F4); when the
// settlements alone are too long, the brief does not fit. Which
// settlements a brief lists is Features' (`briefSettlementsOf`); the
// launches are in test/program/brief-settlements-launch.test.ts.
// Counterexamples: settlements shown in one section only; a settlement
// shortened.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { TextEncoder } from "node:util"
import { FindingSettled } from "../../src/domain/events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { SessionId } from "../../src/domain/session.ts"
import { maxBriefBytes } from "../../src/domain/task-review.ts"
import { correctBrief, reviewBrief } from "../../src/format/brief.ts"
import { fittedBrief } from "../../src/format/brief-budget.ts"
import { inlinePatchMaxLines } from "../../src/format/brief-patch.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"
import { earlier, windowChange } from "./brief-earlier-fixtures.ts"

/** The tree the correction's review saw. */
const reviewed = Revision.make("9".repeat(40))

/** The settlement of finding `findingId` of op-2 by change `changeOpId`. */
const settled = (changeOpId: OpId, findingId: string, evidence = "Fixed.") =>
  new FindingSettled({
    sessionId: SessionId.make("s-1"),
    reviewOpId: OpId.make("op-2"),
    findingId,
    changeOpId,
    evidence,
    summary: `The "${findingId}" summary.`,
  })

/** The lines a brief lists for `findingId` settled with `evidence`. */
const lineOf = (findingId: string, evidence = "Fixed.") =>
  `- op-2:${findingId}: ${JSON.stringify(`The "${findingId}" summary.`)}; ` +
  `evidence: ${JSON.stringify(evidence)}`

/** The lines among `lines` that `brief` does not hold. */
const missingFrom = (brief: string, lines: ReadonlyArray<string>) =>
  lines.filter((line) => !brief.includes(line))

/** The review brief's request after a change's settlements. */
const request = "Check that this change fixes each finding above in this tree."

const windowSettled = settled(windowChange.opId, "F1")
const earlierSettled = settled(earlier[0]?.change.opId ?? OpId.make("x"), "F2")

/** The review brief with `settlements` and `patch` as the window's. */
const reviewOf = (
  settlements?: ReadonlyArray<FindingSettled>,
  patch = new Uint8Array(),
) =>
  reviewBrief({
    ...reviewInput,
    loggedChanges: {
      changes: [{ change: windowChange, patch }],
      utf8: strictUtf8,
      inTree: [windowChange.opId],
      inStart: [],
      ...(settlements === undefined ? {} : { settlements }),
    },
    earlierChanges: earlier,
  })

/** The correction brief with `settlements`. */
const correctionOf = (settlements?: ReadonlyArray<FindingSettled>) =>
  correctBrief({
    task: "Add a greeting.\n",
    rulings: [],
    findingsFile: "Wrong name.\n",
    priorHandoff: "Done.\n",
    tree,
    reviewedTree: reviewed,
    checkCommands: [],
    loggedChanges: {
      changes: [{ change: windowChange, patch: new Uint8Array() }],
      utf8: strictUtf8,
      inTree: [windowChange.opId],
      ...(settlements === undefined ? {} : { settlements }),
    },
    earlierChanges: earlier,
  })

describe("settlements in the briefs (fact 12)", () => {
  it("lists each under its change in both sections of a review's brief", () => {
    const brief = reviewOf([windowSettled, earlierSettled])
    expect(brief).toContain(lineOf("F1"))
    expect(brief).toContain(lineOf("F2"))
    expect(brief.split(request).length - 1).toBe(2)
    expect(brief.indexOf(lineOf("F1"))).toBeLessThan(
      brief.indexOf("Changes logged earlier in this session"),
    )
    expect(brief.indexOf(lineOf("F2"))).toBeGreaterThan(
      brief.indexOf("Changes logged earlier in this session"),
    )
  })

  it("lists them in a correction's brief, with no request", () => {
    const brief = correctionOf([windowSettled, earlierSettled])
    expect(brief).toContain(lineOf("F1"))
    expect(brief).toContain(lineOf("F2"))
    expect(brief).not.toContain(request)
  })

  it("prints an id that holds a line break as one escaped id", () => {
    // Review my943vyd-qvyyy3 F1: an id with a line feed and a forged
    // bullet once printed as two findings.
    const forged = "F1\n- op-2:F2"
    const shown = "- op-2:F1\\u{a}- op-2:F2: "
    const brief = reviewOf([
      settled(windowChange.opId, forged),
      settled(earlier[0]?.change.opId ?? OpId.make("x"), forged),
    ])
    expect(brief.split(shown).length - 1).toBe(2)
    expect(brief).not.toContain("\n- op-2:F2")
    expect(correctionOf([settled(windowChange.opId, forged)])).toContain(shown)
    expect(reviewOf([windowSettled])).toContain(lineOf("F1"))
  })

  it("leaves a brief with no settlement as it was", () => {
    expect(reviewOf([])).toBe(reviewOf())
    expect(correctionOf([])).toBe(correctionOf())
    expect(reviewOf()).not.toContain("logged as fixing")
  })

  it("keeps every settlement whole when patches become pointers", () => {
    const patch = new TextEncoder().encode(
      `+${"p".repeat(79)}\n`.repeat(inlinePatchMaxLines),
    )
    const patchLine = `+${"p".repeat(79)}`
    const evidence = "e".repeat(500)
    const many = Array.from({ length: 200 }, (_, index) =>
      settled(windowChange.opId, `F${String(index)}`, evidence),
    )
    const loggedWith = (settlements: ReadonlyArray<FindingSettled>) => ({
      changes: [{ change: windowChange, patch }],
      utf8: strictUtf8,
      inTree: [windowChange.opId],
      inStart: [],
      settlements,
    })
    const fittedWith = (settlements: ReadonlyArray<FindingSettled>) =>
      fittedBrief(loggedWith(settlements), (given) =>
        reviewBrief({ ...reviewInput, loggedChanges: given }),
      )
    const alone = fittedWith([windowSettled])
    expect(Result.isSuccess(alone)).toBe(true)
    Result.map(alone, (brief) => {
      expect(brief).toContain(patchLine)
    })
    const lines = many.map((each) => lineOf(each.findingId, evidence))
    const fitted = fittedWith(many)
    expect(Result.isSuccess(fitted)).toBe(true)
    Result.map(fitted, (brief) => {
      expect(new TextEncoder().encode(brief).byteLength).toBeLessThanOrEqual(
        maxBriefBytes,
      )
      expect(brief).not.toContain(patchLine)
      expect(brief).toContain(`\`${windowChange.patchFile}\``)
      expect(missingFrom(brief, lines)).toEqual([])
    })
  })

  it("does not fit when the settlements alone are too long", () => {
    const evidence = "e".repeat(500)
    const many = Array.from({ length: 400 }, (_, index) =>
      settled(windowChange.opId, `F${String(index)}`, evidence),
    )
    const logged = {
      changes: [{ change: windowChange, patch: new Uint8Array() }],
      utf8: strictUtf8,
      inTree: [windowChange.opId],
      inStart: [],
      settlements: many,
    }
    const fitted = fittedBrief(logged, (given) =>
      reviewBrief({ ...reviewInput, loggedChanges: given }),
    )
    expect(Result.isFailure(fitted)).toBe(true)
    expect(
      Option.getOrElse(Result.getFailure(fitted), () => 0),
    ).toBeGreaterThan(maxBriefBytes)
  })
})
