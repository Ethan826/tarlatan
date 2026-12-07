// The Claude reviewer's grant, hold and waiver through the real `review`
// entry point (dogfood-23 owner ruling 10, the plan's provider being the
// chosen client; correction finding F8). An unheld Claude review runs
// without `--waive`, reserves its ledger grant against Claude and records
// no hold or waiver; a Codex quota hold does not stop it. A Claude quota
// hold refuses it without `--waive` with `QuotaHeld`, launching nothing;
// with `--waive` the waiver is Claude's, the review's `Intended` names it
// and its grant is Claude's. A plan that judged or reserved against Codex
// fails each.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { HoldCreated, Intended, Waived } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { Grant } from "../../src/domain/ledger-rows.ts"
import { review } from "../../src/program/review.ts"
import { QuotaHeld } from "../../src/program/session-errors.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { afterImplement, eventsWhere } from "./handoff-steps.ts"
import { claudeWhole } from "./gate-steps.ts"
import { rowsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, failsWith, quotaHold } from "./session-steps.ts"

/** `review --client claude --reason <reason> --attest`, with `waive`. */
const claudeReview = (harness: Harness, waive: boolean) =>
  review(harness.context, { waive, attest: true, command: claudeWhole })

/** {@link claudeReview} with the clean Claude review queued to play it. */
const claudeReviewed = (harness: Harness, waive: boolean) =>
  Effect.suspend(() => {
    harness.client.enqueue(claudeReviewClean)
    return claudeReview(harness, waive)
  })

/** The provider of the ledger grant that reserved for attempt `opId`. */
const grantProviderOf = (harness: Harness, opId: OpId) =>
  Effect.map(rowsOf(harness), (rows) =>
    Option.map(
      Arr.findFirst(
        Arr.filter(rows, Schema.is(Grant)),
        (grant) => grant.opId === opId,
      ),
      (grant) => grant.provider,
    ),
  )

/** The waiver attempt `opId`'s `Intended` names, if any. */
const waiverNamedBy = (harness: Harness, opId: OpId) =>
  Effect.map(eventsWhere(harness, Schema.is(Intended)), (intents) =>
    Option.flatMap(
      Arr.findFirst(intents, (intent) => intent.opId === opId),
      (intent) => intent.waiverId,
    ),
  )

/** The holds and waivers in the log. */
const holdsAndWaivers = (harness: Harness) =>
  eventsWhere(harness, Schema.is(Schema.Union([HoldCreated, Waived])))

const unheldReservesClaude = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* claudeReviewed(harness, false)
    expect(yield* grantProviderOf(harness, recorded.opId)).toEqual(
      Option.some(Clients.Claude),
    )
    expect(yield* waiverNamedBy(harness, recorded.opId)).toEqual(Option.none())
    expect(yield* holdsAndWaivers(harness)).toEqual([])
  })

const codexHoldIgnored = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const codexHold = quotaHold(Clients.Codex)
    yield* append(harness, [codexHold])
    const recorded = yield* claudeReviewed(harness, false)
    expect(yield* grantProviderOf(harness, recorded.opId)).toEqual(
      Option.some(Clients.Claude),
    )
    expect(yield* holdsAndWaivers(harness)).toEqual([codexHold])
  })

const claudeHoldWaived = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* append(harness, [quotaHold(Clients.Claude)])
    const launches = harness.client.launches.length
    failsWith(
      yield* Effect.exit(claudeReview(harness, false)),
      Schema.is(QuotaHeld),
    )
    expect(harness.client.launches).toHaveLength(launches)
    const recorded = yield* claudeReviewed(harness, true)
    const waivers = yield* eventsWhere(harness, Schema.is(Waived))
    expect(Arr.map(waivers, (waived) => waived.provider)).toEqual([
      Clients.Claude,
    ])
    expect(yield* waiverNamedBy(harness, recorded.opId)).toEqual(
      Option.map(Arr.head(waivers), (waived) => waived.waiverId),
    )
    expect(yield* grantProviderOf(harness, recorded.opId)).toEqual(
      Option.some(Clients.Claude),
    )
  })

describe("the Claude reviewer's grant, hold and waiver", () => {
  it.effect(
    "reserves an unheld review's grant against Claude, with no waiver",
    () => withHarness({ repository: true }, unheldReservesClaude),
    repositoryHarnessMillis,
  )
  it.effect(
    "runs a Claude review without --waive while only Codex is held",
    () => withHarness({ repository: true }, codexHoldIgnored),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses a held Claude review without --waive and waives Claude's hold " +
      "with it",
    () => withHarness({ repository: true }, claudeHoldWaived),
    repositoryHarnessMillis,
  )
})
