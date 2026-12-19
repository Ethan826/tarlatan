// `next` judges the scheduled review by the scheduled client (dogfood-24
// owner ruling 14): under the default, after a correction, the flagless
// review is Claude since-last, judged on Claude's pin and hold: Claude
// pinned wrong refuses it; Claude's quota held allows it with `--waive`; a
// hold other than quota refuses it; Codex pinned wrong or held allows it.
// Counterexamples: quota checks skipped; the scheduled review judged on
// Codex. Where the schedule names no review (review finding
// mxdbp3bn-ju8mgo:F1), the flagless review is judged on Codex, as before
// dogfood-24, not on the policy's gate client: under `plainMap(claude)`,
// after a passing Claude gate, Claude pinned wrong and Codex right refuses
// it with `NoReviewOwed` alone. Counterexample: the policy's gate client's
// pin added to the refusal.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { type Client, Clients } from "../../src/domain/clients.ts"
import type { Hold } from "../../src/domain/holds.ts"
import {
  NextAllowed,
  NextAllowedWithWaive,
  NextRefused,
} from "../../src/domain/next.ts"
import {
  defaultSourcedPolicy,
  noPolicySettings,
  plainSettings,
  PolicySources,
  resolvedPolicy,
} from "../../src/domain/policy-sources.ts"
import { Review } from "../../src/domain/session.ts"
import { nextVerdict } from "../../src/features/next.ts"
import { foldSession } from "../../src/features/session.ts"
import { checksFor } from "../../src/program/next-checks.ts"
import { statusObserved } from "../../src/program/status.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { failureHold, quotaHold } from "./session-steps.ts"

/** The pins as `status` would read them, Claude's and Codex's. */
const pins = (claude: boolean, codex: boolean) => ({
  [Clients.Claude]: claude,
  [Clients.Codex]: codex,
})

/** The flagless review's verdict with the pins and holds given. */
const verdictWith = (
  harness: Harness,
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
    const command = new Review()
    const checks = checksFor(command, {
      status,
      state,
      reportsIntact: true,
      taskReviewer: Clients.Codex,
    })
    return nextVerdict(command, state, checks)
  })

const judgedAsClaude = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    expect(yield* verdictWith(harness, pins(false, true), [])).toEqual(
      new NextRefused({ refusals: ["PinMismatch"] }),
    )
    const claudeHeld = [quotaHold(Clients.Claude).hold]
    expect(yield* verdictWith(harness, pins(true, true), claudeHeld)).toEqual(
      new NextAllowedWithWaive(),
    )
    const failed = [failureHold.hold]
    expect(yield* verdictWith(harness, pins(true, true), failed)).toEqual(
      new NextRefused({ refusals: ["HeldBy"] }),
    )
    const codexHeld = [quotaHold(Clients.Codex).hold]
    expect(yield* verdictWith(harness, pins(true, false), codexHeld)).toEqual(
      new NextAllowed(),
    )
  })

/** The configuration's clients `reviewer: claude`: Claude on every round. */
const plainClaudeClients = resolvedPolicy(
  defaultSourcedPolicy,
  { ...noPolicySettings, ...plainSettings(Clients.Claude, Option.none()) },
  PolicySources.Configuration,
)

/** Refused because no review is owed, and for nothing else. */
const noReviewOwed = new NextRefused({ refusals: ["NoReviewOwed"] })

const claudeGateStands = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, claudeReviewClean)
    expect(yield* verdictWith(harness, pins(false, true), [])).toEqual(
      noReviewOwed,
    )
    expect(yield* verdictWith(harness, pins(true, true), [])).toEqual(
      noReviewOwed,
    )
  })

describe("next and the scheduled client's quota", () => {
  it.effect(
    "judges the scheduled Claude review on Claude's pin and holds",
    () =>
      withHarness(
        { repository: true, clients: defaultSourcedPolicy },
        judgedAsClaude,
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "judges the review on Codex's pin when a Claude gate stands",
    () =>
      withHarness(
        { repository: true, clients: plainClaudeClients },
        claudeGateStands,
      ),
    repositoryHarnessMillis,
  )
})
