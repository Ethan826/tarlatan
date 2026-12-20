import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { readFileSync } from "node:fs"
import {
  incompleteReason,
  workIncompleteReason,
} from "../../src/format/review-incomplete.ts"

/** Messages with a marker word placeholder, shared by both scanners. */
const ignoredMarkers = [
  "```\nMARK incomplete: example\n```",
  "- ```text\n  MARK incomplete: example\n  ```",
  "    MARK incomplete: example",
  "> MARK incomplete: example",
  "> Example from the brief\nMARK incomplete: lazy quote",
  "MARK incomplete:   ",
]

describe("the shared CommonMark marker scan (dogfood-45)", () => {
  it("both marker readers call the same scanner with their marker word", () => {
    const source = readFileSync(
      `${import.meta.dirname}/../../src/format/review-incomplete.ts`,
      "utf8",
    )
    expect(source).toMatch(/scanIncomplete\(message, "Review"\)/)
    expect(source).toMatch(/scanIncomplete\(message, "Work"\)/)
  })
  for (const example of ignoredMarkers) {
    it(`ignores ${JSON.stringify(example)}`, () => {
      const work = example.replace("MARK", "Work")
      const review = example.replace("MARK", "Review")
      expect(workIncompleteReason(work)).toEqual(Option.none())
      expect(incompleteReason(review)).toEqual(Option.none())
      expect(workIncompleteReason(work.replaceAll("\n", "\r\n"))).toEqual(
        Option.none(),
      )
      expect(incompleteReason(review.replaceAll("\n", "\r\n"))).toEqual(
        Option.none(),
      )
    })
  }
  it("reads the last eligible reason with LF or CRLF", () => {
    for (const end of ["\n", "\r\n"]) {
      const message = [
        "MARK incomplete: first",
        "",
        "MARK incomplete: last",
        "",
        "> MARK incomplete: quoted",
      ].join(end)
      expect(workIncompleteReason(message.replaceAll("MARK", "Work"))).toEqual(
        Option.some("last"),
      )
      expect(incompleteReason(message.replaceAll("MARK", "Review"))).toEqual(
        Option.some("last"),
      )
    }
  })
})
