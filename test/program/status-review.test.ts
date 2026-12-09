// What `status` shows of the reviewer (dogfood-9 owner rulings 1 and 9):
// for each review of the open session its rollout recorded, with the
// copy's path and digest checked like a report's files, missing with its
// reason, or not recorded; a copy edited after recording shows as not
// intact; no review, no rollout row; and the configured Codex pin beside
// the verified version.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  Finished,
  Intended,
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
} from "../../src/domain/events.ts"
import { GrantId, OpId, ThreadId } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { PinUnverified, PinVerified } from "../../src/domain/profiles.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { status } from "../../src/program/status.ts"
import {
  RolloutMissingOnRecord,
  RolloutNotRecorded,
  RolloutOnRecord,
} from "../../src/program/status-review.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { sessionIdOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { head, pins } from "./session-harness-constants.ts"
import { append, opened, tranche } from "./session-steps.ts"

/** A review attempt `n` of the open session, finished with a success. */
const reviewAttempt = (n: number) => [
  new Intended({
    opId: OpId.make(`op-r${String(n)}`),
    tranche,
    step: { role: Roles.Reviewer, round: 0 },
    baseRevision: head,
    grantId: GrantId.make(`g-r${String(n)}`),
    client: Clients.Codex,
    waiverId: Option.none(),
  }),
  new Finished({
    opId: OpId.make(`op-r${String(n)}`),
    outcome: new Success(),
    endedAt: 1,
  }),
]

const threadId = ThreadId.make("01a212e5-5268-75a3-a85b-dfc74e647ccd")

/**
 * Three reviews: one with its rollout recorded at `copy`, one recorded missing,
 * one with no rollout event.
 */
const threeReviews = (harness: Harness, copy: string) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const sessionId = yield* sessionIdOf(harness)
    writeFileSync(copy, '{"type":"session_meta"}\n')
    yield* append(harness, [
      ...reviewAttempt(1),
      new ReviewRolloutRecorded({
        sessionId,
        opId: OpId.make("op-r1"),
        threadId,
        sourcePath:
          `${harness.dir}/codex-home/codex/sessions/2026/11/29/` +
          `rollout-x-${threadId}.jsonl`,
        rolloutPath: copy,
        rolloutSha256: Sha256.make(sha256Of(readFileSync(copy))),
      }),
      ...reviewAttempt(2),
      new ReviewRolloutMissing({
        sessionId,
        opId: OpId.make("op-r2"),
        reason: "the review's stream started no thread",
      }),
      ...reviewAttempt(3),
    ])
  })

const showsEachKind = (harness: Harness) =>
  Effect.gen(function* () {
    const copy = `${harness.dir}/s.op-r1.rollout.jsonl`
    yield* threeReviews(harness, copy)
    const digest = Sha256.make(sha256Of(readFileSync(copy)))
    expect((yield* status(harness.status)).rollouts).toEqual([
      {
        opId: "op-r1",
        rollout: new RolloutOnRecord({
          rolloutPath: copy,
          rolloutSha256: digest,
          intact: true,
        }),
      },
      {
        opId: "op-r2",
        rollout: new RolloutMissingOnRecord({
          reason: "the review's stream started no thread",
        }),
      },
      { opId: "op-r3", rollout: new RolloutNotRecorded() },
    ])
  })

const editedCopyNotIntact = (harness: Harness) =>
  Effect.gen(function* () {
    const copy = `${harness.dir}/s.op-r1.rollout.jsonl`
    yield* threeReviews(harness, copy)
    writeFileSync(copy, '{"type":"session_meta","edited":true}\n')
    const [first] = (yield* status(harness.status)).rollouts
    expect(first?.rollout).toMatchObject({
      _tag: "RolloutOnRecord",
      rolloutPath: copy,
      intact: false,
    })
  })

const noReviewNoRows = (harness: Harness) =>
  Effect.gen(function* () {
    expect((yield* status(harness.status)).rollouts).toEqual([])
    yield* opened(harness)
    expect((yield* status(harness.status)).rollouts).toEqual([])
  })

const pinShown = (harness: Harness) =>
  Effect.gen(function* () {
    expect((yield* status(harness.status)).reviewProfile).toEqual({
      configured: "codex-cli 0.170.0",
      model: "gpt-6.2-sol",
      verified: "codex-cli 0.170.0",
      verifiedModel: "gpt-6.2-sol",
      matches: true,
      trust: new PinVerified(),
    })
    const mismatched = {
      ...harness.status,
      settings: {
        ...harness.status.settings,
        pins: { ...pins, [Clients.Codex]: "codex-cli 0.171.0" },
      },
    }
    expect((yield* status(mismatched)).reviewProfile).toEqual({
      configured: "codex-cli 0.171.0",
      model: "gpt-6.2-sol",
      verified: "codex-cli 0.170.0",
      verifiedModel: "gpt-6.2-sol",
      matches: false,
      trust: new PinUnverified(),
    })
  })

describe("status of the reviewer", () => {
  it.effect(
    "shows each review's rollout recorded, missing with its reason, or " +
      "not recorded",
    () => withHarness({}, showsEachKind),
  )
  it.effect("shows a rollout copy edited after recording as not intact", () =>
    withHarness({}, editedCopyNotIntact),
  )
  it.effect("shows no rollout row with no review or no session", () =>
    withHarness({}, noReviewNoRows),
  )
  it.effect(
    "shows the configured Codex pin beside the verified one, and a mismatch",
    () => withHarness({}, pinShown),
  )
})
