// A back-up to a review puts that review's findings draft back for the
// owner; when that write fails, the session stays held and the rerun
// writes it; at the limit, `correct` and `close --unconverged` are decided
// on the target.
// Split from back-up-repository.test.ts; its full header is in
// back-up-repository-restore.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String as Str } from "effect"
import { readFileSync } from "node:fs"
import {
  BackedUp,
  BackUpRequested,
  SessionClosed,
} from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import { correct } from "../../src/program/correct.ts"
import { overrule } from "../../src/program/rulings.ts"
import { closeSession } from "../../src/program/session.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  afterFindings,
  corrected,
  draftPathOf,
  editing,
  ownerFindings,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { failsWith, refusedFor } from "./session-steps.ts"
import {
  backedUpTo,
  launchedAt,
  toAttemptOf,
  keptOf,
  snapshotNow,
  sessionNow,
  eventsAfter,
} from "./back-up-repository-fixtures.ts"

/**
 * Whether `path` is a session's findings draft, the file a back-up to a review
 * publishes.
 */
const isFindingsDraft = Str.endsWith(".findings-draft.md")

/**
 * A back-up to review R1 past a later R2 whose draft write fails after the
 * tree is restored (owner finding F3 of the correction): the request stays
 * held with no result and R2's draft in place; the matching rerun appends
 * no request, publishes R1's draft and appends exactly one `BackedUp`. A
 * command that appended `BackedUp` before the draft, or a rerun that
 * skipped the draft, fails here.
 */
const draftFailureHolds = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const draftPath = yield* draftPathOf(harness)
    const firstDraft = readFileSync(draftPath, "utf8")
    yield* corrected(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    const secondDraft = readFileSync(draftPath, "utf8")
    expect(secondDraft).not.toBe(firstDraft)
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    const start = yield* keptOf(harness, "start", Option.some(firstReview.opId))
    harness.inject.publishFails = Option.some(isFindingsDraft)
    const exit = yield* Effect.exit(
      backedUpTo(harness, toAttemptOf(firstReview)),
    )
    failsWith(exit, Schema.is(StateFileFailed))
    expect(Option.isNone(harness.inject.publishFails)).toBe(true)
    expect(yield* snapshotNow(harness)).toBe(start.tree)
    expect(readFileSync(draftPath, "utf8")).toBe(secondDraft)
    const held = yield* eventsOf(harness)
    expect(Option.exists(Arr.last(held), Schema.is(BackUpRequested))).toBe(true)
    expect(Arr.filter(held, Schema.is(BackedUp))).toEqual([])
    expect(Option.isSome((yield* sessionNow(harness)).heldRestore)).toBe(true)
    const rerun = yield* backUp(harness.context, {
      target: toAttemptOf(firstReview),
      keepCount: false,
      note: "Once more.",
      attest: true,
    })
    expect(rerun).toMatchObject({
      _tag: "BackedUp",
      target: toAttemptOf(firstReview),
    })
    expect(readFileSync(draftPath, "utf8")).toBe(firstDraft)
    const after = yield* eventsOf(harness)
    expect(eventsAfter(after, Arr.length(held))).toEqual([rerun])
    expect(Arr.filter(after, Schema.is(BackUpRequested))).toHaveLength(1)
    expect(Arr.filter(after, Schema.is(BackedUp))).toHaveLength(1)
    const session = yield* sessionNow(harness)
    expect(Option.isNone(session.heldRestore)).toBe(true)
    expect(session.reviewedTree).toEqual(Option.some(start.tree))
  })

const unconvergedOnTheTarget = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* overrule(harness.context, {
      findingId: "F1",
      note: "Settled for R2.",
      reviewOpId: Option.none(),
    })
    yield* corrected(harness, editing("Hello, Grace.\n", "Named Grace."))
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    yield* backedUpTo(harness, toAttemptOf(firstReview), true)
    const state = foldSession(yield* eventsOf(harness)).state
    expect(state).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: firstReview.opId,
      session: { corrections: 2 },
    })
    const findingsFile = yield* ownerFindings(harness)
    yield* refusedFor(
      harness,
      correct(harness.context, { findingsFile, waive: false, attest: true }),
      ["CorrectionsExhausted"],
    )
    const closed = yield* closeSession(harness.context, {
      how: CloseKinds.Unconverged,
      note: "Out of rounds.",
    })
    expect(closed).toMatchObject({ how: CloseKinds.Unconverged })
    expect(closed).toBeInstanceOf(SessionClosed)
  })

describe("back-up over a real repository", () => {
  it.effect(
    "to R1 past R2 with a failed draft write stays held, and the rerun " +
      "publishes R1's draft and appends one BackedUp",
    () => withHarness({ repository: true }, draftFailureHolds),
    repositoryHarnessMillis,
  )
  it.effect(
    "to R1 at the limit past a later R2: correct and close --unconverged " +
      "are decided on R1",
    () => withHarness({ repository: true }, unconvergedOnTheTarget),
    repositoryHarnessMillis,
  )
})
