// `overruleText` quotes the finding, and `awaitsClose` and `awaitsReReview`
// follow the awaited review, not an earlier one with the same finding.
import { describe, it, expect } from "@effect/vitest"
import { overruleText } from "../../src/features/rulings.ts"
import { opId } from "./session-fixtures.ts"
import { finding, overruled, recorded } from "./rulings-fixtures.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  awaitsClose,
  awaitsReReview,
} from "../../src/features/session-phases.ts"
import { reviewClean, changesAsked, implemented } from "./command-fixtures.ts"
import { bothOverruled, reReviewed, twoFindings } from "./rulings-logs.ts"

describe("overruleText", () => {
  it(
    "quotes the finding's id, its review, the note and the finding's " +
      "summary exactly",
    () => {
      expect(overruleText(opId(2), finding("F1"), "It is intended.")).toBe(
        "Finding F1 of review op-2 is overruled: It is intended. (the " +
          "finding: The summary of F1.)",
      )
    },
  )
})

describe("awaitsClose and awaitsReReview", () => {
  const stateOf = (log: ReadonlyArray<ProjectEvent>) => foldSession(log).state

  it(
    "awaitsClose holds after a clean review and after every finding is " +
      "overruled, not after one",
    () => {
      expect(awaitsClose(stateOf(reviewClean))).toBe(true)
      expect(awaitsClose(stateOf(bothOverruled))).toBe(true)
      expect(
        awaitsClose(stateOf([...twoFindings, ...overruled(2, "F1", 1)])),
      ).toBe(false)
      expect(awaitsClose(stateOf(twoFindings))).toBe(false)
      expect(awaitsClose(stateOf(changesAsked))).toBe(false)
      expect(awaitsClose(stateOf(implemented))).toBe(false)
    },
  )

  it(
    "awaitsReReview holds after one overrule of a review that asked for " +
      "changes, and not before",
    () => {
      expect(
        awaitsReReview(stateOf([...twoFindings, ...overruled(2, "F1", 1)])),
      ).toBe(true)
      expect(awaitsReReview(stateOf(twoFindings))).toBe(false)
      expect(awaitsReReview(stateOf([...reviewClean, recorded(2, [])]))).toBe(
        false,
      )
      expect(awaitsReReview(stateOf(implemented))).toBe(false)
    },
  )

  it(
    "follow the awaited review, not an earlier one with the same finding " +
      "ids",
    () => {
      expect(awaitsClose(stateOf(reReviewed))).toBe(false)
      expect(awaitsReReview(stateOf(reReviewed))).toBe(false)
      expect(
        awaitsClose(stateOf([...reReviewed, ...overruled(3, "F1", 3)])),
      ).toBe(true)
    },
  )
})
