// `next` judges a review by its own client (dogfood-23 owner rulings 12 and
// 24): `review --client claude` is judged on Claude's pin and Claude's quota
// hold (Codex pinned wrong and held: allowed; Claude pinned wrong: refused;
// Claude's quota held: allowed with `--waive`), and the flagless review on
// Codex's, also when the gate is owed after a passing Claude review (review
// finding F4). When the gate is owed, `next` names the review the gate
// review, also after the gate review crashed and the owner backed up to the
// passing review before it (C6; correction 2, finding F6).
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { type Client, Clients } from "../../src/domain/clients.ts"
import type { Hold } from "../../src/domain/holds.ts"
import {
  NextAllowed,
  NextAllowedWithWaive,
  NextRefused,
} from "../../src/domain/next.ts"
import { BackUpToAttempt } from "../../src/domain/events.ts"
import { Crashed } from "../../src/domain/outcomes.ts"
import { Review } from "../../src/domain/session.ts"
import { nextVerdict } from "../../src/features/next.ts"
import { foldSession } from "../../src/features/session.ts"
import { renderNext } from "../../src/format/next.ts"
import { checksFor } from "../../src/program/next-checks.ts"
import { statusObserved } from "../../src/program/status.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { type ClientScript, killedBy } from "../fixtures/clients/fake-client.ts"
import { backedUpTo } from "./back-up-fixtures.ts"
import { afterImplement, reviewed } from "./handoff-steps.ts"
import { claudeWhole, reviewedWith } from "./gate-steps.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { quotaHold } from "./session-steps.ts"

/** Codex's and Claude's quota holds. */
const quotaOf = (provider: Client): Hold => quotaHold(provider).hold

/** The pins as `status` would read them, Claude's and Codex's. */
const pins = (claude: boolean, codex: boolean) => ({
  [Clients.Claude]: claude,
  [Clients.Codex]: codex,
})

/** `command`'s verdict with the pins and holds given, after `implement`. */
const verdictWith = (
  harness: Harness,
  command: Review,
  pinsMatch: Readonly<Record<Client, boolean>>,
  holds: ReadonlyArray<Hold>,
) =>
  Effect.gen(function* () {
    const observed = yield* statusObserved(harness.status)
    const state = foldSession(yield* eventsOf(harness)).state
    const status = {
      ...observed,
      report: { ...observed.report, pinsMatch, holds },
    }
    const checks = checksFor(command, {
      status,
      state,
      reportsIntact: true,
      taskReviewer: Clients.Codex,
    })
    return nextVerdict(command, state, checks)
  })

/** Refused for the pin alone. */
const pinRefused = new NextRefused({ refusals: ["PinMismatch"] })

const claudeJudgedAsClaude = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const judged = (
      pinsMatch: Readonly<Record<Client, boolean>>,
      holds: ReadonlyArray<Hold>,
    ) => verdictWith(harness, claudeWhole, pinsMatch, holds)
    const codexHeld = [quotaOf(Clients.Codex)]
    expect(yield* judged(pins(true, false), codexHeld)).toEqual(
      new NextAllowed(),
    )
    expect(yield* judged(pins(false, true), [])).toEqual(pinRefused)
    const claudeHeld = [quotaOf(Clients.Claude)]
    expect(yield* judged(pins(true, true), claudeHeld)).toEqual(
      new NextAllowedWithWaive(),
    )
  })

const flaglessJudgedAsCodex = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const judged = (
      pinsMatch: Readonly<Record<Client, boolean>>,
      holds: ReadonlyArray<Hold>,
    ) => verdictWith(harness, new Review(), pinsMatch, holds)
    expect(yield* judged(pins(true, false), [])).toEqual(pinRefused)
    const codexHeld = [quotaOf(Clients.Codex)]
    expect(yield* judged(pins(true, true), codexHeld)).toEqual(
      new NextAllowedWithWaive(),
    )
  })

/** `next` names Codex's gate as owed and the review below it the gate. */
const gateNamedNow = (harness: Harness) =>
  Effect.gen(function* () {
    const summary = yield* summaryOver(harness, harness.status)
    expect(summary.gateOwed).toEqual(Option.some(Clients.Codex))
    expect(renderNext(summary)).toContain(
      "gate owed: codex; the review below is the gate review",
    )
  })

/** A passing Claude review of the whole tree; returns its op id. */
const claudePassed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const passed = yield* reviewedWith(harness, claudeWhole, claudeReviewClean)
    return passed.opId
  })

const gateNamed = (harness: Harness) =>
  Effect.andThen(claudePassed(harness), gateNamedNow(harness))

/**
 * The flagless review while the gate is owed (review finding F4): after a
 * passing Claude review, `next` names it the gate review and judges it on
 * Codex's pin and hold, not Claude's. Codex pinned wrong: refused; Codex's
 * quota held: allowed with `--waive`; Claude pinned wrong or held: allowed.
 */
const gateJudgedAsCodex = (harness: Harness) =>
  Effect.gen(function* () {
    yield* claudePassed(harness)
    yield* gateNamedNow(harness)
    const judged = (
      pinsMatch: Readonly<Record<Client, boolean>>,
      holds: ReadonlyArray<Hold>,
    ) => verdictWith(harness, new Review(), pinsMatch, holds)
    expect(yield* judged(pins(true, false), [])).toEqual(pinRefused)
    const codexHeld = [quotaOf(Clients.Codex)]
    expect(yield* judged(pins(true, true), codexHeld)).toEqual(
      new NextAllowedWithWaive(),
    )
    const claudeHeld = [quotaOf(Clients.Claude)]
    expect(yield* judged(pins(false, true), claudeHeld)).toEqual(
      new NextAllowed(),
    )
  })

/** A Codex review whose leader is killed before any output: `Crashed`. */
const codexCrash: ClientScript = { lines: [], exit: killedBy("SIGKILL") }

/**
 * C6 through Program (correction 2, finding F6): the gate review crashes,
 * the owner backs up to the passing Claude review before it, and `next`
 * names the gate still owed.
 */
const gateNamedAfterCrash = (harness: Harness) =>
  Effect.gen(function* () {
    const passed = yield* claudePassed(harness)
    const crashed = yield* reviewed(harness, codexCrash)
    expect(crashed.outcome).toBeInstanceOf(Crashed)
    yield* backedUpTo(harness, new BackUpToAttempt({ opId: passed }))
    yield* gateNamedNow(harness)
  })

describe("next judges a review by its own client", () => {
  it.effect(
    "judges review --client claude on Claude's pin and quota hold",
    () => withHarness({ repository: true }, claudeJudgedAsClaude),
    repositoryHarnessMillis,
  )
  it.effect(
    "judges the flagless review on Codex's pin and quota hold",
    () => withHarness({ repository: true }, flaglessJudgedAsCodex),
    repositoryHarnessMillis,
  )
  it.effect(
    "names the review the gate review while the gate is owed",
    () => withHarness({ repository: true }, gateNamed),
    repositoryHarnessMillis,
  )
  it.effect(
    "judges the gate-owed flagless review on Codex's pin and quota hold",
    () => withHarness({ repository: true }, gateJudgedAsCodex),
    repositoryHarnessMillis,
  )
  it.effect(
    "names the gate review after a crashed gate and a back-up to the " +
      "passing review before it",
    () => withHarness({ repository: true }, gateNamedAfterCrash),
    repositoryHarnessMillis,
  )
})
