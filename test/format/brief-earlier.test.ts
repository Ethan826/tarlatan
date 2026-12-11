// Dogfood-37 ruling 4, exact text: the section "Changes logged earlier in
// this session" in the review and correction briefs. Two earlier changes,
// separated as the changes section separates its changes; a note and a
// path that need the existing quoting; each introduction; the pointer,
// never an inline patch, for a change whose patch is one line of UTF-8;
// the section after the existing changes section, or where it would stand
// when it is absent, for both roles, and in a review with checks before
// the checks section, with and without window changes (correction F6); no
// section with none. Counterexamples: an inline patch; the existing
// heading or remarks reused; a section with no change; wrong placement
// when the existing section is absent; the section below the checks. New
// behavior; no base stub (Format only).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, String as Str } from "effect"
import type { EarlierChange } from "../../src/domain/earlier-changes.ts"
import {
  absent,
  correctionSection,
  correctionWith,
  earlier,
  reviewSection,
  reviewWith,
  standingCheck,
  windowChange,
} from "./brief-earlier-fixtures.ts"

/** The heading the section follows in every brief here. */
const handoffHeading = "## Handoff from the previous step"

/** The section's heading. */
const earlierHeading = "## Changes logged earlier in this session"

/** The brief's section headings, in order. */
const headings = (brief: string) =>
  Arr.filter(Str.split(brief, "\n"), Str.startsWith("## "))

/**
 * The earlier changes section as `brief` renders it: from its heading up
 * to the next heading; empty when `brief` has none.
 */
const renderedEarlier = (brief: string) => {
  const at = brief.indexOf(earlierHeading)
  if (at < 0) return ""
  const next = brief.indexOf("\n## ", at + earlierHeading.length)
  return next < 0 ? brief.slice(at) : brief.slice(at, next)
}

/** The checks section's heading. */
const checksHeading = "## Checks on this tree"

/**
 * The headings `brief` would have with `inserted` placed just before the
 * heading `before` (the handoff's by default), taken from `without`, the
 * same brief with neither.
 */
const headingsWith = (
  without: string,
  inserted: ReadonlyArray<string>,
  before = handoffHeading,
) => {
  const all = headings(without)
  const at = all.indexOf(before)
  return [...Arr.take(all, at), ...inserted, ...Arr.drop(all, at)]
}

describe("the earlier changes section (dogfood-37 ruling 4)", () => {
  it("review: exact text after the existing section", () => {
    const brief = reviewWith(true)
    expect(brief).toContain(`${reviewSection}\n\n${handoffHeading}`)
    expect(headings(brief)).toEqual(
      headingsWith(reviewWith(false, absent), [
        "## Logged changes since the last review",
        earlierHeading,
      ]),
    )
  })

  it("correction: exact text after the existing section", () => {
    const brief = correctionWith(true)
    expect(brief).toContain(`${correctionSection}\n\n${handoffHeading}`)
    expect(headings(brief)).toEqual(
      headingsWith(correctionWith(false, absent), [
        "## Changes logged since the review",
        earlierHeading,
      ]),
    )
  })

  it("review without the existing section: where it would stand", () => {
    const brief = reviewWith(false)
    expect(brief).toContain(`${reviewSection}\n\n${handoffHeading}`)
    expect(headings(brief)).toEqual(
      headingsWith(reviewWith(false, absent), [earlierHeading]),
    )
  })

  it("review with checks: before them, with or without the window", () => {
    const withWindow = reviewWith(true, Option.some(earlier), standingCheck)
    expect(withWindow).toContain(`${reviewSection}\n\n${checksHeading}`)
    expect(headings(withWindow)).toEqual(
      headingsWith(
        reviewWith(false, absent, standingCheck),
        ["## Logged changes since the last review", earlierHeading],
        checksHeading,
      ),
    )
    const alone = reviewWith(false, Option.some(earlier), standingCheck)
    expect(alone).toContain(`${reviewSection}\n\n${checksHeading}`)
    expect(headings(alone)).toEqual(
      headingsWith(
        reviewWith(false, absent, standingCheck),
        [earlierHeading],
        checksHeading,
      ),
    )
    expect(headings(alone)).toContain(checksHeading)
  })

  it("correction without the existing section: where it would stand", () => {
    const brief = correctionWith(false)
    expect(brief).toContain(`${correctionSection}\n\n${handoffHeading}`)
    expect(headings(brief)).toEqual(
      headingsWith(correctionWith(false, absent), [earlierHeading]),
    )
  })

  it("never shows an earlier change's patch inline, only the pointer", () => {
    const sameChange: ReadonlyArray<EarlierChange> = [
      { change: windowChange, paths: [] },
    ]
    const pointer =
      "Paths:\n\nPatch in the session record: `/state/s-1.op-w1.change.patch`"
    const briefs = [
      reviewWith(false, Option.some(sameChange)),
      correctionWith(false, Option.some(sameChange)),
    ]
    expect(Arr.map(briefs, Str.includes(pointer))).toEqual([true, true])
    expect(Arr.map(briefs, Str.includes("+ naïve"))).toEqual([false, false])
    expect(reviewWith(true, absent)).toContain("```diff\n+ naïve\n```")
  })

  it("uses neither the existing heading nor its remarks", () => {
    const reused = [
      "since the last review",
      "holds this change",
      "on no chain",
      "Keep it.",
    ]
    const sections = Arr.map(
      [reviewWith(true), correctionWith(true)],
      renderedEarlier,
    )
    expect(Arr.map(sections, Str.startsWith(earlierHeading))).toEqual([
      true,
      true,
    ])
    for (const section of sections)
      expect(
        Arr.filter(reused, (words) => Str.includes(words)(section)),
      ).toEqual([])
  })

  it("is absent, and the brief unchanged, with no earlier change", () => {
    const none = Option.some<ReadonlyArray<EarlierChange>>([])
    const pairs = Arr.flatMap([true, false], (withWindow) => [
      [reviewWith(withWindow, none), reviewWith(withWindow, absent)],
      [correctionWith(withWindow, none), correctionWith(withWindow, absent)],
    ])
    for (const [given, without] of pairs) {
      expect(given).toBe(without)
      expect(given).not.toContain(earlierHeading)
    }
  })
})
