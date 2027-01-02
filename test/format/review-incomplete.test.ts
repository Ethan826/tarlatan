// The incomplete-review marker (dogfood-26 ruling 11): a line
// `Review incomplete: <reason>` outside any fence gives its reason, before
// an empty block or a valid non-empty one, and in a `>` quote too (since
// 0.3.19); inside a fenced block (backticks or tildes) it is no marker; a
// marker with a blank reason is none. Then the findings of such a message are
// malformed, so a stopped review never reads as `Success`.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { MalformedFindings } from "../../src/domain/findings.ts"
import { incompleteReason } from "../../src/format/review-incomplete.ts"
import { findingsOfMessage } from "../../src/program/review-findings.ts"
import {
  incompleteEmptyBlock,
  incompleteReason as reason,
  incompleteWithFindings,
  markerInFence,
  markerQuoted,
} from "../fixtures/clients/review-incomplete-messages.ts"

/** What the findings of a marked message are malformed for. */
const malformed = Option.some(
  Result.fail(
    new MalformedFindings({
      reason: `the reviewer marked the review incomplete: ${reason}`,
    }),
  ),
)

describe("the incomplete-review marker (dogfood-26 ruling 11)", () => {
  it("is read before an empty block and before a non-empty one", () => {
    expect(incompleteReason(incompleteEmptyBlock)).toEqual(Option.some(reason))
    expect(incompleteReason(incompleteWithFindings)).toEqual(
      Option.some(reason),
    )
  })

  it("is read inside a quote (0.3.19)", () => {
    expect(incompleteReason(markerQuoted)).toEqual(Option.some(reason))
  })

  it("is not read inside a fence", () => {
    expect(incompleteReason(markerInFence)).toEqual(Option.none())
    const tildes = "~~~\nReview incomplete: quoted\n~~~\n```json\n[]\n```\n"
    expect(incompleteReason(tildes)).toEqual(Option.none())
  })

  it("needs a reason that is not blank", () => {
    expect(incompleteReason("Review incomplete:   \n")).toEqual(Option.none())
    expect(incompleteReason("no marker here\n")).toEqual(Option.none())
  })

  it("makes a marked message's findings malformed, whatever its block", () => {
    expect(findingsOfMessage(Option.some(incompleteEmptyBlock))).toEqual(
      malformed,
    )
    expect(findingsOfMessage(Option.some(incompleteWithFindings))).toEqual(
      malformed,
    )
    expect(findingsOfMessage(Option.some(markerInFence))).toEqual(
      Option.some(Result.succeed([])),
    )
  })
})
