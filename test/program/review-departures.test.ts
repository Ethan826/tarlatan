// `review`'s departures through Program (dogfood-23 owner rulings 4, 5, 17
// and 21): `--client claude` without `--reason` is refused with
// `DepartureNeedsReason` naming Codex whole, `--client codex --reason` with
// `NoDeparture`, and `--scope since-last` before any usable review with
// `NoReviewedTree`, a valid reason or not; a departure whose reason is not
// a `ChangeNote` (built in code, past the facade) is `DepartureNeedsReason`
// too (correction finding F6); each stages nothing, appends
// nothing and takes no grant, and none of them expires an armed waiver.
// With a reason, batch I is [`ClientChosen`, `SnapshotTaken`,
// `HandoffApproved`, `Intended` by Claude, `ReviewScoped` since the last
// reviewed tree, ...]; a flagless review records `ReviewScoped(whole)` and
// no `ClientChosen`.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  ClientChosen,
  Intended,
  ReviewScoped,
  SnapshotTaken,
  Waived,
  WaiverExpired,
} from "../../src/domain/events.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Review } from "../../src/domain/session.ts"
import {
  DepartureNeedsReason,
  NoDeparture,
  NoReviewedTree,
} from "../../src/features/command-rules.ts"
import { isRefusal } from "../../src/program/waiver-expiry.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  eventsWhere,
  reviewed,
  stagesNothing,
} from "./handoff-steps.ts"
import {
  claudeSinceLast,
  departureReason,
  lastBatchI,
  reviewCommand,
  reviewedWith,
} from "./gate-steps.ts"
import { lastWhere } from "./rulings-fixtures.ts"
import { eventsOf, logBatch, rowsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, refusedFor } from "./session-steps.ts"
import { armedNow } from "./waiver-expiry-fixtures.ts"

const reason = Option.some(departureReason)

/**
 * Reasons a `Review` built in code may hold that are not `ChangeNote`s:
 * empty, blank, two lines, and one code point over the bound (correction
 * finding F6).
 */
const notChangeNotes = ["", "   ", "two\nlines", "x".repeat(501)]

/** Claude's waiver, armed before the refusals. */
const claudeWaiver = WaiverId.make("w-claude-departure")

/** Codex's waiver, armed before the refusals. */
const codexWaiver = WaiverId.make("w-codex-departure")

/** Both providers' waivers, armed as commands stopped after batch W do. */
const armedWaivers = {
  [Clients.Claude]: Option.some(claudeWaiver),
  [Clients.Codex]: Option.some(codexWaiver),
}

/**
 * `command` is refused for `tags`, staging, appending and granting nothing;
 * the project log is unchanged, so no `WaiverExpired` was appended, and
 * both armed waivers stay armed (review finding F3).
 */
const refusedCleanly = (
  harness: Harness,
  command: Review,
  tags: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const rows = yield* rowsOf(harness)
    const events = yield* eventsOf(harness)
    yield* stagesNothing(harness, reviewCommand(harness, command))
    yield* refusedFor(harness, reviewCommand(harness, command), tags)
    expect(yield* rowsOf(harness)).toEqual(rows)
    const after = yield* eventsOf(harness)
    expect(after).toEqual(events)
    expect(Arr.filter(after, Schema.is(WaiverExpired))).toEqual([])
    expect(yield* armedNow(harness)).toEqual(armedWaivers)
    expect(harness.client.launches).toHaveLength(1)
  })

const refusals = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* append(harness, [
      new Waived({ provider: Clients.Claude, waiverId: claudeWaiver }),
      new Waived({ provider: Clients.Codex, waiverId: codexWaiver }),
    ])
    expect(yield* armedNow(harness)).toEqual(armedWaivers)
    const toClaude = Option.some(Clients.Claude)
    yield* refusedCleanly(harness, new Review({ client: toClaude }), [
      "DepartureNeedsReason",
    ])
    const toCodex = Option.some(Clients.Codex)
    yield* refusedCleanly(harness, new Review({ client: toCodex, reason }), [
      "NoDeparture",
    ])
    const sinceLast = Option.some(ReviewScopes.SinceLast)
    yield* refusedCleanly(harness, new Review({ scope: sinceLast, reason }), [
      "NoReviewedTree",
    ])
    yield* Effect.forEach(notChangeNotes, (text) =>
      refusedCleanly(
        harness,
        new Review({ client: toClaude, reason: Option.some(text) }),
        ["DepartureNeedsReason"],
      ),
    )
  })

const departureBatch = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const reviewedTree = (yield* lastWhere(harness, Schema.is(SnapshotTaken)))
      .tree
    yield* corrected(harness)
    harness.trace.length = 0
    const recorded = yield* reviewedWith(
      harness,
      claudeSinceLast,
      claudeReviewClean,
    )
    expect(lastBatchI(harness)).toMatchObject(
      logBatch(
        "ClientChosen",
        "SnapshotTaken",
        "HandoffApproved",
        "Intended",
        "ReviewScoped",
        "LauncherRecorded",
        "BriefRecorded",
        "SnapshotKept",
      ),
    )
    const intent = yield* lastWhere(harness, Schema.is(Intended))
    expect(intent.client).toBe(Clients.Claude)
    expect(yield* lastWhere(harness, Schema.is(ReviewScoped))).toMatchObject({
      opId: recorded.opId,
      scope: ReviewScopes.SinceLast,
      sinceTree: Option.some(reviewedTree),
    })
    expect(yield* lastWhere(harness, Schema.is(ClientChosen))).toMatchObject({
      opId: recorded.opId,
      chosen: { client: Clients.Claude },
      reason: departureReason,
    })
  })

const flaglessScoped = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, codexReviewClean)
    expect(yield* eventsWhere(harness, Schema.is(ClientChosen))).toEqual([])
    const scoped = yield* eventsWhere(harness, Schema.is(ReviewScoped))
    expect(
      Arr.map(scoped, (s) => [s.opId, s.scope, Option.isNone(s.sinceTree)]),
    ).toEqual([[recorded.opId, ReviewScopes.Whole, true]])
  })

describe("review's departures through Program", () => {
  it.effect(
    "refuses each bad departure, staging, appending and granting nothing",
    () => withHarness({ repository: true }, refusals),
    repositoryHarnessMillis,
  )
  it.effect(
    "records a departure first in batch I and the scope after the intent",
    () => withHarness({ repository: true }, departureBatch),
    repositoryHarnessMillis,
  )
  it.effect(
    "records a flagless review's scope as whole and no departure",
    () => withHarness({ repository: true }, flaglessScoped),
    repositoryHarnessMillis,
  )
  it("keeps an armed waiver on each departure refusal, as on drift", () => {
    const scheduled = {
      client: Clients.Codex,
      scope: Option.some(ReviewScopes.Whole),
    }
    const reasons = [
      new DepartureNeedsReason({ scheduled }),
      new NoDeparture(),
      new NoReviewedTree(),
    ]
    Arr.forEach(reasons, (refused) => {
      expect(isRefusal(new CommandRefused({ reasons: [refused] }))).toBe(false)
    })
  })
})
