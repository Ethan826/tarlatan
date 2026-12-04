// Qualified finding ids through the Program (dogfood-14 owner rulings 6
// and 7), over a real repository with two reviews, each with its own F1:
// the findings draft names each finding by its review's op, after the
// review and again after a back-up past the later review; `status` shows
// the awaited review's findings with their qualified ids; `overrule` with
// the earlier review's op is refused with `ReviewNotAwaited` alone, so a
// qualifier that was parsed and then ignored fails here, and with the
// awaited review's op it overrules that review's finding.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { BackUpToAttempt, Intended } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { backUp } from "../../src/program/back-up.ts"
import { overrule } from "../../src/program/rulings.ts"
import { status } from "../../src/program/status.ts"
import {
  afterFindings,
  corrected,
  draftPathOf,
  eventsWhere,
  reviewed,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refusedFor } from "./session-steps.ts"

/** The reviews the log intends, in order. */
const reviewsOf = (harness: Harness) =>
  Effect.map(
    eventsWhere(harness, Schema.is(Intended)),
    Arr.filter((intent) => intent.step.role === Roles.Reviewer),
  )

const twoReviews = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const draftPath = yield* draftPathOf(harness)
    const firstOp = (yield* Effect.fromOption(
      Arr.get(yield* reviewsOf(harness), 0),
    )).opId
    expect(readFileSync(draftPath, "utf8")).toContain(
      `## ${firstOp}:F1 (major)`,
    )
    yield* corrected(harness)
    yield* reviewed(harness)
    const second = (yield* Effect.fromOption(
      Arr.get(yield* reviewsOf(harness), 1),
    )).opId
    expect(second).not.toBe(firstOp)
    expect(readFileSync(draftPath, "utf8")).toContain(`## ${second}:F1 (major)`)
    expect(readFileSync(draftPath, "utf8")).not.toContain(`${firstOp}:`)
    expect((yield* status(harness.status)).awaitedFindings).toEqual([
      { qualifiedId: `${second}:F1`, severity: "major", overruled: false },
    ])
    const note = "Not a defect."
    yield* refusedFor(
      harness,
      overrule(harness.context, {
        findingId: "F1",
        note,
        reviewOpId: Option.some(firstOp),
      }),
      ["ReviewNotAwaited"],
    )
    const overruled = yield* overrule(harness.context, {
      findingId: "F1",
      note,
      reviewOpId: Option.some(second),
    })
    expect(overruled).toMatchObject({ reviewOpId: second, findingId: "F1" })
    expect((yield* status(harness.status)).awaitedFindings).toEqual([
      { qualifiedId: `${second}:F1`, severity: "major", overruled: true },
    ])
    yield* backUp(harness.context, {
      target: new BackUpToAttempt({ opId: firstOp }),
      keepCount: false,
      note: "Back to the first review.",
      attest: true,
    })
    expect(readFileSync(draftPath, "utf8")).toContain(
      `## ${firstOp}:F1 (major)`,
    )
    expect(readFileSync(draftPath, "utf8")).not.toContain(`${second}:`)
    expect((yield* status(harness.status)).awaitedFindings).toEqual([
      { qualifiedId: `${firstOp}:F1`, severity: "major", overruled: false },
    ])
  })

describe("qualified finding ids over a real repository", () => {
  it.effect(
    "draft, status and overrule name each finding by its review",
    () => withHarness({ repository: true }, twoReviews),
    repositoryHarnessMillis,
  )
})
