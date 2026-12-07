// A Codex review cut off by its usage limit through Program (dogfood-25
// owner ruling 11): the review records `RateLimited` with no window,
// `status` names it in `rateLimited` with the `back-up` to the step before
// it, no quota hold is written, and that back-up runs, as for Claude's
// `RateLimited` (dogfood-13). `retry` does not change.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { HoldCreated, Intended, Waived } from "../../src/domain/events.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { RateLimited } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { status } from "../../src/program/status.ts"
import {
  codexThreadId,
  threadStartedLine,
} from "../fixtures/clients/codex-events.ts"
import * as findings from "../fixtures/clients/codex-review-findings.ts"
import {
  type ClientScript,
  exitedWith,
} from "../fixtures/clients/fake-client.ts"
import { afterImplement, eventsWhere, reviewed } from "./handoff-steps.ts"
import {
  backedUpTo,
  launchedAt,
  toAttemptOf,
} from "./back-up-repository-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { append } from "./session-steps.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** The usage-limit message of dogfood-23 review 6's stream. */
const limitMessage =
  "You’ve hit your usage limit. Upgrade to Pro or try again later."

/** A Codex review the usage limit cut off, its two failure events. */
const codexCutOff: ClientScript = {
  lines: [
    threadStartedLine(codexThreadId),
    '{"type":"turn.started"}',
    JSON.stringify({ type: "error", message: limitMessage }),
    JSON.stringify({ type: "turn.failed", error: { message: limitMessage } }),
  ],
  exit: exitedWith(1),
  lastMessage: findings.findingsReviewMessage,
  rollouts: [codexThreadId],
}

/** Codex's waiver, armed before the review as batch W would leave it. */
const codexWaiver = WaiverId.make("w-codex-usage-limit")

/**
 * The review enters with Codex's waiver armed, so admission grants with it
 * and writes no hold of its own (every Codex launch needs a waiver until
 * the Codex windows enter the default policy); the empty-hold assertions
 * then measure what the cutoff writes (finding F2 of review
 * mxdgizrc-u04zr5).
 */
const cutOffThenBackUp = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* append(harness, [
      new Waived({ provider: Clients.Codex, waiverId: codexWaiver }),
    ])
    const before = yield* eventsOf(harness)
    const recorded = yield* reviewed(harness, codexCutOff)
    const appended = Arr.drop(yield* eventsOf(harness), Arr.length(before))
    const intents = Arr.filter(appended, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.waiverId)).toEqual([
      Option.some(codexWaiver),
    ])
    expect(Arr.filter(appended, Schema.is(HoldCreated))).toEqual([])
    expect(recorded.outcome).toEqual(new RateLimited({ windows: [] }))
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    const review = yield* launchedAt(harness, Roles.Reviewer, 0)
    const report = yield* status(harness.status)
    expect(report.rateLimited).toEqual(
      Option.some({
        opId: review.opId,
        role: Roles.Reviewer,
        windows: [],
        backUp: `back-up ${implementation.opId} --note <reason> --attest`,
      }),
    )
    expect(report.holds).toEqual([])
    expect(yield* eventsWhere(harness, Schema.is(HoldCreated))).toEqual([])
    const backed = yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(backed).toMatchObject({ _tag: "BackedUp" })
    const after = yield* status(harness.status)
    expect(after.rateLimited).toEqual(Option.none())
    expect(Arr.length(after.holds)).toBe(0)
  })

describe("Codex's usage limit through Program (dogfood-25)", () => {
  it.effect(
    "a cut-off review shows rateLimited's back-up, holds nothing, backs up",
    () => withHarness({ repository: true }, cutOffThenBackUp),
    repositoryHarnessMillis,
  )
})
