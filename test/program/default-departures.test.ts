// Departures through Program against the recorded default policy
// (dogfood-24 owner rulings 6 and 13; review finding F8): after a
// correction the schedule names Claude since-last, so `review --client
// codex --reason x` records `ClientChosen { scheduled: claude since-last,
// chosen: codex since-last }` and launches Codex on the changes since the
// last reviewed tree; `review --scope whole --reason x` records `chosen:
// claude whole` and launches Claude on the whole tree, after which the gate
// is owed and a flagless review is Codex whole with no `ClientChosen`;
// `review --client codex` without a reason is refused with
// `DepartureNeedsReason { scheduled: claude since-last }`, and `--client
// codex --scope whole --reason x` records `chosen: codex whole`.
// Counterexamples: a resolver resetting an omitted half to the legacy
// map's; departures judged against `legacyPolicy`.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  ClientChosen,
  Intended,
  ReviewScoped,
  SnapshotTaken,
} from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Review } from "../../src/domain/session.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  afterFindings,
  corrected,
  eventsWhere,
  reviewed,
} from "./handoff-steps.ts"
import { departureReason, reviewCommand, reviewedWith } from "./gate-steps.ts"
import { lastWhere } from "./rulings-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

const { Claude, Codex } = Clients
const { Whole, SinceLast } = ReviewScopes
const reason = Option.some(departureReason)

/** A review's client and scope as `ClientChosen` records them. */
const choice = (client: string, scope: string) => ({
  client,
  scope: Option.some(scope),
})

/** The schedule after a correction under the default, as the log records it. */
const claudeSinceLast = choice(Claude, SinceLast)

/** Whether `event` belongs to attempt `opId`. */
const ofOp =
  (opId: OpId) =>
  (event: { readonly opId: OpId }): boolean =>
    event.opId === opId

/**
 * Opens under the default policy, implements, reviews with findings and
 * corrects; returns the tree the first review reviewed.
 */
const afterDefaultCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const reviewedTree = (yield* lastWhere(harness, Schema.is(SnapshotTaken)))
      .tree
    yield* corrected(harness)
    return reviewedTree
  })

/** The client, scope and since tree the log records for review `opId`. */
const recordedFor = (harness: Harness, opId: OpId) =>
  Effect.gen(function* () {
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    const scopes = yield* eventsWhere(harness, Schema.is(ReviewScoped))
    const chosen = yield* eventsWhere(harness, Schema.is(ClientChosen))
    const isOp = ofOp(opId)
    return {
      clients: Arr.map(Arr.filter(intents, isOp), (each) => each.client),
      scopes: Arr.map(Arr.filter(scopes, isOp), (each) => [
        each.scope,
        each.sinceTree,
      ]),
      chosen: Arr.map(Arr.filter(chosen, isOp), (each) => [
        each.scheduled,
        each.chosen,
      ]),
    }
  })

const clientOnly = (harness: Harness) =>
  Effect.gen(function* () {
    const reviewedTree = yield* afterDefaultCorrection(harness)
    const command = new Review({ client: Option.some(Codex), reason })
    const recorded = yield* reviewedWith(harness, command, codexReviewClean)
    expect(yield* recordedFor(harness, recorded.opId)).toEqual({
      clients: [Codex],
      scopes: [[SinceLast, Option.some(reviewedTree)]],
      chosen: [[claudeSinceLast, choice(Codex, SinceLast)]],
    })
  })

const scopeOnly = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterDefaultCorrection(harness)
    const command = new Review({ scope: Option.some(Whole), reason })
    const recorded = yield* reviewedWith(harness, command, claudeReviewClean)
    expect(yield* recordedFor(harness, recorded.opId)).toEqual({
      clients: [Claude],
      scopes: [[Whole, Option.none()]],
      chosen: [[claudeSinceLast, choice(Claude, Whole)]],
    })
    const gate = yield* reviewed(harness, codexReviewClean)
    expect(yield* recordedFor(harness, gate.opId)).toEqual({
      clients: [Codex],
      scopes: [[Whole, Option.none()]],
      chosen: [],
    })
  })

const bothAndRefused = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterDefaultCorrection(harness)
    const unreasoned = new Review({ client: Option.some(Codex) })
    const exit = yield* Effect.exit(reviewCommand(harness, unreasoned))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(Option.getOrUndefined(Exit.findErrorOption(exit))).toMatchObject({
      reasons: [{ _tag: "DepartureNeedsReason", scheduled: claudeSinceLast }],
    })
    const command = new Review({
      client: Option.some(Codex),
      scope: Option.some(Whole),
      reason,
    })
    const recorded = yield* reviewedWith(harness, command, codexReviewClean)
    expect(yield* recordedFor(harness, recorded.opId)).toEqual({
      clients: [Codex],
      scopes: [[Whole, Option.none()]],
      chosen: [[claudeSinceLast, choice(Codex, Whole)]],
    })
  })

describe("departures through Program under the recorded default", () => {
  const clients = defaultSourcedPolicy
  it.effect(
    "keeps the schedule's since-last scope when only the client departs",
    () => withHarness({ repository: true, clients }, clientOnly),
    repositoryHarnessMillis,
  )
  it.effect(
    "keeps the schedule's Claude when only the scope departs, then owes " +
      "the Codex gate",
    () => withHarness({ repository: true, clients }, scopeOnly),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses a reasonless departure naming Claude since-last, then records " +
      "both halves chosen",
    () => withHarness({ repository: true, clients }, bothAndRefused),
    repositoryHarnessMillis,
  )
})
