// After a back-up to an earlier review R1, the next correction,
// `overrule` and `close --unconverged` are decided on R1, not on a later
// review, and rulings made after R1 stay in force.
// Split from back-up-repository.test.ts; its full header is in
// back-up-repository-restore.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { HandoffApproved, ReviewChecked } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { correct } from "../../src/program/correct.ts"
import { findingsCopyPath } from "../../src/program/findings-file.ts"
import { addRuling, overrule } from "../../src/program/rulings.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  afterFindings,
  corrected,
  correctedFrom,
  draftPathOf,
  findingsFileOf,
  ownerFindings,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refusedFor } from "./session-steps.ts"
import {
  implementedGreeting,
  correctedGreeting,
  backedUpTo,
  launchedAt,
  toAttemptOf,
  keptOf,
  sessionNow,
  writeGreeting,
  briefOf,
  eventsAfter,
} from "./back-up-repository-fixtures.ts"

/**
 * The ruling the owner adds after review R1, which every later brief carries.
 */
const laterRuling = "End every greeting with a period."

/**
 * The owner's reason for overruling R2's finding F2, which the overrule's
 * ruling quotes.
 */
const laterOverruleNote = "Only R2 asked for this, and it is out of scope."

/**
 * The line the owner adds to R1's findings for the correction after the
 * back-up, so its bytes, and the copy published for them, differ from the
 * first correction's (owner finding F4 of the correction).
 */
const laterFindingsNote = "\nOwner: keep the greeting on one line.\n"

const decidedOnTheTarget = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const draftPath = yield* draftPathOf(harness)
    const firstDraft = readFileSync(draftPath, "utf8")
    yield* corrected(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    expect(readFileSync(draftPath, "utf8")).not.toBe(firstDraft)
    expect(readFileSync(draftPath, "utf8")).toContain("F2")
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    const secondReview = yield* launchedAt(harness, Roles.Reviewer, 1)
    yield* addRuling(harness.context, {
      text: laterRuling,
      supersedes: Option.none(),
    })
    const laterOverrule = yield* overrule(harness.context, {
      findingId: "F2",
      note: laterOverruleNote,
      reviewOpId: Option.none(),
    })
    expect(laterOverrule).toMatchObject({
      reviewOpId: secondReview.opId,
      findingId: "F2",
    })
    yield* backedUpTo(harness, toAttemptOf(firstReview))
    expect(readFileSync(draftPath, "utf8")).toBe(firstDraft)
    expect(readFileSync(draftPath, "utf8")).not.toContain("F2")
    const reviewedTree = (yield* keptOf(
      harness,
      "start",
      Option.some(firstReview.opId),
    )).tree
    const afterBackUp = yield* sessionNow(harness)
    expect(afterBackUp).toMatchObject({
      reviewedTree: Option.some(reviewedTree),
      corrections: 0,
    })
    expect(afterBackUp.overrules).toContainEqual({
      reviewOpId: secondReview.opId,
      findingId: "F2",
      rulingId: laterOverrule.rulingId,
    })
    yield* refusedFor(
      harness,
      overrule(harness.context, {
        findingId: "F2",
        note: "R1 never said it.",
        reviewOpId: Option.none(),
      }),
      ["FindingNotRecorded"],
    )
    const overruled = yield* overrule(harness.context, {
      findingId: "F1",
      note: "A name is not required.",
      reviewOpId: Option.none(),
    })
    expect(overruled).toMatchObject({
      reviewOpId: firstReview.opId,
      findingId: "F1",
    })
    writeGreeting(harness, correctedGreeting)
    const findingsFile = yield* ownerFindings(harness)
    yield* refusedFor(
      harness,
      correct(harness.context, { findingsFile, waive: false, attest: true }),
      ["TreeChanged", "Drift"],
    )
    writeGreeting(harness, implementedGreeting)
    const before = Arr.length(yield* eventsOf(harness))
    const laterFindings = `${firstDraft}${laterFindingsNote}`
    writeFileSync(findingsFileOf(harness), laterFindings)
    yield* correctedFrom(harness, findingsFileOf(harness))
    const batch = eventsAfter(yield* eventsOf(harness), before)
    const checked = yield* Effect.fromOption(
      Arr.findFirst(batch, Schema.is(ReviewChecked)),
    )
    expect(checked).toMatchObject({
      reviewOpId: firstReview.opId,
      reviewedTree,
    })
    const handoff = yield* Effect.fromOption(
      Arr.findFirst(batch, Schema.is(HandoffApproved)),
    )
    expect(handoff).toMatchObject({
      fromOpId: firstReview.opId,
      toRole: Roles.Corrector,
      tree: reviewedTree,
    })
    const sha256 = yield* Effect.fromOption(handoff.findingsSha256)
    const sessionId = yield* sessionIdOf(harness)
    const { stateDir } = harness.context.settings
    expect(
      readFileSync(
        findingsCopyPath(stateDir, sessionId, firstReview.opId, sha256),
        "utf8",
      ),
    ).toBe(laterFindings)
    expect(
      existsSync(
        findingsCopyPath(stateDir, sessionId, secondReview.opId, sha256),
      ),
    ).toBe(false)
    expect(secondReview.opId).not.toBe(firstReview.opId)
    const brief = yield* briefOf(
      harness,
      yield* launchedAt(harness, Roles.Corrector, 1),
    )
    expect(brief).toContain(laterRuling)
    expect(brief).toContain(laterOverruleNote)
  })

describe("back-up over a real repository", () => {
  it.effect(
    "to R1 past a later R2 on another tree: the next correction, overrule " +
      "and the rulings are decided on R1",
    () => withHarness({ repository: true }, decidedOnTheTarget),
    repositoryHarnessMillis,
  )
})
